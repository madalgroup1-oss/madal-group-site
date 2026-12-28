-- MADAL GROUP — formes de vente, commandes et liaison avec Madal One (one.madalgroup.ci)
-- Contrat d'échange : docs/liaison-madal-one.md
--
-- Principe : Madal One appelle le site (jamais l'inverse) par l'Edge Function liaison-madal-one.
-- Le public n'a aucun droit sur les commandes ; il lit les formes visibles, sans le code interne.

create type disponibilite_produit as enum ('disponible', 'stock_limite', 'sur_commande');
create type statut_commande as enum ('recue', 'confirmee', 'en_preparation', 'livree', 'annulee');
create type mode_remise as enum ('livraison', 'retrait');

-- ---------------------------------------------------------------------------
-- Formes de vente d'un produit : vivant, frais entier, découpé…
-- ---------------------------------------------------------------------------
create table produit_formes (
  id uuid primary key default gen_random_uuid(),
  produit_id uuid not null references produits (id) on delete cascade,
  nom text not null check (char_length(nom) between 2 and 60),
  unite text not null default 'unité' check (char_length(unite) between 1 and 40),
  prix_fcfa integer check (prix_fcfa is null or prix_fcfa > 0),
  photo_path text,
  disponibilite disponibilite_produit not null default 'disponible',
  -- Code du produit dans Madal One ; vide : forme gérée à la main dans /admin
  code_erp text unique check (code_erp is null or code_erp ~ '^[A-Z0-9][A-Z0-9-]{1,29}$'),
  synchronise_le timestamptz,
  visible boolean not null default true,
  ordre integer not null default 0,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  unique (produit_id, nom)
);
create trigger produit_formes_maj before update on produit_formes
  for each row execute function maj_modifie_le();

-- Tout produit a au moins une forme, « Standard », que l'administrateur renomme ou complète.
-- Les prix se lisent désormais ici ; produits.prix_fcfa et produits.conditionnement ne servent plus
-- qu'à remplir cette première forme.
create function creer_forme_standard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into produit_formes (produit_id, nom, unite, prix_fcfa)
  values (
    new.id,
    'Standard',
    left(coalesce(nullif(regexp_replace(trim(new.conditionnement), '^(l''|l’|le |la )', '', 'i'), ''), 'unité'), 40),
    nullif(new.prix_fcfa, 0)
  );
  return new;
end;
$$;
revoke all on function creer_forme_standard() from public, anon, authenticated;
create trigger produits_forme_standard after insert on produits
  for each row execute function creer_forme_standard();

-- Reprise des produits existants, avec leur prix et leur conditionnement actuels
insert into produit_formes (produit_id, nom, unite, prix_fcfa)
select id, 'Standard',
  left(coalesce(nullif(regexp_replace(trim(conditionnement), '^(l''|l’|le |la )', '', 'i'), ''), 'unité'), 40),
  nullif(prix_fcfa, 0)
from produits;

-- ---------------------------------------------------------------------------
-- Commandes : insertion par enregistrer_commande() uniquement
-- ---------------------------------------------------------------------------
create sequence commandes_numero_seq;

create table commandes (
  id uuid primary key default gen_random_uuid(),
  numero text not null unique,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  nom text not null check (char_length(nom) between 2 and 100),
  telephone text not null check (char_length(telephone) between 8 and 20),
  mode mode_remise not null,
  quartier text check (char_length(quartier) <= 150),
  commentaire text check (char_length(commentaire) <= 1000),
  consentement boolean not null check (consentement),
  statut statut_commande not null default 'recue',
  total_estime_fcfa bigint not null default 0,
  prix_a_confirmer boolean not null default false,
  -- Liaison Madal One
  transmise_le timestamptz,
  ref_erp text unique,
  note_interne text,
  ip_hash text,
  check (mode = 'retrait' or quartier is not null)
);
create index commandes_liste_idx on commandes (statut, cree_le desc);
create index commandes_ip_idx on commandes (ip_hash, cree_le desc);
create index commandes_a_transmettre_idx on commandes (cree_le) where transmise_le is null;
create trigger commandes_maj before update on commandes
  for each row execute function maj_modifie_le();

-- Libellé et prix copiés : une commande ne change pas quand le catalogue change
create table commande_lignes (
  id uuid primary key default gen_random_uuid(),
  commande_id uuid not null references commandes (id) on delete cascade,
  forme_id uuid references produit_formes (id) on delete set null,
  code_erp text,
  produit text not null,
  forme text not null,
  unite text not null,
  quantite integer not null check (quantite between 1 and 999),
  prix_unitaire_fcfa integer
);
create index commande_lignes_commande_idx on commande_lignes (commande_id);
create index commande_lignes_forme_idx on commande_lignes (forme_id);

-- ---------------------------------------------------------------------------
-- Sécurité : RLS et droits explicites
-- ---------------------------------------------------------------------------
alter table produit_formes  enable row level security;
alter table commandes       enable row level security;
alter table commande_lignes enable row level security;

create policy "lecture publique" on produit_formes
  for select using (
    visible and exists (select 1 from produits p where p.id = produit_id and p.visible)
  );
create policy "administration" on produit_formes
  for all to authenticated using (est_admin()) with check (est_admin());
create policy "lecture admin" on commandes
  for select to authenticated using (est_admin());
create policy "suivi admin" on commandes
  for update to authenticated using (est_admin()) with check (est_admin());
create policy "lecture admin" on commande_lignes
  for select to authenticated using (est_admin());

revoke all on produit_formes, commandes, commande_lignes from public, anon, authenticated;
revoke all on sequence commandes_numero_seq from public, anon, authenticated;

-- code_erp et synchronise_le restent internes
grant select (id, produit_id, nom, unite, prix_fcfa, photo_path, disponibilite, visible, ordre)
  on produit_formes to anon;
grant select, insert, update, delete on produit_formes to authenticated;
grant select on commandes, commande_lignes to authenticated;
grant update (statut, note_interne) on commandes to authenticated;
-- Edge Function commander : comptage des envois récents
grant select on commandes to service_role;

-- ---------------------------------------------------------------------------
-- Fonctions réservées aux Edge Functions (service_role)
-- ---------------------------------------------------------------------------

-- Enregistre une commande et ses lignes en une seule transaction.
-- Les prix viennent de la base, jamais du navigateur.
create function enregistrer_commande(
  p_nom text, p_telephone text, p_mode mode_remise, p_quartier text, p_commentaire text,
  p_consentement boolean, p_ip_hash text, p_lignes jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_commande commandes;
  v_attendues integer;
  v_inserees integer;
begin
  if p_lignes is null or jsonb_typeof(p_lignes) <> 'array'
     or jsonb_array_length(p_lignes) not between 1 and 50 then
    raise exception 'lignes_invalides' using errcode = '22023';
  end if;
  v_attendues := jsonb_array_length(p_lignes);
  if (select count(distinct l ->> 'forme_id') from jsonb_array_elements(p_lignes) l) <> v_attendues then
    raise exception 'lignes_invalides' using errcode = '22023';
  end if;

  insert into commandes (numero, nom, telephone, mode, quartier, commentaire, consentement, ip_hash)
  values (
    'WEB-' || to_char(now() at time zone 'Africa/Abidjan', 'YYYY') || '-'
      || lpad(nextval('commandes_numero_seq')::text, 5, '0'),
    p_nom, p_telephone, p_mode, nullif(trim(p_quartier), ''), nullif(trim(p_commentaire), ''),
    p_consentement, p_ip_hash
  )
  returning * into v_commande;

  insert into commande_lignes
    (commande_id, forme_id, code_erp, produit, forme, unite, quantite, prix_unitaire_fcfa)
  select v_commande.id, f.id, f.code_erp, p.nom, f.nom, f.unite, (l ->> 'quantite')::integer, f.prix_fcfa
  from jsonb_array_elements(p_lignes) l
  join produit_formes f on f.id = (l ->> 'forme_id')::uuid and f.visible
  join produits p on p.id = f.produit_id and p.visible;
  get diagnostics v_inserees = row_count;
  if v_inserees <> v_attendues then
    raise exception 'produit_indisponible' using errcode = '22023';
  end if;

  update commandes c
  set total_estime_fcfa = t.total, prix_a_confirmer = t.a_confirmer
  from (
    select coalesce(sum(quantite::bigint * prix_unitaire_fcfa), 0) as total,
           bool_or(prix_unitaire_fcfa is null) as a_confirmer
    from commande_lignes where commande_id = v_commande.id
  ) t
  where c.id = v_commande.id
  returning c.* into v_commande;

  return jsonb_build_object('numero', v_commande.numero,
    'total_estime_fcfa', v_commande.total_estime_fcfa, 'prix_a_confirmer', v_commande.prix_a_confirmer,
    'lignes', (
      select jsonb_agg(jsonb_build_object('produit', produit, 'forme', forme, 'unite', unite,
        'quantite', quantite, 'prix_unitaire_fcfa', prix_unitaire_fcfa) order by produit, forme)
      from commande_lignes where commande_id = v_commande.id));
end;
$$;

-- Prix et disponibilités envoyés par Madal One. Une clé prix_fcfa absente laisse le prix inchangé ;
-- un envoi plus ancien que le dernier reçu est ignoré.
create function liaison_publier_produits(p_emis_le timestamptz, p_produits jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mis_a_jour integer;
  v_inconnus jsonb;
begin
  update produit_formes f
  set prix_fcfa = case when e ? 'prix_fcfa' then (e ->> 'prix_fcfa')::integer else f.prix_fcfa end,
      disponibilite = (e ->> 'disponibilite')::disponibilite_produit,
      synchronise_le = p_emis_le
  from jsonb_array_elements(p_produits) e
  where f.code_erp = e ->> 'code'
    and (f.synchronise_le is null or f.synchronise_le < p_emis_le);
  get diagnostics v_mis_a_jour = row_count;

  select coalesce(jsonb_agg(e ->> 'code'), '[]') into v_inconnus
  from jsonb_array_elements(p_produits) e
  where not exists (select 1 from produit_formes f where f.code_erp = e ->> 'code');

  return jsonb_build_object('mis_a_jour', v_mis_a_jour, 'codes_inconnus', v_inconnus);
end;
$$;

-- Commandes pas encore reprises par Madal One, les plus anciennes d'abord. Celles déjà livrées ou
-- annulées à la main dans /admin sont closes : les reprendre ferait livrer deux fois.
create function liaison_lire_commandes()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'numero', c.numero, 'cree_le', c.cree_le, 'nom', c.nom, 'telephone', c.telephone,
    'mode', c.mode, 'quartier', c.quartier, 'commentaire', c.commentaire,
    'total_estime_fcfa', c.total_estime_fcfa, 'prix_a_confirmer', c.prix_a_confirmer,
    'lignes', (
      select jsonb_agg(jsonb_build_object('code', l.code_erp, 'produit', l.produit, 'forme', l.forme,
        'unite', l.unite, 'quantite', l.quantite, 'prix_unitaire_fcfa', l.prix_unitaire_fcfa)
        order by l.produit, l.forme)
      from commande_lignes l where l.commande_id = c.id)
  ) order by c.cree_le), '[]')
  from (
    select * from commandes where transmise_le is null and statut not in ('livree', 'annulee')
    order by cree_le limit 50
  ) c;
$$;

-- Madal One confirme avoir créé la commande. Répétable avec la même référence sans effet de bord.
create function liaison_accuser_commande(p_numero text, p_ref_erp text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ref text;
begin
  select ref_erp into v_ref from commandes where numero = p_numero for update;
  if not found then return 'introuvable'; end if;
  if v_ref is not null then
    return case when v_ref = p_ref_erp then 'ok' else 'deja_transmise' end;
  end if;
  update commandes set ref_erp = p_ref_erp, transmise_le = now() where numero = p_numero;
  return 'ok';
end;
$$;

-- Avancement décidé dans Madal One. Une commande livrée ou annulée ne change plus.
create function liaison_changer_statut(p_numero text, p_statut statut_commande)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_commande commandes;
begin
  select * into v_commande from commandes where numero = p_numero for update;
  if not found or v_commande.ref_erp is null then return 'introuvable'; end if;
  if v_commande.statut = p_statut then return 'ok'; end if;
  if v_commande.statut in ('livree', 'annulee') then return 'commande_close'; end if;
  update commandes set statut = p_statut where id = v_commande.id;
  return 'ok';
end;
$$;

revoke all on function
  enregistrer_commande(text, text, mode_remise, text, text, boolean, text, jsonb),
  liaison_publier_produits(timestamptz, jsonb),
  liaison_lire_commandes(),
  liaison_accuser_commande(text, text),
  liaison_changer_statut(text, statut_commande)
from public, anon, authenticated;
grant execute on function
  enregistrer_commande(text, text, mode_remise, text, text, boolean, text, jsonb),
  liaison_publier_produits(timestamptz, jsonb),
  liaison_lire_commandes(),
  liaison_accuser_commande(text, text),
  liaison_changer_statut(text, statut_commande)
to service_role;
