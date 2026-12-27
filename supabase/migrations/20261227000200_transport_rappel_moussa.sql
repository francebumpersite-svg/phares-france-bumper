-- Rappel pour Moussa : le calculateur Transport (les notifications précédentes sont parties pendant le blocage Supabase)
insert into public.nouveautes (titre, texte, onglet) values (
  '🚚 Transport : le calculateur est prêt',
  E'Ouvre l’onglet « Transport ». En haut : « Expéditions », « Transporteurs », « Calculateur ».\n\n1. « Transporteurs » : ouvre Langji (ou crée un transporteur) et remplis sa grille de prix par tranche de kg, le coefficient (6000) et l’arrondi.\n2. « Calculateur » : choisis le transporteur, ajoute chaque caisse (longueur, largeur, hauteur, poids brut, nombre de phares) et les pièces en plus (injecteurs, intercoolers…).\n3. Le prix est calculé sur le poids facturable (le plus grand entre poids réel et poids volumétrique). Le coût par phare s’affiche en gros, en vert.\n4. Si la grille n’a pas de prix pour la tranche, mets un « Tarif de simulation » : le coût est marqué « non confirmé ».\n5. « Enregistrer l’expédition » la garde dans « Expéditions ».',
  'transport'
);
