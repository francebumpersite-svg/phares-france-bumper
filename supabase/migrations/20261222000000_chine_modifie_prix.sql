-- Demande du patron (23/12/2026) : Moussa (rôle chine) peut ajouter et modifier les prix d'achat
-- des phares de Commande phare (et des bases Chine / Base 2).
-- Il ne touche qu'au prix d'achat (¥, €) et aux prix selon la version : jamais au fournisseur,
-- au lien, au prix de vente ni au prix du marché, et la fonction ne renvoie rien.
create or replace function public.chine_maj_prix(
  p_phare_id uuid,
  p_prix_achat_rmb numeric,
  p_prix_achat numeric,
  p_prix_achat_variantes text
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  r text := public.mon_role();
begin
  if r is null or r not in ('chine', 'admin') then
    raise exception 'Accès refusé';
  end if;
  if not exists (select 1 from public.phares f where f.id = p_phare_id and (f.chine or f.base2 or f.en_commande)) then
    raise exception 'Phare introuvable';
  end if;
  insert into public.phares_prive (phare_id, prix_achat_rmb, prix_achat, prix_achat_variantes, updated_at)
  values (p_phare_id, p_prix_achat_rmb, p_prix_achat, nullif(trim(p_prix_achat_variantes), ''), now())
  on conflict (phare_id) do update
    set prix_achat_rmb = excluded.prix_achat_rmb,
        prix_achat = excluded.prix_achat,
        prix_achat_variantes = excluded.prix_achat_variantes,
        updated_at = now();
end $$;
revoke all on function public.chine_maj_prix(uuid, numeric, numeric, text) from public;
grant execute on function public.chine_maj_prix(uuid, numeric, numeric, text) to authenticated;

insert into public.nouveautes (titre, texte, onglet) values (
  '💴 Tu peux mettre les prix dans Commande phare',
  E'Dans « Commande phare », sous chaque phare, il y a maintenant un bouton « 💴 Prix ».\n\n1. Appuie sur « 💴 Prix » sous le phare.\n2. Tape le prix à l''unité en ¥ : le prix en € se calcule tout seul (tu peux aussi le changer).\n3. S''il y a plusieurs prix selon la version, écris-les dans « Prix selon la version ».\n4. Appuie sur « Enregistrer le prix ».\n\nPour effacer un prix, vide les cases puis « Enregistrer le prix ». Le patron voit tout de suite le nouveau prix.',
  'commande'
);
