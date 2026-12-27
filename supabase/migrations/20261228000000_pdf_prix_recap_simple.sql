-- Nouveauté pour Moussa : récapitulatif financier du PDF avec prix plus simple, acomptes relus à chaque PDF
insert into public.nouveautes (titre, texte, onglet) values (
  '📄 PDF avec prix : récapitulatif corrigé',
  E'Dans « Commande phare », le PDF avec prix a été corrigé.\n\n1. À la fin, le tableau « Quantité par marque et par modèle » est sur 2 colonnes de même hauteur.\n2. En dessous, un petit tableau « Récapitulatif financier » : total de la commande, chaque acompte (date, mode de paiement, ¥ et €), total des acomptes et reste à payer.\n3. Les acomptes sont relus dans l’onglet « Acomptes » à chaque création du PDF : choisis la bonne commande dans « Acomptes à mettre dans le PDF avec prix ».\n4. Si la connexion ne marche pas, le PDF écrit « non récupérés » au lieu de mettre 0.',
  'commande'
);
