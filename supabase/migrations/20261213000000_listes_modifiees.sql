-- Listes envoyées modifiables après l'envoi : date de la dernière modification (affichée « modifiée le … »)
alter table public.listes_commande add column if not exists modifie_le timestamptz;
