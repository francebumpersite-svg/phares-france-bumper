-- Total de Commande phare : le € (ou le ¥) manquant est calculé avec le taux
insert into public.nouveautes (titre, texte, onglet) values (
  '💱 Total : € calculé tout seul',
  E'Dans « Commande phare », si un phare a son prix seulement en ¥, le total en € le compte quand même : le € est calculé avec le taux (et pareil pour le ¥ si seul le € est rempli).\n\n1. Regarde le total en ¥ et en € : tous les phares avec un prix sont comptés.\n2. Sous le total, une ligne dit combien de phares ont été calculés avec le taux.',
  'commande'
);
