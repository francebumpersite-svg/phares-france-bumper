-- Le collègue en Chine peut aussi supprimer un fournisseur
drop policy if exists "fournisseurs suppr" on public.fournisseurs;
create policy "fournisseurs suppr" on public.fournisseurs for delete
  using (public.acces_fournisseurs() and (public.est_admin() or coalesce(public.mon_role() = 'chine', false)));
