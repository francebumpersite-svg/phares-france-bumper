-- Commande phare : seuls les phares sans prix sont en tête, encadrés en rouge (plus de cadre orange)
insert into public.nouveautes (titre, texte, onglet) values (
  '🟥 Cadre rouge = phare sans prix',
  E'Dans « Commande phare », seuls les phares sans prix sont en haut de la liste, encadrés en rouge.\n\n1. Appuie sur « 💴 Ajouter un prix » sous un phare encadré en rouge.\n2. Enregistre : le cadre rouge part et le phare reprend sa place dans la liste.',
  'commande'
);
