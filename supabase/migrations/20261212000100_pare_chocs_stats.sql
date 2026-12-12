-- Indicateurs des pare-chocs du site (lecture seule de Shopify, recalculés par la fonction stats-pare-chocs) :
-- stock de la fiche, stock de toutes les fiches du même modèle (rupture totale) et best-sellers.
create table if not exists public.pare_chocs_stats (
  produit_id text primary key,
  groupe text not null,
  stock integer,
  stock_groupe integer,
  ventes_groupe integer not null default 0,
  best boolean not null default false,
  maj timestamptz not null default now()
);
create index if not exists pare_chocs_stats_groupe on public.pare_chocs_stats (groupe);
alter table public.pare_chocs_stats enable row level security;
drop policy if exists pare_chocs_stats_lecture on public.pare_chocs_stats;
create policy pare_chocs_stats_lecture on public.pare_chocs_stats for select to authenticated
  using (coalesce(public.mon_role() in ('admin', 'chine'), false));
grant select on public.pare_chocs_stats to authenticated;

-- Avancement du calcul (fait en plusieurs petits appels pour ne pas dépasser le temps d'une fonction)
create table if not exists public.pare_chocs_stats_etat (
  id integer primary key default 1 check (id = 1),
  run text,
  phase text not null default 'fini',
  curseur text,
  ventes jsonb not null default '{}',
  jours integer not null default 365,
  fini_le timestamptz
);
alter table public.pare_chocs_stats_etat enable row level security;
