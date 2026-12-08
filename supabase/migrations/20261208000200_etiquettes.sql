-- Onglet « Étiquettes » : base des étiquettes de phares d'origine réparés.
-- Une étiquette par phare (marque, modèle, côté, référence), avec sa mise en page
-- (textes, codes carrés DataMatrix, logo, marque d'homologation) en millimètres.
create table if not exists public.etiquettes (
  id uuid primary key default gen_random_uuid(),
  marque text not null,
  modele text,
  annees text,
  cote text check (cote is null or cote in ('gauche', 'droit', 'paire')),
  type_eclairage text,
  ref text,
  largeur_mm numeric(6, 1) not null default 90,
  hauteur_mm numeric(6, 1) not null default 25,
  elements jsonb not null default '[]'::jsonb,
  photo_origine text,
  note text,
  cree_par uuid references public.profils (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists etiquettes_marque on public.etiquettes (marque, modele);

alter table public.etiquettes enable row level security;

-- Lecture : administrateur, vendeurs, lecture seule
drop policy if exists "etiquettes lecture" on public.etiquettes;
create policy "etiquettes lecture" on public.etiquettes for select using (public.peut_lire());

-- Ajout et modification : administrateur et vendeurs
drop policy if exists "etiquettes ajout" on public.etiquettes;
create policy "etiquettes ajout" on public.etiquettes for insert with check (public.est_equipe());
drop policy if exists "etiquettes maj" on public.etiquettes;
create policy "etiquettes maj" on public.etiquettes for update using (public.est_equipe()) with check (public.est_equipe());

-- Suppression : administrateur seulement
drop policy if exists "etiquettes suppr" on public.etiquettes;
create policy "etiquettes suppr" on public.etiquettes for delete using (public.est_admin());

grant select, insert, update, delete on public.etiquettes to authenticated;
