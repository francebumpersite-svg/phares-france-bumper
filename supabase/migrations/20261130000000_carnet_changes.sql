-- Carnet des changes : chaque fois que l'équipe change de l'argent (ex. 1 000 € → 7 650 ¥).
-- Visible et modifiable seulement par le patron et le collègue en Chine.
create or replace function public.voit_changes() returns boolean
language sql stable security definer set search_path = public as $$
  select public.est_patron() or coalesce(public.mon_role() = 'chine', false)
$$;

create table if not exists public.changes (
  id uuid primary key default gen_random_uuid(),
  cree_le timestamptz not null default now(),
  par uuid references public.profils (id) on delete set null default auth.uid(),
  donne_montant numeric not null check (donne_montant > 0),
  donne_devise text not null check (donne_devise in ('EUR','USD','MAD','IDR','CNY')),
  recu_montant numeric not null check (recu_montant > 0),
  recu_devise text not null default 'CNY' check (recu_devise in ('EUR','USD','MAD','IDR','CNY')),
  taux_officiel numeric,
  lieu text,
  check (donne_devise <> recu_devise)
);
create index if not exists changes_cree_le on public.changes (cree_le desc);

alter table public.changes enable row level security;
drop policy if exists changes_lire on public.changes;
create policy changes_lire on public.changes for select to authenticated using (public.voit_changes());
drop policy if exists changes_ajouter on public.changes;
create policy changes_ajouter on public.changes for insert to authenticated
  with check (public.voit_changes() and par = auth.uid());
drop policy if exists changes_supprimer on public.changes;
create policy changes_supprimer on public.changes for delete to authenticated
  using (public.voit_changes() and (par = auth.uid() or public.est_patron()));
grant select, insert, delete on public.changes to authenticated;
