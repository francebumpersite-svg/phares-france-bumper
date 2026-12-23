-- Sélecteur « Modèle » : un même modèle écrit avec ou sans majuscule / espace en trop ne fait plus qu'un choix
insert into public.nouveautes (titre, texte, onglet) values (
  '🔎 Sélecteur « Modèle » corrigé',
  E'Dans « Commande phare » (et les autres listes de phares), le choix « Modèle » regroupe maintenant les phares même si le modèle est écrit un peu différemment (ex. « w177 » et « W177 »).\n\n1. Choisis la marque.\n2. Choisis le modèle : tous les phares de ce modèle s''affichent.\n\nQuand tu modifies un phare, les espaces en trop au début ou à la fin sont enlevés tout seuls.',
  'commande'
);
