-- Onglet Acomptes (patron) : commandes fournisseurs, acomptes versés (date, ¥, €), total et reste à payer.
create table if not exists public.commandes_fournisseur (
  id uuid primary key default gen_random_uuid(),
  cree_le timestamptz not null default now(),
  fournisseur_id uuid references public.fournisseurs (id) on delete set null,
  fournisseur_nom text not null,
  titre text,
  total_rmb numeric(14, 2),
  total_eur numeric(14, 2),
  note text
);
create table if not exists public.versements_fournisseur (
  id uuid primary key default gen_random_uuid(),
  cree_le timestamptz not null default now(),
  commande_id uuid not null references public.commandes_fournisseur (id) on delete cascade,
  date date not null default current_date,
  montant_rmb numeric(14, 2),
  montant_eur numeric(14, 2),
  note text,
  check (montant_rmb is not null or montant_eur is not null)
);
create index if not exists versements_fournisseur_commande on public.versements_fournisseur (commande_id, date);

alter table public.commandes_fournisseur enable row level security;
alter table public.versements_fournisseur enable row level security;
drop policy if exists commandes_fournisseur_patron on public.commandes_fournisseur;
create policy commandes_fournisseur_patron on public.commandes_fournisseur for all to authenticated
  using (public.est_patron()) with check (public.est_patron());
drop policy if exists versements_fournisseur_patron on public.versements_fournisseur;
create policy versements_fournisseur_patron on public.versements_fournisseur for all to authenticated
  using (public.est_patron()) with check (public.est_patron());
grant select, insert, update, delete on public.commandes_fournisseur, public.versements_fournisseur to authenticated;
