-- MADAL GROUP — catalogue piloté par Madal One (contrat : docs/liaison-madal-one.md)
--
-- Madal One envoie ses fiches produits ; le site crée les produits et leurs formes, sans doublon.
--   - Une forme créée à la main dans /admin garde son nom, son unité et sa photo : Madal One n'y règle que
--     le prix, la disponibilité et la mise en vente.
--   - Un texte ou une photo modifiés dans /admin ne sont plus jamais remplacés : on compare la valeur
--     actuelle à la dernière reçue de Madal One (colonne « recu »).
--   - Une forme créée par Madal One n'est visible qu'avec un prix et une photo.

-- ---------------------------------------------------------------------------
-- Suivi interne, sans aucun accès par l'API
-- ---------------------------------------------------------------------------

-- Une ligne = produit créé par Madal One
create table erp_produits (
  produit_id uuid primary key references produits (id) on delete cascade,
  cle text not null unique,
  recu jsonb not null default '{}'
);

-- Une ligne = forme portant un code Madal One ; creee : la forme vient de Madal One, pas de /admin
create table erp_formes (
  forme_id uuid primary key references produit_formes (id) on delete cascade,
  creee boolean not null,
  recu jsonb not null default '{}'
);

create table erp_echanges (
  id boolean primary key default true check (id),
  fiches_le timestamptz,
  a_publier_le timestamptz
);
insert into erp_echanges default values;

alter table erp_produits enable row level security;
alter table erp_formes   enable row level security;
alter table erp_echanges enable row level security;
revoke all on erp_produits, erp_formes, erp_echanges from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Outils
-- ---------------------------------------------------------------------------

-- Nouvelle valeur, sauf si l'administrateur a changé celle du site depuis le dernier envoi
create function erp_suivre(p_actuel text, p_recu text, p_nouveau text)
returns text
language sql
immutable
set search_path = public
as $$
  select case when p_actuel is not distinct from p_recu then p_nouveau else p_actuel end;
$$;

-- Empreinte de ce que les pages générées affichent. Prix et disponibilités n'y sont pas : ils sont lus en direct.
create function erp_empreinte_catalogue()
returns text
language sql
stable
set search_path = public
as $$
  select md5(coalesce(string_agg(concat_ws('|', p.id, p.nom, p.description, p.famille_id, p.photo_path,
    f.id, f.nom, f.unite, f.photo_path), '#' order by f.id), ''))
  from produit_formes f join produits p on p.id = f.produit_id
  where f.visible and p.visible;
$$;

-- La photo d'une forme va sur le produit si cette forme le représente, sinon sur la forme elle-même.
-- Rend « produit », « forme », ou null si cette photo n'est pas attendue (déjà reçue, ou choisie dans /admin).
create function erp_place_photo(p_forme_id uuid, p_empreinte text)
returns text
language sql
stable
set search_path = public
as $$
  select case
    when not ef.creee then case when f.photo_path is null and p.photo_path is null then 'forme' end
    when ep.produit_id is not null and (ef.recu ->> 'represente')::boolean then
      case when p.photo_path is null
             or (p.photo_path = ep.recu ->> 'photo' and p_empreinte is distinct from ep.recu ->> 'empreinte')
        then 'produit' end
    else
      case when f.photo_path is null
             or (f.photo_path = ef.recu ->> 'photo' and p_empreinte is distinct from ef.recu ->> 'empreinte')
        then 'forme' end
  end
  from produit_formes f
  join produits p on p.id = f.produit_id
  join erp_formes ef on ef.forme_id = f.id
  left join erp_produits ep on ep.produit_id = p.id
  where f.id = p_forme_id;
$$;

-- Applique la mise en vente décidée par Madal One, seulement quand elle change : une forme masquée dans
-- /admin le reste. Rend l'état affiché dans Madal One.
create function erp_mettre_en_vente(p_forme_id uuid)
returns text
language plpgsql
set search_path = public
as $$
declare
  v_forme produit_formes;
  v_produit produits;
  v_erp erp_formes;
  v_photo boolean;
  v_voulue boolean;
  v_derniere boolean;
begin
  select * into v_forme from produit_formes where id = p_forme_id;
  select * into v_produit from produits where id = v_forme.produit_id;
  select * into v_erp from erp_formes where forme_id = p_forme_id;
  v_photo := v_forme.photo_path is not null or v_produit.photo_path is not null;
  v_derniere := (v_erp.recu ->> 'visible')::boolean;
  v_voulue := (v_erp.recu ->> 'en_vente')::boolean
    and (not v_erp.creee or (v_photo and v_forme.prix_fcfa is not null));

  -- Première rencontre d'une forme de /admin en vente dans Madal One : son réglage actuel est respecté
  if v_derniere is distinct from v_voulue and (v_erp.creee or v_derniere is not null or not v_voulue) then
    update produit_formes set visible = v_voulue where id = p_forme_id and visible <> v_voulue;
    v_forme.visible := v_voulue;
  end if;
  update erp_formes set recu = recu || jsonb_build_object('visible', v_voulue) where forme_id = p_forme_id;

  return case
    when not (v_erp.recu ->> 'en_vente')::boolean then 'retiree'
    when v_forme.prix_fcfa is null then 'prix_manquant'
    when not v_photo then 'photo_manquante'
    when v_forme.visible and v_produit.visible then 'en_ligne'
    else 'masquee'
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fonctions réservées à l'Edge Function liaison-madal-one (service_role)
-- ---------------------------------------------------------------------------

-- Reçoit TOUTES les fiches de Madal One qui portent un code. Une forme créée par Madal One dont le code
-- n'est plus envoyé est retirée de la vente. Une fiche en défaut n'empêche pas les autres.
create function liaison_publier_fiches(p_emis_le timestamptz, p_fiches jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fiche jsonb;
  v_forme produit_formes;
  v_produit produits;
  v_erp_forme erp_formes;
  v_erp_produit erp_produits;
  v_famille uuid;
  v_cible uuid;
  v_nom_forme text;
  v_represente boolean;
  v_avant text;
  v_etats jsonb := '{}';
  v_photos jsonb := '[]';
begin
  perform 1 from erp_echanges for update;
  if exists (select 1 from erp_echanges where fiches_le > p_emis_le) then
    return jsonb_build_object('perime', true);
  end if;
  update erp_echanges set fiches_le = p_emis_le;
  v_avant := erp_empreinte_catalogue();

  for v_fiche in select value from jsonb_array_elements(p_fiches) with ordinality order by ordinality loop
    v_forme := null; v_produit := null; v_erp_forme := null; v_erp_produit := null; v_cible := null;
    select id into v_famille from familles_produits where slug = v_fiche ->> 'famille';
    select * into v_forme from produit_formes where code_erp = v_fiche ->> 'code';

    if v_forme.id is null then
      if not (v_fiche ->> 'creer')::boolean or not (v_fiche ->> 'en_vente')::boolean then
        v_etats := v_etats || jsonb_build_object(v_fiche ->> 'code',
          case when (v_fiche ->> 'en_vente')::boolean then 'code_inconnu' else 'retiree' end);
        continue;
      end if;
    else
      select * into v_erp_forme from erp_formes where forme_id = v_forme.id;
      if v_erp_forme.forme_id is null then       -- reliée à la main dans /admin
        insert into erp_formes (forme_id, creee) values (v_forme.id, false) returning * into v_erp_forme;
      end if;
    end if;

    -- ---------- Produit, puis forme : jamais pour une forme de /admin ----------
    if v_forme.id is null or (v_erp_forme.creee and (v_fiche ->> 'en_vente')::boolean) then
      select p.id into v_cible from produits p left join erp_produits e on e.produit_id = p.id
      where e.cle = v_fiche ->> 'cle' or p.slug = v_fiche ->> 'cle'
      order by (e.cle is not distinct from v_fiche ->> 'cle') desc limit 1;

      -- Nom changé dans Madal One : le produit est renommé s'il n'a pas d'autre forme
      if v_cible is null and v_forme.id is not null
         and exists (select 1 from erp_produits where produit_id = v_forme.produit_id)
         and not exists (select 1 from produit_formes where produit_id = v_forme.produit_id and id <> v_forme.id) then
        v_cible := v_forme.produit_id;
        update erp_produits set cle = v_fiche ->> 'cle' where produit_id = v_cible;
        update produits set slug = v_fiche ->> 'cle' where id = v_cible;
      end if;

      if v_cible is null then
        if v_famille is null then
          v_etats := v_etats || jsonb_build_object(v_fiche ->> 'code', 'rayon_manquant');
          continue;
        end if;
        insert into produits (famille_id, nom, slug, description, ordre)
        values (v_famille, v_fiche ->> 'nom', v_fiche ->> 'cle', v_fiche ->> 'description',
          (select coalesce(max(ordre), 0) + 1 from produits))
        returning id into v_cible;
        delete from produit_formes where produit_id = v_cible;   -- forme « Standard » créée d'office
        insert into erp_produits (produit_id, cle, recu) values (v_cible, v_fiche ->> 'cle',
          jsonb_build_object('nom', v_fiche ->> 'nom', 'description', v_fiche ->> 'description', 'famille_id', v_famille));
      end if;

      if v_forme.id is null then
        select * into v_forme from produit_formes where produit_id = v_cible and nom = v_fiche ->> 'forme';
        if v_forme.id is not null and v_forme.code_erp is null then
          -- Même produit et même forme déjà saisis dans /admin : on relie, on ne crée pas de doublon
          update produit_formes set code_erp = v_fiche ->> 'code' where id = v_forme.id;
          insert into erp_formes (forme_id, creee) values (v_forme.id, false)
          on conflict (forme_id) do update set creee = false, recu = '{}' returning * into v_erp_forme;
        elsif v_forme.id is not null then
          v_etats := v_etats || jsonb_build_object(v_fiche ->> 'code', 'forme_prise');
          continue;
        else
          insert into produit_formes (produit_id, nom, unite, code_erp, visible, ordre)
          values (v_cible, v_fiche ->> 'forme', v_fiche ->> 'unite', v_fiche ->> 'code', false,
            (select coalesce(max(ordre), -1) + 1 from produit_formes where produit_id = v_cible))
          returning * into v_forme;
          insert into erp_formes (forme_id, creee, recu) values (v_forme.id, true,
            jsonb_build_object('nom', v_forme.nom, 'unite', v_forme.unite, 'visible', false))
          returning * into v_erp_forme;
        end if;
      else
        v_nom_forme := erp_suivre(v_forme.nom, v_erp_forme.recu ->> 'nom', v_fiche ->> 'forme');
        if exists (select 1 from produit_formes
                   where produit_id = v_cible and nom = v_nom_forme and id <> v_forme.id) then
          v_etats := v_etats || jsonb_build_object(v_fiche ->> 'code', 'forme_prise');
          continue;
        end if;
        update produit_formes
        set produit_id = v_cible, nom = v_nom_forme,
            unite = erp_suivre(v_forme.unite, v_erp_forme.recu ->> 'unite', v_fiche ->> 'unite')
        where id = v_forme.id
          and (produit_id, nom, unite) is distinct from
              (v_cible, v_nom_forme, erp_suivre(v_forme.unite, v_erp_forme.recu ->> 'unite', v_fiche ->> 'unite'));
      end if;

      -- Une seule fiche par produit donne le nom, la description, la famille et la photo principale
      v_represente := v_fiche ->> 'code' = (
        select e ->> 'code' from jsonb_array_elements(p_fiches) with ordinality x (e, n)
        where e ->> 'cle' = v_fiche ->> 'cle' and (e ->> 'en_vente')::boolean order by n limit 1);
      select * into v_erp_produit from erp_produits where produit_id = v_cible;
      if v_represente and v_erp_produit.produit_id is not null then
        select * into v_produit from produits where id = v_cible;
        update produits
        set nom = erp_suivre(v_produit.nom, v_erp_produit.recu ->> 'nom', v_fiche ->> 'nom'),
            description = erp_suivre(v_produit.description, v_erp_produit.recu ->> 'description', v_fiche ->> 'description'),
            famille_id = erp_suivre(v_produit.famille_id::text, v_erp_produit.recu ->> 'famille_id',
              coalesce(v_famille, v_produit.famille_id)::text)::uuid
        where id = v_cible;
        update erp_produits
        set recu = recu || jsonb_build_object('nom', v_fiche ->> 'nom', 'description', v_fiche ->> 'description')
          || case when v_famille is null then '{}' else jsonb_build_object('famille_id', v_famille) end
        where produit_id = v_cible;
      end if;
      update erp_formes
      set recu = recu || jsonb_build_object('nom', v_fiche ->> 'forme', 'unite', v_fiche ->> 'unite',
        'represente', v_represente)
      where forme_id = v_forme.id;
    end if;

    update erp_formes set recu = recu || jsonb_build_object('en_vente', (v_fiche ->> 'en_vente')::boolean)
    where forme_id = v_forme.id;
  end loop;

  -- Produit supprimé dans Madal One, ou dont le code a changé
  update erp_formes ef set recu = ef.recu || '{"en_vente": false}'
  from produit_formes f
  where f.id = ef.forme_id and ef.creee
    and not exists (select 1 from jsonb_array_elements(p_fiches) e where e ->> 'code' = f.code_erp);

  perform liaison_publier_produits(p_emis_le, p_fiches);

  -- Mise en vente : après les prix, car une fiche sans prix reste masquée
  for v_forme in select f.* from produit_formes f join erp_formes ef on ef.forme_id = f.id
                 where ef.recu ? 'en_vente' order by f.code_erp loop
    v_nom_forme := erp_mettre_en_vente(v_forme.id);
    if v_forme.code_erp is null or v_etats ? v_forme.code_erp then continue; end if;
    select value into v_fiche from jsonb_array_elements(p_fiches) where value ->> 'code' = v_forme.code_erp;
    if not found then continue; end if;
    v_etats := v_etats || jsonb_build_object(v_forme.code_erp, v_nom_forme);
    if (v_fiche ->> 'en_vente')::boolean and v_fiche ->> 'photo' is not null
       and erp_place_photo(v_forme.id, v_fiche ->> 'photo') is not null then
      v_photos := v_photos || jsonb_build_array(v_forme.code_erp);
    end if;
  end loop;

  if erp_empreinte_catalogue() is distinct from v_avant then
    update erp_echanges set a_publier_le = clock_timestamp();
  end if;
  return jsonb_build_object('etats', v_etats, 'photos_attendues', v_photos, 'rayons', liaison_lire_rayons());
end;
$$;

-- Familles proposées dans Madal One (« Rayon sur le site »)
create function liaison_lire_rayons()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', slug, 'nom', nom) order by ordre, nom), '[]')
  from familles_produits;
$$;

-- Range la photo déposée par l'Edge Function. Rend le nouvel état, ou null si elle n'était pas attendue.
create function liaison_enregistrer_photo(p_code text, p_empreinte text, p_chemin text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_forme produit_formes;
  v_place text;
  v_avant text;
  v_etat text;
  v_recu jsonb := jsonb_build_object('photo', p_chemin, 'empreinte', p_empreinte);
begin
  perform 1 from erp_echanges for update;
  select * into v_forme from produit_formes where code_erp = p_code;
  if v_forme.id is null then return null; end if;
  v_place := erp_place_photo(v_forme.id, p_empreinte);
  if v_place is null then return null; end if;

  v_avant := erp_empreinte_catalogue();
  if v_place = 'produit' then
    update produits set photo_path = p_chemin where id = v_forme.produit_id;
    update erp_produits set recu = recu || v_recu where produit_id = v_forme.produit_id;
  else
    update produit_formes set photo_path = p_chemin where id = v_forme.id;
    update erp_formes set recu = recu || v_recu where forme_id = v_forme.id;
  end if;
  v_etat := erp_mettre_en_vente(v_forme.id);
  -- La photo du produit complète aussi ses autres formes
  perform erp_mettre_en_vente(f.id) from produit_formes f join erp_formes ef on ef.forme_id = f.id
  where f.produit_id = v_forme.produit_id and f.id <> v_forme.id and ef.recu ? 'en_vente';

  if erp_empreinte_catalogue() is distinct from v_avant then
    update erp_echanges set a_publier_le = clock_timestamp();
  end if;
  return v_etat;
end;
$$;

-- Faut-il régénérer le site ? Une demande au plus tous les quarts d'heure : le nombre de générations
-- Cloudflare est limité. Une publication lancée depuis /admin compte aussi.
create function liaison_publication_attendue()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select a_publier_le is not null
    and not exists (select 1 from publications where reussie and demandee_le >= a_publier_le)
    and not exists (select 1 from publications where demandee_le > now() - interval '15 minutes')
  from erp_echanges;
$$;

revoke all on function
  erp_suivre(text, text, text),
  erp_empreinte_catalogue(),
  erp_place_photo(uuid, text),
  erp_mettre_en_vente(uuid),
  liaison_publier_fiches(timestamptz, jsonb),
  liaison_lire_rayons(),
  liaison_enregistrer_photo(text, text, text),
  liaison_publication_attendue()
from public, anon, authenticated;
grant execute on function
  liaison_publier_fiches(timestamptz, jsonb),
  liaison_lire_rayons(),
  liaison_enregistrer_photo(text, text, text),
  liaison_publication_attendue()
to service_role;
