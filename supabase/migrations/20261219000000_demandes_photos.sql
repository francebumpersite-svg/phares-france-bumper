-- Dropshipping › Photos à prendre : le patron demande à Moussa de photographier un phare
-- (photos d'exemple + description), Moussa ajoute ses photos, le patron les récupère pour le site.
create table if not exists public.demandes_photos (
  id uuid primary key default gen_random_uuid(),
  cree_le timestamptz not null default now(),
  par uuid references public.profils (id) on delete set null default auth.uid(),
  vehicule text,
  ref text,
  description text,
  photos text[] not null default '{}',
  photos_chine text[] not null default '{}',
  note_chine text,
  statut text not null default 'a_faire' check (statut in ('a_faire', 'fait')),
  fait_le timestamptz
);
create index if not exists demandes_photos_cree on public.demandes_photos (cree_le desc);

alter table public.demandes_photos enable row level security;
drop policy if exists demandes_photos_lire on public.demandes_photos;
create policy demandes_photos_lire on public.demandes_photos for select to authenticated
  using (coalesce(public.mon_role() in ('admin', 'chine', 'lecteur', 'vendeur'), false));
drop policy if exists demandes_photos_ajouter on public.demandes_photos;
create policy demandes_photos_ajouter on public.demandes_photos for insert to authenticated
  with check (public.est_admin());
drop policy if exists demandes_photos_modifier on public.demandes_photos;
create policy demandes_photos_modifier on public.demandes_photos for update to authenticated
  using (coalesce(public.mon_role() in ('admin', 'chine'), false)) with check (coalesce(public.mon_role() in ('admin', 'chine'), false));
drop policy if exists demandes_photos_supprimer on public.demandes_photos;
create policy demandes_photos_supprimer on public.demandes_photos for delete to authenticated
  using (public.est_admin());
grant select, insert, update, delete on public.demandes_photos to authenticated;

-- Moussa (rôle chine) peut aussi abonner son téléphone aux notifications (seulement ses propres abonnements)
drop policy if exists "push chine lecture" on public.push_abonnements;
drop policy if exists "push chine ajout" on public.push_abonnements;
drop policy if exists "push chine modif" on public.push_abonnements;
drop policy if exists "push chine suppr" on public.push_abonnements;
create policy "push chine lecture" on public.push_abonnements for select using (public.mon_role() = 'chine' and user_id = auth.uid());
create policy "push chine ajout" on public.push_abonnements for insert with check (public.mon_role() = 'chine' and user_id = auth.uid());
create policy "push chine modif" on public.push_abonnements for update using (public.mon_role() = 'chine' and user_id = auth.uid()) with check (public.mon_role() = 'chine' and user_id = auth.uid());
create policy "push chine suppr" on public.push_abonnements for delete using (public.mon_role() = 'chine' and user_id = auth.uid());

-- Mise à jour en direct de la liste (nouvelle demande, photos ajoutées)
do $$
begin
  alter publication supabase_realtime add table public.demandes_photos;
exception when others then null;
end $$;
