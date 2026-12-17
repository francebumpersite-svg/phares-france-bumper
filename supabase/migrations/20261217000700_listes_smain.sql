-- Onglet « Liste Smain » (patron et Moussa) : listes de phares avant / feux arrière pris par Smain,
-- avec date, fichiers d'origine (photo, PDF, Excel), lignes (modèle, référence, quantité, prix ¥ et €).
create or replace function public.acces_smain() returns boolean
language sql stable security definer set search_path = public as $$
  select public.est_patron() or coalesce(public.mon_role() = 'chine', false)
$$;
grant execute on function public.acces_smain() to authenticated;

create table if not exists public.listes_smain (
  id uuid primary key default gen_random_uuid(),
  cree_le timestamptz not null default now(),
  par uuid references public.profils (id) on delete set null default auth.uid(),
  date date not null default current_date,
  titre text,
  fichiers jsonb not null default '[]'::jsonb,
  lignes jsonb not null default '[]'::jsonb,
  note text
);
alter table public.listes_smain enable row level security;
drop policy if exists listes_smain_acces on public.listes_smain;
create policy listes_smain_acces on public.listes_smain for all to authenticated
  using (public.acces_smain()) with check (public.acces_smain());
grant select, insert, update, delete on public.listes_smain to authenticated;
