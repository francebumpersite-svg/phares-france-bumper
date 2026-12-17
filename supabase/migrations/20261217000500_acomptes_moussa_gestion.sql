-- Onglet Acomptes : Moussa (rôle chine) le gère comme le patron (commandes, versements, nom du fournisseur)
drop policy if exists commandes_fournisseur_patron on public.commandes_fournisseur;
create policy commandes_fournisseur_patron on public.commandes_fournisseur for all to authenticated
  using (public.est_patron() or coalesce(public.mon_role() = 'chine', false))
  with check (public.est_patron() or coalesce(public.mon_role() = 'chine', false));
drop policy if exists versements_fournisseur_patron on public.versements_fournisseur;
create policy versements_fournisseur_patron on public.versements_fournisseur for all to authenticated
  using (public.est_patron() or coalesce(public.mon_role() = 'chine', false))
  with check (public.est_patron() or coalesce(public.mon_role() = 'chine', false));
