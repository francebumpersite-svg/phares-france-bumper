-- Clé Claude (lecture des cartes de visite) collée par le patron dans Réglages.
-- Jamais lisible par l'appli : seules les fonctions serveur y accèdent.
alter table public.config_interne add column if not exists anthropic_api_key text;
