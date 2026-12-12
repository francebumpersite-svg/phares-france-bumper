-- Onglet « Commande pare-chocs » : liste en cours des pare-chocs à commander en Chine (sans photo).
create table if not exists public.pare_chocs_commande (
  id uuid primary key default gen_random_uuid(),
  cree_le timestamptz not null default now(),
  shopify_id text,
  titre_site text,
  stock_site integer,
  marque text not null default '',
  modele text not null default '',
  position text not null default 'avant' check (position in ('avant', 'arriere')),
  debut text,
  fin text,
  finition text,
  options text[] not null default '{}',
  option_autre text,
  livre text not null default 'nu' check (livre in ('nu', 'calandre')),
  quantite integer not null default 1 check (quantite > 0),
  ref text,
  prix_rmb numeric(12, 2),
  prix_eur numeric(12, 2),
  note text
);
alter table public.pare_chocs_commande enable row level security;
drop policy if exists pare_chocs_commande_equipe on public.pare_chocs_commande;
create policy pare_chocs_commande_equipe on public.pare_chocs_commande for all to authenticated
  using (coalesce(public.mon_role() in ('admin', 'chine'), false))
  with check (coalesce(public.mon_role() in ('admin', 'chine'), false));
grant select, insert, update, delete on public.pare_chocs_commande to authenticated;

-- Les listes envoyées gardent leur sorte (phares ou pare-chocs) ; même numérotation FB-xxxx
alter table public.listes_commande add column if not exists categorie text not null default 'phares';
alter table public.listes_commande drop constraint if exists listes_commande_categorie_check;
alter table public.listes_commande add constraint listes_commande_categorie_check check (categorie in ('phares', 'pare_chocs'));
