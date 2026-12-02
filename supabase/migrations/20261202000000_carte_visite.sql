-- Carte de visite scannée : photo(s) de la carte + champs lus et traduits en français
alter table public.fournisseurs add column if not exists carte_visite text[] not null default '{}';
alter table public.fournisseurs add column if not exists nom_chinois text;
alter table public.fournisseurs add column if not exists telephone text;
alter table public.fournisseurs add column if not exists email text;
alter table public.fournisseurs add column if not exists site_web text;
alter table public.fournisseurs add column if not exists produits text;
alter table public.fournisseurs add column if not exists adresse_chinois text;
