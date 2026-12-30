-- MADAL GROUP — avis des clients livrés. Contrat complet : docs/liaison-madal-one.md
-- Un avis par commande livrée, déposé avec un lien personnel dont la base ne garde que l'empreinte.
-- Rien n'est public avant la décision de l'équipe (statut « publie »), et jamais le nom du client.
-- À appliquer avant de déployer les fonctions avis et liaison-madal-one, puis les pages.

create type statut_avis as enum ('attente', 'publie', 'refuse', 'essai');

create table avis (
  id uuid primary key default gen_random_uuid(),
  commande_id uuid not null unique references commandes (id) on delete cascade,
  jeton_hash text not null unique check (jeton_hash ~ '^[0-9a-f]{64}$'),
  ouvert_le timestamptz not null default now(),
  -- Réponse du client
  recu_le timestamptz,
  note smallint check (note between 1 and 5),
  commentaire text check (char_length(commentaire) between 1 and 600),
  commune text check (char_length(commune) <= 40),
  -- Décision de l'équipe, prise dans Madal One
  transmis_le timestamptz,
  statut statut_avis not null default 'attente',
  check ((recu_le is null) = (note is null)),
  check (statut <> 'publie' or note is not null)
);
create index avis_publies_idx on avis (recu_le desc) where statut = 'publie';

alter table avis enable row level security;
create policy avis_lecture_publique on avis for select to anon, authenticated
  using (statut = 'publie');

-- Ni la commande, ni l'empreinte du lien ne sont lisibles par le public
revoke all on avis from anon, authenticated;
grant select (id, note, commentaire, commune, recu_le) on avis to anon, authenticated;
grant select, insert, update, delete on avis to service_role;

-- ---------------------------------------------------------------------------
-- Page /avis (fonction avis)
-- ---------------------------------------------------------------------------
-- Ce que voit le porteur du lien ; null si le lien est inconnu ou a plus de 60 jours
create function avis_lire(p_jeton_hash text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'numero', c.numero,
    'note', a.note,
    'lignes', (select coalesce(jsonb_agg(jsonb_build_object('produit', l.produit, 'quantite', l.quantite)), '[]')
               from commande_lignes l where l.commande_id = c.id))
  from avis a join commandes c on c.id = a.commande_id
  where a.jeton_hash = p_jeton_hash and a.ouvert_le > now() - interval '60 days';
$$;

-- Seule la commune est gardée, jamais le quartier écrit par le client
create function commune_de(p_quartier text)
returns text
language sql
immutable
set search_path = public
as $$
  select nom from (
    select nom, strpos(translate(lower(coalesce(p_quartier, '')), 'éèêë-', 'eeee '),
                       translate(lower(nom), 'éèêë-', 'eeee ')) as place
    from unnest(array['Abobo', 'Adjamé', 'Anyama', 'Attécoubé', 'Bingerville', 'Cocody', 'Koumassi', 'Marcory',
                      'Plateau', 'Port-Bouët', 'Songon', 'Treichville', 'Yopougon', 'Grand-Bassam']) as nom
  ) communes
  where place > 0 order by place limit 1;
$$;

create function avis_enregistrer(p_jeton_hash text, p_note integer, p_commentaire text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_avis avis;
begin
  select * into v_avis from avis
  where jeton_hash = p_jeton_hash and ouvert_le > now() - interval '60 days' for update;
  if v_avis.id is null then return 'introuvable'; end if;
  if v_avis.note is not null then return 'deja_recu'; end if;
  update avis set
    recu_le = now(),
    note = p_note,
    commentaire = nullif(btrim(p_commentaire), ''),
    commune = (select commune_de(quartier) from commandes where id = v_avis.commande_id)
  where id = v_avis.id;
  return 'ok';
end;
$$;

-- ---------------------------------------------------------------------------
-- Madal One (fonction liaison-madal-one)
-- ---------------------------------------------------------------------------
create function liaison_ouvrir_avis(p_numero text, p_jeton_hash text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_commande commandes;
begin
  select * into v_commande from commandes where numero = p_numero;
  if v_commande.id is null then return 'introuvable'; end if;
  if v_commande.statut <> 'livree' then return 'non_livree'; end if;
  insert into avis (commande_id, jeton_hash) values (v_commande.id, p_jeton_hash)
  on conflict (commande_id) do update set jeton_hash = excluded.jeton_hash, ouvert_le = now()
  where avis.note is null;
  return 'ok';
end;
$$;

create function liaison_lire_avis()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(avis_recu order by recu_le), '[]') from (
    select a.recu_le, jsonb_build_object('numero', c.numero, 'recu_le', a.recu_le, 'note', a.note,
      'commentaire', a.commentaire, 'commune', a.commune) as avis_recu
    from avis a join commandes c on c.id = a.commande_id
    where a.recu_le is not null and a.transmis_le is null
    order by a.recu_le limit 100
  ) recus;
$$;

create function liaison_accuser_avis(p_numero text)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  update avis set transmis_le = now()
  where commande_id = (select id from commandes where numero = p_numero) and recu_le is not null;
  return 'ok';
end;
$$;

-- Rend « ok », « inchange » ou « introuvable »
create function liaison_regler_avis(p_numero text, p_statut statut_avis)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_avis avis;
begin
  select a.* into v_avis from avis a join commandes c on c.id = a.commande_id
  where c.numero = p_numero and a.note is not null for update of a;
  if v_avis.id is null then return 'introuvable'; end if;
  if v_avis.statut = p_statut then return 'inchange'; end if;
  update avis set statut = p_statut where id = v_avis.id;
  return 'ok';
end;
$$;

-- ---------------------------------------------------------------------------
-- Note moyenne : tous les avis reçus comptent, même non publiés, sauf les essais. Rien avant 5 avis.
-- ---------------------------------------------------------------------------
create function resume_avis()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when count(*) >= 5 then jsonb_build_object('nombre', count(*), 'moyenne', round(avg(note), 1)) end
  from avis where note is not null and statut <> 'essai';
$$;

revoke all on function avis_lire(text), avis_enregistrer(text, integer, text), commune_de(text),
  liaison_ouvrir_avis(text, text), liaison_lire_avis(), liaison_accuser_avis(text),
  liaison_regler_avis(text, statut_avis), resume_avis()
from public, anon, authenticated;
grant execute on function avis_lire(text), avis_enregistrer(text, integer, text),
  liaison_ouvrir_avis(text, text), liaison_lire_avis(), liaison_accuser_avis(text),
  liaison_regler_avis(text, statut_avis)
to service_role;
grant execute on function resume_avis() to anon, authenticated, service_role;
