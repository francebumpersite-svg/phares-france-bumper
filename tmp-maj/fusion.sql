begin;
create temp table paires(m uuid, d uuid) on commit drop;
insert into paires values ('85796a37-5e08-43dd-8118-f9668a31a875','1e64f228-a0d8-4f52-b3c2-cff8306c5532'), ('42f0ac5d-7641-4b4a-90e5-c41dd07d463a','d6a9f0ab-7f5a-4bce-bdad-fa8c2781e94d');
create temp table avant on commit drop as select p.m, (select count(*) from paires) as n, cardinality(d.photos) as photos_d, cardinality(d.carte_visite) as cartes_d, jsonb_array_length(d.catalogue) as cat_d from paires p join public.fournisseurs d on d.id = p.d;
update public.fournisseurs m set
  nom_chinois = coalesce(nullif(m.nom_chinois,''), d.nom_chinois),
  contact_nom = coalesce(nullif(m.contact_nom,''), d.contact_nom),
  telephone = coalesce(nullif(m.telephone,''), d.telephone),
  whatsapp = coalesce(nullif(m.whatsapp,''), d.whatsapp),
  wechat = coalesce(nullif(m.wechat,''), d.wechat),
  email = coalesce(nullif(m.email,''), d.email),
  site_web = coalesce(nullif(m.site_web,''), d.site_web),
  adresse = coalesce(nullif(m.adresse,''), d.adresse),
  adresse_chinois = coalesce(nullif(m.adresse_chinois,''), d.adresse_chinois),
  ville = coalesce(nullif(m.ville,''), d.ville),
  produits = coalesce(nullif(m.produits,''), d.produits),
  catalogue_lien = coalesce(nullif(m.catalogue_lien,''), d.catalogue_lien),
  whatsapp_lien = coalesce(nullif(m.whatsapp_lien,''), d.whatsapp_lien),
  wechat_lien = coalesce(nullif(m.wechat_lien,''), d.wechat_lien),
  wechat_qr = coalesce(nullif(m.wechat_qr,''), d.wechat_qr),
  whatsapp_qr = coalesce(nullif(m.whatsapp_qr,''), d.whatsapp_qr),
  catalogue_qr = coalesce(nullif(m.catalogue_qr,''), d.catalogue_qr),
  salon = coalesce(nullif(m.salon,''), d.salon),
  lat = case when m.lat is null then d.lat else m.lat end,
  lng = case when m.lat is null then d.lng else m.lng end,
  note = coalesce(m.note, d.note),
  photos = m.photos || array(select x from unnest(d.photos) x where not x = any(m.photos)),
  carte_visite = m.carte_visite || array(select x from unnest(d.carte_visite) x where not x = any(m.carte_visite)),
  catalogue = m.catalogue || coalesce((select jsonb_agg(e) from jsonb_array_elements(d.catalogue) e where not m.catalogue @> jsonb_build_array(e)), '[]'::jsonb),
  updated_at = now()
from paires p join public.fournisseurs d on d.id = p.d
where m.id = p.m;
delete from public.fournisseurs where id in (select d from paires);
create temp table bilan on commit drop as select a.photos_d, a.cartes_d, a.cat_d, cardinality(f.photos) as photos_m, cardinality(f.carte_visite) as cartes_m, jsonb_array_length(f.catalogue) as cat_m, (f.contact_nom is not null) as contact, (select count(*) from public.fournisseurs) as total from avant a join public.fournisseurs f on f.id = a.m;
select * from bilan;
commit;