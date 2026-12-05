-- Onglet Fournisseurs : case « Marques » (BMW, Mercedes…) pour le sélecteur par marque
alter table public.fournisseurs add column if not exists marques text[] not null default '{}';
create index if not exists fournisseurs_marques on public.fournisseurs using gin (marques);
