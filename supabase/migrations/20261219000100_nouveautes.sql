-- Nouveautés de l'appli : à chaque changement que Moussa (rôle chine) peut utiliser, on ajoute une ligne ici.
-- Une tâche planifiée (toutes les 5 min) envoie la notification une fois ; l'appli affiche l'explication
-- « Nouveau dans l'appli » à l'ouverture tant qu'elle n'a pas été lue.
create table if not exists public.nouveautes (
  id uuid primary key default gen_random_uuid(),
  cree_le timestamptz not null default now(),
  titre text not null,
  texte text not null,
  roles text[] not null default '{chine}',
  onglet text,
  envoyee_le timestamptz
);
alter table public.nouveautes enable row level security;
drop policy if exists nouveautes_lire on public.nouveautes;
create policy nouveautes_lire on public.nouveautes for select to authenticated
  using (public.est_admin() or coalesce(public.mon_role() = any (roles), false));
grant select on public.nouveautes to authenticated;

create or replace function public.lancer_nouveautes() returns void
language plpgsql security definer set search_path = public as $$
declare
  c record;
begin
  if not exists (select 1 from public.nouveautes where envoyee_le is null) then
    return;
  end if;
  select * into c from public.config_interne where id = 1;
  if c.url_sync is null then
    return;
  end if;
  perform net.http_post(
    url := replace(c.url_sync, '/sync-shopify', '/nouveautes'),
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', c.sync_secret),
    timeout_milliseconds := 60000
  );
end $$;
revoke execute on function public.lancer_nouveautes() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('nouveautes');
exception when others then null;
end $$;
select cron.schedule('nouveautes', '*/5 * * * *', 'select public.lancer_nouveautes()');

-- Premières nouveautés pour Moussa
insert into public.nouveautes (titre, texte, onglet) values
(
  '📸 Photos à prendre',
  E'Nouveau dans l''onglet « Dropshipping » : en haut, appuie sur « 📸 Photos à prendre ».\n\n1. Appuie sur une demande : tu vois le véhicule, la réf., ce que je veux comme photos et mes photos d''exemple.\n2. Appuie sur « 📷 Ajouter mes photos » : prends les photos ou choisis-les dans ta galerie (plusieurs d''un coup).\n3. Photos nettes, bonne lumière, fond propre : face, profil, arrière, étiquette avec la référence.\n4. Appuie sur « ✅ Photos prises, prévenir le patron ».',
  'photos'
),
(
  '🏷️ Réf. et 💴 prix dans les listes envoyées',
  E'Dans « Commande phare » › « Listes envoyées », ouvre une liste.\n\n• Logo 🏷️ sous la photo d''un phare : changer la référence ou en ajouter d''autres (un phare peut avoir plusieurs réf.).\n• Logo 💴 : changer le prix du phare, le total de la liste se recalcule tout seul.\n• 🗑️ Une liste supprimée par erreur va dans la « Corbeille » : appuie sur « Remettre » pour la récupérer.\n• Les flèches rouges ↑ ↓ à droite : monter ou descendre vite dans la liste.',
  'commande'
);
