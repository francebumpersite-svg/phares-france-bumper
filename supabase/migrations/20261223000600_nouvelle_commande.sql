-- Bouton du patron « 🆕 Nouvelle commande : tout remettre à 0 » (Commande phare) :
-- les quantités sont remises à 0 par l'appli ; cette fonction prévient Moussa (notification + fenêtre « Nouveau »).
create or replace function public.signaler_nouvelle_commande(p_nb integer, p_derniere text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.est_patron() then
    raise exception 'Accès refusé';
  end if;
  insert into public.nouveautes (titre, texte, onglet) values (
    '🆕 Nouvelle commande de phares',
    E'Le patron commence une nouvelle commande : dans « Commande phare », toutes les quantités ont été remises à 0'
      || case when p_nb > 0 then ' (' || p_nb || ' phares)' else '' end || E'.\n\n'
      || E'1. La commande d’avant n’est pas perdue : elle est dans « 🗂️ Listes envoyées »'
      || case when coalesce(p_derniere, '') <> '' then ' (' || p_derniere || ')' else '' end
      || E' et dans l’onglet « Commande 2 » pour le contrôle.\n'
      || E'2. Dans « Commande phare », seuls les phares de la nouvelle commande auront une quantité.\n'
      || E'3. Quand elle sera prête, elle partira sous un nouveau numéro FB.',
    'commande'
  );
end $$;
revoke all on function public.signaler_nouvelle_commande(integer, text) from public;
grant execute on function public.signaler_nouvelle_commande(integer, text) to authenticated;
