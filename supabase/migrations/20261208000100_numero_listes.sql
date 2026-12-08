-- Numéro de référence de chaque liste envoyée (Réf. FB-0001…), repris dans les acomptes
alter table public.listes_commande add column if not exists numero integer;
create sequence if not exists public.listes_commande_numero_seq owned by public.listes_commande.numero;
with o as (select id, row_number() over (order by cree_le, id) as n from public.listes_commande where numero is null)
update public.listes_commande l set numero = o.n from o where l.id = o.id;
select setval('public.listes_commande_numero_seq', coalesce((select max(numero) from public.listes_commande), 0) + 1, false);
alter table public.listes_commande alter column numero set default nextval('public.listes_commande_numero_seq');
alter table public.listes_commande alter column numero set not null;
create unique index if not exists listes_commande_numero on public.listes_commande (numero);
grant usage, select on sequence public.listes_commande_numero_seq to authenticated;

-- Une commande fournisseur (onglet Acomptes) peut être reliée à une liste envoyée
alter table public.commandes_fournisseur add column if not exists liste_id uuid references public.listes_commande (id) on delete set null;
