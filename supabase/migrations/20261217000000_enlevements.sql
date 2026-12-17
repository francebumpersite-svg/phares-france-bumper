-- Enlèvements de pièces chez les fournisseurs (VSI, Chimirec…) : qui, quand, combien de pare-chocs, phares, capots et ailes.
create table if not exists public.enlevements (
  id uuid primary key default gen_random_uuid(),
  cree_le timestamptz not null default now(),
  par uuid references public.profils (id) on delete set null default auth.uid(),
  par_nom text,
  date date not null default current_date,
  fournisseur text not null,
  pare_chocs integer not null default 0 check (pare_chocs >= 0),
  phares integer not null default 0 check (phares >= 0),
  capots integer not null default 0 check (capots >= 0),
  ailes integer not null default 0 check (ailes >= 0),
  note text
);
create index if not exists enlevements_date on public.enlevements (date desc);

alter table public.enlevements enable row level security;
drop policy if exists enlevements_lire on public.enlevements;
create policy enlevements_lire on public.enlevements for select to authenticated
  using (coalesce(public.mon_role() in ('admin', 'vendeur', 'lecteur'), false));
drop policy if exists enlevements_ajouter on public.enlevements;
create policy enlevements_ajouter on public.enlevements for insert to authenticated
  with check (coalesce(public.mon_role() in ('admin', 'vendeur'), false) and par = auth.uid());
drop policy if exists enlevements_modifier on public.enlevements;
create policy enlevements_modifier on public.enlevements for update to authenticated
  using (public.est_admin() or par = auth.uid()) with check (public.est_admin() or par = auth.uid());
drop policy if exists enlevements_supprimer on public.enlevements;
create policy enlevements_supprimer on public.enlevements for delete to authenticated
  using (public.est_admin() or par = auth.uid());
grant select, insert, update, delete on public.enlevements to authenticated;
