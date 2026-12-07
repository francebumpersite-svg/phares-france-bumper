-- Listes de commande phares envoyées (WhatsApp, WeChat, PDF…) : gardées pour retrouver les phares choisis.
-- Copie des phares au moment de l'envoi (modèle, côté, réf., quantité, photo) ; jamais de prix ici.
create table if not exists public.listes_commande (
  id uuid primary key default gen_random_uuid(),
  cree_le timestamptz not null default now(),
  par uuid references public.profils (id) on delete set null default auth.uid(),
  type text not null default 'liste' check (type in ('liste', 'pdf')),
  avec_ref boolean not null default true,
  nom text,
  phares jsonb not null default '[]'::jsonb
);
create index if not exists listes_commande_cree_le on public.listes_commande (cree_le desc);

alter table public.listes_commande enable row level security;
drop policy if exists listes_commande_lire on public.listes_commande;
create policy listes_commande_lire on public.listes_commande for select to authenticated
  using (coalesce(public.mon_role() in ('admin', 'chine', 'lecteur'), false));
drop policy if exists listes_commande_ajouter on public.listes_commande;
create policy listes_commande_ajouter on public.listes_commande for insert to authenticated
  with check (coalesce(public.mon_role() in ('admin', 'chine'), false) and par = auth.uid());
drop policy if exists listes_commande_modifier on public.listes_commande;
create policy listes_commande_modifier on public.listes_commande for update to authenticated
  using (public.est_admin() or par = auth.uid()) with check (public.est_admin() or par = auth.uid());
drop policy if exists listes_commande_supprimer on public.listes_commande;
create policy listes_commande_supprimer on public.listes_commande for delete to authenticated
  using (public.est_admin() or par = auth.uid());
grant select, insert, update, delete on public.listes_commande to authenticated;
