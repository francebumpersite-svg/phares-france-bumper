-- Nouveauté pour Moussa : PDF « Commande phares avec prix » avec prix unitaire, prix total, acomptes et reste à payer
insert into public.nouveautes (titre, texte, onglet) values (
  '📄 PDF avec prix : acomptes et reste à payer',
  E'Dans « Commande phare », le PDF avec prix est plus complet.\n\n1. Active « Mettre les prix dans le PDF ».\n2. Choisis la commande dans « Acomptes à mettre dans le PDF avec prix » (ou « Aucun acompte »).\n3. Appuie sur « Toute la liste en PDF » ou « PDF à imprimer ».\n4. Chaque phare montre le « Prix unitaire » et le « Prix total » (prix × quantité), en ¥ et en €.\n5. À la fin : la quantité par marque et par modèle, le montant total de la commande, le tableau « Acomptes versés » et le « RESTE À PAYER » en rouge (ou « COMMANDE SOLDÉE » en vert).\n\nLe PDF sans prix ne change pas : aucun montant dedans.',
  'commande'
);
