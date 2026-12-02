-- QR WhatsApp / WeChat lus automatiquement : lien direct gardé avec la photo du QR
alter table public.fournisseurs add column if not exists whatsapp_qr text;
alter table public.fournisseurs add column if not exists whatsapp_lien text;
alter table public.fournisseurs add column if not exists wechat_lien text;
