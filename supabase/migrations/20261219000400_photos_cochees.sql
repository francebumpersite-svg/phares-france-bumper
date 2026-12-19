-- Photos à prendre : le patron coche les phares que Moussa doit photographier ; Moussa ne voit que ceux-là
alter table public.demandes_photos add column if not exists coche_le timestamptz;
alter table public.demandes_photos add column if not exists notifie_le timestamptz;

insert into public.nouveautes (titre, texte, onglet) values (
  '☑️ Photos à prendre : seulement les phares choisis',
  E'Dans « Dropshipping » › « 📸 Photos à prendre », tu ne vois plus que les phares que le patron a cochés pour toi.\n\n1. Quand il en coche, tu reçois une notification « 📸 Photos à prendre ».\n2. Ouvre le phare : regarde les photos d''exemple et la référence.\n3. Prends les photos, puis « 📷 Ajouter mes photos » et « ✅ Photos prises, prévenir le patron ».\n4. Tes photos retouchées vont dans « ✨ Photos pour le site ».',
  'photos'
);
