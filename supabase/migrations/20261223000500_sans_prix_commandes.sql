-- Commande phare : en tête et en rouge seulement les phares commandés (quantité 1 ou plus) sans prix
insert into public.nouveautes (titre, texte, onglet) values (
  '🟥 En haut : les phares commandés sans prix',
  E'Dans « Commande phare », en haut de la liste, encadrés en rouge : seulement les phares commandés (quantité 1 ou plus) qui n’ont pas de prix.\n\n1. Appuie sur « 💴 Ajouter un prix » sous le phare encadré en rouge.\n2. Enregistre : le cadre rouge part et le phare reprend sa place.\n\nLes phares à quantité 0 restent à leur place normale.',
  'commande'
);
