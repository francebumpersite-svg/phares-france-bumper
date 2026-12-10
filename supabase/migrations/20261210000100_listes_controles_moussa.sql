-- Commande 2 : Moussa (collègue en Chine) peut aussi cocher « contrôlé » sur toutes les listes envoyées,
-- y compris celles envoyées par le patron
drop policy if exists listes_commande_modifier on public.listes_commande;
create policy listes_commande_modifier on public.listes_commande for update to authenticated
  using (public.est_admin() or par = auth.uid() or coalesce(public.mon_role() = 'chine', false))
  with check (public.est_admin() or par = auth.uid() or coalesce(public.mon_role() = 'chine', false));
