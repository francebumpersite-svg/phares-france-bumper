-- Photos à prendre : mêmes informations que les fiches de Commande phare (tri et filtre par modèle)
alter table public.demandes_photos add column if not exists marque text;
alter table public.demandes_photos add column if not exists modele text;
alter table public.demandes_photos add column if not exists annees text;
alter table public.demandes_photos add column if not exists cote text;
alter table public.demandes_photos add column if not exists type_eclairage text;

insert into public.nouveautes (titre, texte, onglet) values (
  '📸 Photos à prendre : rangées par modèle',
  E'Dans « Dropshipping » › « 📸 Photos à prendre », les phares sont maintenant rangés comme dans « Commande phare » : par marque, modèle, années, puis gauche et droit.\n\n1. En haut, choisis la « Marque », le « Modèle », l''« Année » ou le « Côté » pour retrouver vite un phare.\n2. Appuie sur la photo pour la voir en grand, ou sur le nom du phare pour ouvrir la demande.\n3. Dans la demande : « 📷 Ajouter mes photos », puis « ✅ Photos prises, prévenir le patron ».',
  'photos'
);
