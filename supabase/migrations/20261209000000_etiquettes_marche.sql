-- Étiquettes : marché du phare (Europe, conduite à droite, USA) et autres infos lues sur la photo
alter table public.etiquettes add column if not exists marche text check (marche is null or marche in ('europe', 'conduite_droite', 'usa'));
alter table public.etiquettes add column if not exists infos jsonb not null default '{}'::jsonb;
