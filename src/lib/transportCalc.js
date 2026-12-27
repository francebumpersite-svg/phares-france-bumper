// Calcul des coûts de transport (onglet Transport) : poids volumétrique, poids facturable, tranche de tarif,
// fret, frais, coût par caisse et coût moyen par phare. Fonctions pures, sans accès à la base.
// Règle d'or : un tarif manquant n'est jamais inventé (le coût reste « à compléter »).

export const MODES_TRANSPORT = { aerien: 'Aérien', maritime: 'Maritime', ferroviaire: 'Ferroviaire', routier: 'Routier', express: 'Express' };
export const FACTURATIONS = {
  max: 'Le plus grand des deux (poids réel ou volumétrique)',
  reel: 'Poids réel',
  volumetrique: 'Poids volumétrique',
  cbm: 'Volume (CBM, m³)',
  forfait: 'Forfait'
};
export const ARRONDIS = { kg_sup: 'Au kg supérieur', demi_kg: 'Au 0,5 kg supérieur', aucun: 'Pas d’arrondi' };
export const CALCULS_POIDS = { caisse: 'Par caisse (chaque caisse arrondie)', global: 'Pour toute l’expédition' };
export const TRANCHES_SUR = {
  expedition: 'Poids total de l’expédition',
  caisse: 'Chaque caisse séparément',
  cumul: 'Volume cumulé (accord de volume)'
};
export const CATEGORIES_MARCHANDISES = {
  feux_arriere: 'Feux arrière',
  injecteurs: 'Injecteurs',
  intercoolers: 'Intercoolers',
  radiateurs: 'Radiateurs',
  plaquettes: 'Plaquettes de frein',
  calculateurs: 'Calculateurs',
  turbos: 'Turbos',
  capteurs: 'Capteurs',
  modules_led: 'Modules LED',
  autre: 'Autre pièce'
};
export const PAR_FRAIS = { expedition: 'par expédition', caisse: 'par caisse', kg: 'par kg facturé' };

export const nombre = (v) => {
  if (v === '' || v == null) return null;
  const x = Number(String(v).replace(',', '.').replace(/\s/g, ''));
  return Number.isFinite(x) ? x : null;
};
const n0 = (v) => nombre(v) || 0;
const EPS = 1e-9;

export function arrondir(x, regle, cbm = false) {
  if (x == null) return null;
  if (cbm) return regle === 'aucun' ? Math.round(x * 1000) / 1000 : Math.ceil(x * 100 - EPS) / 100;
  if (regle === 'kg_sup') return Math.ceil(x - EPS);
  if (regle === 'demi_kg') return Math.ceil(x * 2 - EPS) / 2;
  return Math.round(x * 1000) / 1000;
}

// Poids des marchandises complémentaires d'une caisse : null si au moins un poids manque
export function poidsMarchandises(c) {
  let total = 0;
  let inconnu = false;
  for (const m of c.marchandises || []) {
    const q = n0(m.qte) || 0;
    const p = nombre(m.poids);
    if (p == null) {
      if (q > 0) inconnu = true;
      continue;
    }
    total += m.poids_type === 'total' ? p : p * q;
  }
  return { total, inconnu };
}

export function trouverTranche(grille, q) {
  const lignes = (grille || []).filter((t) => nombre(t.min) != null || nombre(t.max) != null);
  return lignes.find((t) => q + EPS >= (nombre(t.min) || 0) && (nombre(t.max) == null || q < nombre(t.max) - EPS)) || null;
}

export const texteTranche = (t, unite = 'kg') => {
  if (!t) return '—';
  const a = nombre(t.min);
  const b = nombre(t.max);
  if (!a && b != null) return `moins de ${b} ${unite}`;
  if (b == null) return `${a || 0} ${unite} et plus`;
  return `de ${a} à moins de ${b} ${unite}`;
};

// cfg : réglages du transporteur. caisses : [{ id, numero, nb, l, la, h, poids, poids_inclus, phares, marchandises }]
// opts : { taux (¥ pour 1 €), cumul (kg déjà expédiés, accord de volume), fraisSupp: [{libelle, montant}],
//          affectation: { mode: 'aucune'|'montant'|'pourcent', valeur }, sansMarchandises, date }
export function calculerExpedition(caissesBrutes, cfg = {}, opts = {}) {
  const facturation = cfg.facturation || 'max';
  const cbm = facturation === 'cbm';
  const unite = cbm ? 'm³' : 'kg';
  const coef = nombre(cfg.coef_vol) || 6000;
  const arr = cfg.arrondi || 'kg_sup';
  const parCaisse = (cfg.calcul_poids || 'caisse') === 'caisse';
  const trancheSur = cfg.tranche_sur || 'expedition';
  const alertes = [];
  let incertain = false;

  const caisses = (caissesBrutes || [])
    .map((c) => {
      const nb = Math.max(0, Math.round(nombre(c.nb) ?? 1));
      const L = n0(c.l);
      const la = n0(c.la);
      const h = n0(c.h);
      const vol = (L * la * h) / 1e6;
      const pvol = (L * la * h) / coef;
      const pm = poidsMarchandises(c);
      let preel = n0(c.poids);
      const inclus = c.poids_inclus !== false;
      if (opts.sansMarchandises) {
        if (inclus) {
          if (pm.inconnu) incertain = true;
          preel = Math.max(0, preel - pm.total);
        }
      } else if (!inclus) preel += pm.total;
      const base = facturation === 'reel' ? preel : facturation === 'volumetrique' ? pvol : facturation === 'cbm' ? vol : Math.max(preel, pvol);
      const march = opts.sansMarchandises ? [] : (c.marchandises || []).filter((m) => n0(m.qte) > 0);
      return {
        id: c.id,
        numero: c.numero,
        nb,
        vol,
        pvol,
        preel,
        base,
        dims: L > 0 && la > 0 && h > 0,
        phares: n0(c.phares),
        marchandises: march,
        nbMarch: march.reduce((s, m) => s + n0(m.qte), 0),
        poidsMarchInconnu: pm.inconnu
      };
    })
    .filter((c) => c.nb > 0);

  const sansDims = caisses.filter((c) => !c.dims && facturation !== 'reel' && facturation !== 'forfait');
  if (sansDims.length) alertes.push(`${sansDims.length} caisse(s) sans dimensions complètes : poids volumétrique compté à 0.`);
  const sansPoids = caisses.filter((c) => !c.preel && facturation !== 'volumetrique' && facturation !== 'cbm' && facturation !== 'forfait');
  if (sansPoids.length) alertes.push(`${sansPoids.length} caisse(s) sans poids réel.`);

  // Poids (ou volume) facturable
  let facturableTotal;
  if (parCaisse) {
    for (const c of caisses) c.facturable = arrondir(c.base, arr, cbm);
    facturableTotal = caisses.reduce((s, c) => s + c.nb * c.facturable, 0);
  } else {
    const brut = caisses.reduce((s, c) => s + c.nb * c.base, 0);
    facturableTotal = arrondir(brut, arr, cbm);
    for (const c of caisses) c.facturable = c.base; // part de chaque caisse (pour répartir le coût)
  }
  facturableTotal = Math.round(facturableTotal * 1000) / 1000;

  // Réserve de poids : kg réels qu'on peut encore ajouter sans changer le poids facturable
  const poidsCompte = facturation === 'reel' || facturation === 'max';
  for (const c of caisses) c.reserve = poidsCompte && parCaisse ? Math.max(0, c.facturable - c.preel) : null;
  const preelTotal = caisses.reduce((s, c) => s + c.nb * c.preel, 0);
  const reserveTotale = !poidsCompte ? null : parCaisse ? caisses.reduce((s, c) => s + c.nb * c.reserve, 0) : Math.max(0, facturableTotal - preelTotal);

  // Tarif
  let fret = null;
  let tranche = null;
  let prix = null;
  let quantiteTarif = null;
  let manque = false;
  let simulation = false;
  const simu = nombre(opts.tarifSimulation);
  const grille = cfg.grille || [];
  if (facturation === 'forfait') {
    fret = nombre(cfg.forfait);
    if (fret == null) {
      manque = true;
      alertes.push('Forfait du transporteur à renseigner.');
    }
  } else if (!caisses.length) {
    fret = 0;
  } else if (trancheSur === 'caisse') {
    fret = 0;
    for (const c of caisses) {
      const t = trouverTranche(grille, c.facturable);
      c.tranche = t;
      c.prix = t ? nombre(t.prix) : null;
      if (c.prix == null && simu != null) {
        c.prix = simu;
        simulation = true;
        alertes.push(t ? `Tarif à renseigner pour la tranche « ${texteTranche(t, unite)} » : tarif de simulation utilisé.` : `Caisse ${c.numero || ''} : aucune tranche de tarif pour ${fmtN(c.facturable)} ${unite} : tarif de simulation utilisé.`);
        fret += c.nb * c.facturable * c.prix;
      } else if (!t) {
        manque = true;
        alertes.push(`Caisse ${c.numero || ''} : aucune tranche de tarif pour ${fmtN(c.facturable)} ${unite}.`);
      } else if (c.prix == null) {
        manque = true;
        alertes.push(`Tarif à renseigner pour la tranche « ${texteTranche(t, unite)} ».`);
      } else fret += c.nb * c.facturable * c.prix;
    }
    // Poids calculé pour toute l'expédition : on garde l'arrondi global
    const sommeBase = caisses.reduce((s, c) => s + c.nb * c.facturable, 0);
    if (!manque && !parCaisse && sommeBase > 0) fret *= facturableTotal / sommeBase;
    const prixUniques = [...new Set(caisses.map((c) => c.prix))];
    if (prixUniques.length === 1) prix = prixUniques[0];
    tranche = caisses.length === 1 ? caisses[0].tranche : null;
    quantiteTarif = facturableTotal;
  } else {
    quantiteTarif = facturableTotal + (trancheSur === 'cumul' ? n0(opts.cumul) : 0);
    tranche = trouverTranche(grille, quantiteTarif);
    prix = tranche ? nombre(tranche.prix) : null;
    if (prix == null && simu != null) {
      // Tarif de simulation : seulement quand la grille ne donne pas de prix, jamais présenté comme confirmé
      prix = simu;
      simulation = true;
      alertes.push(
        !grille.length
          ? 'Aucune grille de tarifs : tarif de simulation utilisé.'
          : tranche
            ? `Tarif à renseigner pour la tranche « ${texteTranche(tranche, unite)} » : tarif de simulation utilisé.`
            : `Aucune tranche de tarif pour ${fmtN(quantiteTarif)} ${unite} : tarif de simulation utilisé.`
      );
      fret = facturableTotal * prix;
    } else if (!grille.length) {
      manque = true;
      alertes.push('Aucune grille de tarifs dans la fiche du transporteur.');
    } else if (!tranche) {
      manque = true;
      alertes.push(`Aucune tranche de tarif pour ${fmtN(quantiteTarif)} ${unite}.`);
    } else if (prix == null) {
      manque = true;
      alertes.push(`Tarif à renseigner pour la tranche « ${texteTranche(tranche, unite)} ».`);
    } else fret = facturableTotal * prix;
  }
  if (tranche?.a_confirmer) alertes.push(`Tarif « ${texteTranche(tranche, unite)} » sous réserve de confirmation par le transporteur.`);
  if (manque) fret = null;

  let minimumApplique = false;
  const minimum = nombre(cfg.minimum);
  if (fret != null && minimum != null && caisses.length && fret < minimum) {
    fret = minimum;
    minimumApplique = true;
  }

  // Frais fixes et annexes
  const nbCaisses = caisses.reduce((s, c) => s + c.nb, 0);
  const lignesFrais = [];
  if (nombre(cfg.frais_fixes)) lignesFrais.push({ libelle: 'Frais fixes', montant: nombre(cfg.frais_fixes) });
  for (const f of cfg.frais_annexes || []) {
    const m = nombre(f.montant);
    if (m == null) continue;
    const mult = f.par === 'caisse' ? nbCaisses : f.par === 'kg' ? facturableTotal : 1;
    lignesFrais.push({ libelle: `${f.libelle || 'Frais'}${f.par && f.par !== 'expedition' ? ` (${PAR_FRAIS[f.par]})` : ''}`, montant: m * mult });
  }
  for (const f of opts.fraisSupp || []) {
    const m = nombre(f.montant);
    if (m != null) lignesFrais.push({ libelle: f.libelle || 'Frais de cette expédition', montant: m });
  }
  const frais = caisses.length ? lignesFrais.reduce((s, f) => s + f.montant, 0) : 0;
  const total = fret == null ? null : fret + frais;

  // Dates de validité
  if (cfg.validite && (opts.date || new Date().toISOString().slice(0, 10)) > cfg.validite) alertes.push(`Tarifs expirés depuis le ${dateCourte(cfg.validite)} : à confirmer avec le transporteur.`);

  // Monnaies
  const taux = nombre(opts.taux);
  const devise = cfg.devise || 'CNY';
  const versRmb = (v) => (v == null ? null : devise === 'EUR' ? (taux ? v * taux : null) : v);
  const versEur = (v) => (v == null ? null : devise === 'EUR' ? v : taux ? v / taux : null);
  if (!taux && total != null) alertes.push('Taux de change ¥ / € manquant : le coût n’est affiché que dans la monnaie du transporteur.');

  // Répartition du coût par caisse (selon la part de poids facturable, ou tarif propre à la caisse)
  const sommeParts = caisses.reduce((s, c) => s + c.nb * c.facturable, 0);
  for (const c of caisses) {
    const part = sommeParts > 0 ? c.facturable / sommeParts : nbCaisses ? 1 / nbCaisses : 0;
    if (total == null) c.cout = null;
    else if (trancheSur === 'caisse' && !minimumApplique && parCaisse) c.cout = c.facturable * (c.prix || 0) + frais * part;
    else c.cout = total * part;
    c.coutRmb = versRmb(c.cout);
    c.coutEur = versEur(c.cout);
  }

  // Coût par phare (100 % aux phares par défaut, sauf part donnée aux marchandises complémentaires)
  const phares = caisses.reduce((s, c) => s + c.nb * c.phares, 0);
  const nbMarch = caisses.reduce((s, c) => s + c.nb * c.nbMarch, 0);
  const marchParCat = {};
  for (const c of caisses)
    for (const m of c.marchandises) {
      const k = m.cat === 'autre' && m.des ? m.des : CATEGORIES_MARCHANDISES[m.cat] || m.des || 'Autre';
      marchParCat[k] = (marchParCat[k] || 0) + c.nb * n0(m.qte);
    }
  let partMarch = 0;
  const aff = opts.affectation || {};
  if (total != null && nbMarch > 0) {
    if (aff.mode === 'montant') partMarch = n0(aff.valeur);
    else if (aff.mode === 'pourcent') partMarch = (total * n0(aff.valeur)) / 100;
    partMarch = Math.min(Math.max(0, partMarch), total);
  }
  if (!phares) partMarch = total || 0;
  const partPhares = total == null ? null : total - partMarch;
  const parPhare = total != null && phares > 0 ? partPhares / phares : null;

  return {
    caisses,
    unite,
    facturation,
    devise,
    taux,
    nbCaisses,
    phares,
    nbMarch,
    marchParCat,
    vol: caisses.reduce((s, c) => s + c.nb * c.vol, 0),
    preel: preelTotal,
    pvol: caisses.reduce((s, c) => s + c.nb * c.pvol, 0),
    facturable: facturableTotal,
    reserve: reserveTotale,
    quantiteTarif,
    tranche,
    prix,
    fret,
    minimumApplique,
    lignesFrais,
    frais,
    total,
    totalRmb: versRmb(total),
    totalEur: versEur(total),
    partMarch,
    partPhares,
    parPhare,
    parPhareRmb: versRmb(parPhare),
    parPhareEur: versEur(parPhare),
    parMarchandise: !phares && nbMarch > 0 && total != null ? total / nbMarch : null,
    manque,
    simulation,
    tarifSimulation: simu,
    incertain,
    alertes
  };
}

// Avant / après ajout des marchandises complémentaires : surcoût de fret dû à ces marchandises
export function comparerMarchandises(caisses, cfg, opts) {
  const avec = calculerExpedition(caisses, cfg, opts);
  if (!avec.nbMarch) return null;
  const sans = calculerExpedition(caisses, cfg, { ...opts, sansMarchandises: true, affectation: null });
  const surcout = avec.total != null && sans.total != null ? avec.total - sans.total : null;
  return {
    sans,
    avec,
    surcout,
    inchange: surcout != null && Math.abs(surcout) < 0.005 && Math.abs(avec.facturable - sans.facturable) < 0.0005,
    incertain: sans.incertain
  };
}

function fmtN(v) {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 }).format(v || 0);
}
function dateCourte(d) {
  return new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR');
}

// Réglages du transporteur gardés avec l'expédition (une modification de tarif ne change pas les anciennes)
export const CHAMPS_CONFIG = ['nom', 'mode', 'delai', 'devise', 'facturation', 'coef_vol', 'arrondi', 'calcul_poids', 'tranche_sur', 'grille', 'minimum', 'frais_fixes', 'frais_annexes', 'forfait', 'validite'];
export const configDe = (tr) => Object.fromEntries(CHAMPS_CONFIG.map((k) => [k, tr?.[k] ?? null]));
