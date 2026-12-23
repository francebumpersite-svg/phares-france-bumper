-- Commande phare : phares sans prix en tête de liste, avec un cadre rouge (orange pour « plusieurs prix »)
insert into public.nouveautes (titre, texte, onglet) values (
  '🟥 Phares sans prix en haut de la liste',
  E'Dans « Commande phare », les phares qui n’ont pas de prix sont maintenant tout en haut de la liste, dans un cadre rouge.\n\n1. Ouvre « Commande phare » : les cadres rouges en haut = pas de prix.\n2. Appuie sur « 💴 Ajouter un prix » sous le phare et enregistre : il reprend sa place normale dans la liste.\n3. Juste après, les cadres orange = phares à plusieurs prix (mets un prix à l’unité).\n\nLa liste envoyée au fournisseur et le PDF gardent l’ordre par modèle.',
  'commande'
);
