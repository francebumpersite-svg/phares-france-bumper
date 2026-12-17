-- Onglet Transport (patron et Moussa) : transporteurs (nom, RIB, téléphone), transports (enlèvement, destination,
-- colis avec poids et dimensions, prix au kg, suivi, photos) et versements au transporteur.
create or replace function public.acces_transport() returns boolean
language sql stable security definer set search_path = public as $$
  select public.est_patron() or coalesce(public.mon_role() = 'chine', false)
$$;
grant execute on function public.acces_transport() to authenticated;

create table if not exists public.transporteurs (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  rib text,
  telephone text,
  note text,
  cree_le timestamptz not null default now()
);

create table if not exists public.transports (
  id uuid primary key default gen_random_uuid(),
  cree_le timestamptz not null default now(),
  par uuid references public.profils (id) on delete set null default auth.uid(),
  titre text,
  liste_id uuid references public.listes_commande (id) on delete set null,
  transporteur_id uuid references public.transporteurs (id) on delete set null,
  transporteur_nom text,
  rib text,
  lieu_enlevement text,
  destination text,
  date_enlevement date,
  date_arrivee date,
  statut text not null default 'preparation',
  numero_suivi text,
  prix_kg_rmb numeric,
  prix_kg_eur numeric,
  frais_rmb numeric,
  frais_eur numeric,
  colis jsonb not null default '[]'::jsonb,
  photos text[] not null default '{}',
  note text
);

create table if not exists public.transport_versements (
  id uuid primary key default gen_random_uuid(),
  transport_id uuid not null references public.transports (id) on delete cascade,
  date date not null default current_date,
  montant_rmb numeric,
  montant_eur numeric,
  note text,
  cree_le timestamptz not null default now()
);
create index if not exists transport_versements_transport on public.transport_versements (transport_id);

alter table public.transporteurs enable row level security;
alter table public.transports enable row level security;
alter table public.transport_versements enable row level security;

drop policy if exists transporteurs_acces on public.transporteurs;
create policy transporteurs_acces on public.transporteurs for all to authenticated
  using (public.acces_transport()) with check (public.acces_transport());
drop policy if exists transports_acces on public.transports;
create policy transports_acces on public.transports for all to authenticated
  using (public.acces_transport()) with check (public.acces_transport());
drop policy if exists transport_versements_acces on public.transport_versements;
create policy transport_versements_acces on public.transport_versements for all to authenticated
  using (public.acces_transport()) with check (public.acces_transport());

grant select, insert, update, delete on public.transporteurs, public.transports, public.transport_versements to authenticated;
