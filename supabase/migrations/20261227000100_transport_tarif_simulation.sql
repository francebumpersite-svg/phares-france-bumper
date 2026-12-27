-- Calculateur Transport : tarif de simulation (utilisé seulement quand la grille n'a pas de prix, jamais « confirmé »)
alter table public.transports add column if not exists tarif_simulation numeric;

insert into public.nouveautes (titre, texte, onglet) values (
  '🚚 Calculateur : tarif de simulation',
  E'Dans « Transport » › « Calculateur », le prix est toujours calculé sur le poids facturable (le plus grand entre poids réel et poids volumétrique), jamais sur le poids réel seul.\n\n1. Si la grille du transporteur n’a pas de prix pour la tranche, une alerte s’affiche.\n2. Tu peux alors taper un « Tarif de simulation » (ex. 16 ¥/kg) : le coût s’affiche avec la mention « tarif de simulation · non confirmé ».\n3. Le coût moyen par phare est en gros, en vert.\n4. Pour un ancien transport, « Modifier l’expédition » l’ouvre maintenant dans le calculateur.',
  'transport'
);
