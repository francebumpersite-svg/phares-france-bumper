-- Numéros des fournisseurs d'enlèvement (VSI, Chimirec…) pour leur envoyer le récap par WhatsApp ou SMS
create table if not exists public.enlevement_fournisseurs (
  nom text primary key,
  telephone text,
  maj timestamptz not null default now()
);
alter table public.enlevement_fournisseurs enable row level security;
drop policy if exists enl_fourn_lire on public.enlevement_fournisseurs;
create policy enl_fourn_lire on public.enlevement_fournisseurs for select to authenticated
  using (coalesce(public.mon_role() in ('admin', 'vendeur', 'lecteur'), false));
drop policy if exists enl_fourn_ecrire on public.enlevement_fournisseurs;
create policy enl_fourn_ecrire on public.enlevement_fournisseurs for all to authenticated
  using (coalesce(public.mon_role() in ('admin', 'vendeur'), false))
  with check (coalesce(public.mon_role() in ('admin', 'vendeur'), false));
grant select, insert, update, delete on public.enlevement_fournisseurs to authenticated;
