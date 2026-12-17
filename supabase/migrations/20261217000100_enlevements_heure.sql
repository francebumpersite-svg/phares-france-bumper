-- Heure de l'enlèvement (heure du téléphone au moment de la saisie, modifiable)
alter table public.enlevements add column if not exists heure time;
