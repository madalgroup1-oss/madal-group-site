-- MADAL GROUP — page /commande : jour souhaité, client reconnu par son lien WhatsApp, envoi sans doublon
-- Contrat d'échange : docs/liaison-madal-one.md
--
-- Le lien personnel est créé par Madal One. Le site n'en garde que l'empreinte SHA-256 : la base ne
-- permet pas de reconstituer un lien.

alter table commandes
  add column date_souhaitee date,
  add column client_hash text check (client_hash ~ '^[0-9a-f]{64}$'),
  -- Tirée par le navigateur : un renvoi après une coupure rend la commande déjà enregistrée
  add column cle_envoi uuid unique;
create index commandes_client_idx on commandes (client_hash, cree_le desc) where client_hash is not null;

-- Nouveaux paramètres facultatifs : la fonction commander déjà en ligne continue de fonctionner
drop function enregistrer_commande(text, text, mode_remise, text, text, boolean, text, jsonb);
create function enregistrer_commande(
  p_nom text, p_telephone text, p_mode mode_remise, p_quartier text, p_commentaire text,
  p_consentement boolean, p_ip_hash text, p_lignes jsonb,
  p_date_souhaitee date default null, p_client_hash text default null, p_cle_envoi uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_commande commandes;
  v_attendues integer;
  v_inserees integer;
  v_deja boolean := false;
begin
  if p_lignes is null or jsonb_typeof(p_lignes) <> 'array'
     or jsonb_array_length(p_lignes) not between 1 and 50 then
    raise exception 'lignes_invalides' using errcode = '22023';
  end if;
  v_attendues := jsonb_array_length(p_lignes);
  if (select count(distinct l ->> 'forme_id') from jsonb_array_elements(p_lignes) l) <> v_attendues then
    raise exception 'lignes_invalides' using errcode = '22023';
  end if;

  insert into commandes (numero, nom, telephone, mode, quartier, commentaire, consentement, ip_hash,
    date_souhaitee, client_hash, cle_envoi)
  values (
    'WEB-' || to_char(now() at time zone 'Africa/Abidjan', 'YYYY') || '-'
      || lpad(nextval('commandes_numero_seq')::text, 5, '0'),
    p_nom, p_telephone, p_mode, nullif(trim(p_quartier), ''), nullif(trim(p_commentaire), ''),
    p_consentement, p_ip_hash, p_date_souhaitee, p_client_hash, p_cle_envoi
  )
  on conflict (cle_envoi) do nothing
  returning * into v_commande;

  if v_commande.id is null then
    select * into strict v_commande from commandes where cle_envoi = p_cle_envoi;
    v_deja := true;
  else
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
  end if;

  return jsonb_build_object('numero', v_commande.numero, 'deja_enregistree', v_deja,
    'total_estime_fcfa', v_commande.total_estime_fcfa, 'prix_a_confirmer', v_commande.prix_a_confirmer,
    'lignes', (
      select jsonb_agg(jsonb_build_object('produit', produit, 'forme', forme, 'unite', unite,
        'quantite', quantite, 'prix_unitaire_fcfa', prix_unitaire_fcfa) order by produit, forme)
      from commande_lignes where commande_id = v_commande.id));
end;
$$;

-- Coordonnées et produits de la dernière commande passée avec ce lien, ou null. Réservé à la fonction
-- commander, qui les masque avant de répondre au navigateur. Une commande annulée ne compte pas :
-- annuler suffit pour qu'une fausse identité ne soit plus proposée. Au-delà d'un an, le lien est oublié.
create function client_de_commande(p_client_hash text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'nom', c.nom, 'telephone', c.telephone, 'mode', c.mode,
    'quartier', (
      select q.quartier from commandes q
      where q.client_hash = p_client_hash and q.statut <> 'annulee' and q.quartier is not null
        and q.cree_le > now() - interval '1 year'
      order by q.cree_le desc limit 1),
    'lignes', (
      select coalesce(jsonb_agg(jsonb_build_object('forme_id', l.forme_id, 'quantite', l.quantite)
        order by l.produit, l.forme), '[]')
      from commande_lignes l
      join produit_formes f on f.id = l.forme_id and f.visible
      join produits p on p.id = f.produit_id and p.visible
      where l.commande_id = c.id))
  from commandes c
  where c.client_hash = p_client_hash and c.statut <> 'annulee' and c.cree_le > now() - interval '1 year'
  order by c.cree_le desc limit 1;
$$;

-- Deux champs de plus pour Madal One : jour souhaité et empreinte du lien (conversation WhatsApp)
create or replace function liaison_lire_commandes()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'numero', c.numero, 'cree_le', c.cree_le, 'nom', c.nom, 'telephone', c.telephone,
    'mode', c.mode, 'quartier', c.quartier, 'commentaire', c.commentaire,
    'date_souhaitee', c.date_souhaitee, 'client_hash', c.client_hash,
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

revoke all on function
  enregistrer_commande(text, text, mode_remise, text, text, boolean, text, jsonb, date, text, uuid),
  client_de_commande(text)
from public, anon, authenticated;
grant execute on function
  enregistrer_commande(text, text, mode_remise, text, text, boolean, text, jsonb, date, text, uuid),
  client_de_commande(text)
to service_role;
