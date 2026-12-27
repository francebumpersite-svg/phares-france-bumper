-- Onglet Transport : fiches de configuration des transporteurs (tarifs dégressifs, coefficient volumétrique,
-- arrondi, frais…), expéditions calculées (caisses, marchandises complémentaires, coût par phare),
-- coût estimé / coût réellement facturé et factures jointes.
alter table public.transporteurs
  add column if not exists coordonnees text,
  add column if not exists destinations text,
  add column if not exists mode text,
  add column if not exists delai text,
  add column if not exists devise text not null default 'CNY',
  add column if not exists facturation text not null default 'max',
  add column if not exists coef_vol numeric default 6000,
  add column if not exists arrondi text not null default 'kg_sup',
  add column if not exists calcul_poids text not null default 'caisse',
  add column if not exists tranche_sur text not null default 'expedition',
  add column if not exists grille jsonb not null default '[]'::jsonb,
  add column if not exists minimum numeric,
  add column if not exists frais_fixes numeric,
  add column if not exists frais_annexes jsonb not null default '[]'::jsonb,
  add column if not exists forfait numeric,
  add column if not exists validite date,
  add column if not exists modifie_le timestamptz;

alter table public.transports
  add column if not exists numero text,
  add column if not exists mode text,
  add column if not exists taux numeric,
  add column if not exists config jsonb,
  add column if not exists cumul numeric,
  add column if not exists frais_supp jsonb not null default '[]'::jsonb,
  add column if not exists affectation jsonb,
  add column if not exists calcul jsonb,
  add column if not exists cout_estime_rmb numeric,
  add column if not exists cout_estime_eur numeric,
  add column if not exists cout_reel_rmb numeric,
  add column if not exists cout_reel_eur numeric,
  add column if not exists factures jsonb not null default '[]'::jsonb;

insert into public.nouveautes (titre, texte, onglet) values (
  '🚚 Transport : calculateur de coût',
  E'Dans l’onglet « Transport », il y a maintenant 3 parties en haut : « Expéditions », « Transporteurs » et « Calculateur ».\n\n1. « Transporteurs » : ouvre (ou crée) un transporteur et remplis sa grille de tarifs (prix au kg par tranche), son coefficient (6000…), l’arrondi et les frais. Laisse vide un tarif que tu ne connais pas : l’appli ne l’invente jamais.\n2. « Calculateur » : choisis le transporteur, ajoute les caisses (dimensions, poids brut, nombre de phares) et les pièces en plus (feux arrière, turbos…). Le poids facturable, la réserve de poids, le coût total et le coût par phare se calculent tout seuls.\n3. « Comparer les transporteurs » montre le prix de la même expédition chez chaque transporteur.\n4. « Enregistrer l’expédition » la garde dans « Expéditions » avec les tarifs du jour. Plus tard, mets le coût réellement facturé et la facture.',
  'transport'
);
