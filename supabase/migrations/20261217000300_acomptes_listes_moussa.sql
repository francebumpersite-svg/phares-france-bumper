-- Totaux et acomptes des listes envoyées, visibles par le patron et par le collègue en Chine (Moussa).
-- Lecture seule, sans le nom du fournisseur / agent ni les notes (les tables restent réservées au patron).
create or replace function public.acomptes_listes()
returns table (liste_id uuid, total_rmb numeric, total_eur numeric, paye_rmb numeric, paye_eur numeric, versements jsonb)
language sql stable security definer set search_path = public as $$
  select c.liste_id,
         sum(c.total_rmb),
         sum(c.total_eur),
         (select coalesce(sum(x.montant_rmb), 0) from public.versements_fournisseur x
            join public.commandes_fournisseur c2 on c2.id = x.commande_id where c2.liste_id = c.liste_id),
         (select coalesce(sum(x.montant_eur), 0) from public.versements_fournisseur x
            join public.commandes_fournisseur c2 on c2.id = x.commande_id where c2.liste_id = c.liste_id),
         (select coalesce(jsonb_agg(jsonb_build_object('date', x.date, 'rmb', x.montant_rmb, 'eur', x.montant_eur) order by x.date, x.cree_le), '[]'::jsonb)
            from public.versements_fournisseur x
            join public.commandes_fournisseur c2 on c2.id = x.commande_id where c2.liste_id = c.liste_id)
  from public.commandes_fournisseur c
  where c.liste_id is not null
    and (public.est_patron() or coalesce(public.mon_role() = 'chine', false))
  group by c.liste_id;
$$;
revoke all on function public.acomptes_listes() from public;
grant execute on function public.acomptes_listes() to authenticated;

-- Listes envoyées : Moussa peut aussi supprimer une liste de l'historique (mêmes droits que le patron dans Commande phare)
drop policy if exists listes_commande_supprimer on public.listes_commande;
create policy listes_commande_supprimer on public.listes_commande for delete to authenticated
  using (public.est_admin() or par = auth.uid() or coalesce(public.mon_role() = 'chine', false));
