-- Onglet « Commande 2 » : phares d'une liste envoyée cochés « contrôlé » à la réception (ids des phares)
alter table public.listes_commande add column if not exists controles jsonb not null default '[]'::jsonb;
