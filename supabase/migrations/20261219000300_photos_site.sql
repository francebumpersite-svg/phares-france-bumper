-- Photos à prendre : photos retouchées (ex. ChatGPT) prêtes pour le site
alter table public.demandes_photos add column if not exists photos_site text[] not null default '{}';

insert into public.nouveautes (titre, texte, onglet) values (
  '✨ Photos pour le site (retouchées)',
  E'Dans « Dropshipping » › « 📸 Photos à prendre », chaque phare a maintenant une partie « ✨ Photos pour le site ».\n\nQuand tu as retouché tes photos (par exemple avec ChatGPT) :\n1. Dans ChatGPT, appuie longtemps sur l''image puis « Enregistrer » pour la mettre dans tes Photos.\n2. Dans l''appli, ouvre le phare, puis appuie sur « ✨ Ajouter les photos pour le site » et choisis-les dans tes Photos (plusieurs d''un coup).\n3. Sur Android, tu peux aussi les « Partager » directement vers l''appli Phares, puis appuyer sur le bon phare.\n\nTes photos normales restent dans « Ajouter mes photos ». Le patron est prévenu.',
  'photos'
);
