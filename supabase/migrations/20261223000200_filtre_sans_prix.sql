-- Commande phare : filtre « Prix d'achat » pour retrouver les phares sans prix (patron et Moussa)
insert into public.nouveautes (titre, texte, onglet) values (
  '🚫 Retrouver les phares sans prix',
  E'Dans « Commande phare », il y a un nouveau cadre « Prix d’achat ».\n\n1. Appuie sur « 🚫 Sans prix » : seuls les phares qui n’ont pas de prix s’affichent (le nombre est écrit sur le bouton).\n2. Sous chaque phare, appuie sur « 💴 Ajouter un prix », tape le prix et « Enregistrer le prix ».\n3. « ⚠️ Plusieurs prix » montre les phares qui ont seulement des prix selon la version : mets un prix à l’unité pour qu’ils comptent dans le total.\n4. Reviens sur « Tous » pour revoir toute la liste.\n\nSur la liste, les phares sans prix ont aussi une pastille rouge « 🚫 Pas de prix ».',
  'commande'
);
