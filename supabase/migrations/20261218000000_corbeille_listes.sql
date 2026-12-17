-- Corbeille : une liste supprimée n'est plus effacée tout de suite, elle va dans la corbeille
-- et on peut la remettre (listes envoyées phares / pare-chocs, listes Smain).
alter table public.listes_commande add column if not exists supprimee_le timestamptz;
alter table public.listes_commande add column if not exists supprimee_par uuid references public.profils (id) on delete set null;
alter table public.listes_smain add column if not exists supprimee_le timestamptz;
alter table public.listes_smain add column if not exists supprimee_par uuid references public.profils (id) on delete set null;
