// Commande pare-chocs : lecture des titres du site, finitions par marque, texte de la liste envoyée.

// Finitions proposées selon la marque (« Standard » toujours en premier)
const FINITIONS_MARQUE = {
  mercedes: ['AMG', 'AMG Line'],
  'mercedes-benz': ['AMG', 'AMG Line'],
  audi: ['S line', 'RS'],
  bmw: ['M Sport', 'Pack M'],
  volkswagen: ['R-Line', 'GTI', 'R'],
  vw: ['R-Line', 'GTI', 'R'],
  peugeot: ['GT Line', 'GT'],
  citroen: ['Shine'],
  ds: ['Performance Line'],
  renault: ['RS Line', 'RS', 'Esprit Alpine', 'Initiale'],
  dacia: ['Extreme'],
  ford: ['ST-Line', 'ST'],
  seat: ['FR', 'Cupra'],
  cupra: ['VZ'],
  skoda: ['Sportline', 'RS'],
  opel: ['GS Line', 'OPC'],
  toyota: ['GR Sport'],
  hyundai: ['N Line', 'N'],
  kia: ['GT Line', 'GT'],
  volvo: ['R-Design'],
  'land rover': ['Dynamic', 'SVR'],
  porsche: ['Sport Design', 'GTS'],
  fiat: ['Sport'],
  mini: ['JCW']
};

const sansAccents = (t) => (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const norm = (t) => sansAccents(t).toLowerCase().trim();

export function finitionsDe(marque) {
  return ['Standard', ...(FINITIONS_MARQUE[norm(marque)] || [])];
}

// Toutes les finitions connues, de la plus longue à la plus courte (pour les repérer dans un titre)
const TOUTES_FINITIONS = [...new Set(Object.values(FINITIONS_MARQUE).flat().concat(['GT-Line', 'S-Line', 'R Line', 'RS-Line', 'ST Line', 'N-Line', 'Sport']))].sort(
  (a, b) => b.length - a.length
);

// « PEUGEOT » → « Peugeot », sauf les sigles
export function joliMarque(m) {
  const t = (m || '').trim();
  if (!t) return '';
  if (/^(bmw|mg|ds|vw|byd|kia)$/i.test(t)) return t.toUpperCase();
  if (/^mercedes(-benz)?$/i.test(t)) return 'Mercedes';
  return t
    .toLowerCase()
    .split(/([\s-])/)
    .map((x) => (x.length > 1 ? x[0].toUpperCase() + x.slice(1) : x))
    .join('')
    .replace(/^Citroen$/, 'Citroën');
}

export const OPTIONS = [
  ['radar', 'Radar'],
  ['lave_phares', 'Lave-phares'],
  ['park_assist', 'Park assist']
];
const LIB_OPTION = Object.fromEntries(OPTIONS);

const moisNoms = { janvier: '01', fevrier: '02', mars: '03', avril: '04', mai: '05', juin: '06', juillet: '07', aout: '08', septembre: '09', octobre: '10', novembre: '11', decembre: '12' };

// Lit un titre du site : « Pare-choc avant Audi A4 B9 Phase 2 S line (05/2019 à 12/2023) – Occasion d'origine avec radars et lave-phares »
export function lireTitre(titre, vendeur, type) {
  const t = String(titre || '');
  const tn = norm(t);
  const position = /arri/.test(norm(type)) || /pare.?chocs?\s+arriere/.test(tn) ? 'arriere' : 'avant';

  // Période
  let debut = null;
  let fin = null;
  const per = tn.match(/(\d{2}\/\d{4})\s*(?:a|au|-|–|—)\s*(\d{2}\/\d{4}|\d{4})/);
  if (per) {
    debut = per[1];
    fin = per[2];
  } else {
    const ap = tn.match(/a partir (?:du|de|d')?\s*(\d{2}\/\d{4}|(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\s+(\d{4})|\d{4})/);
    if (ap) debut = ap[2] ? `${moisNoms[ap[2]]}/${ap[3]}` : ap[1];
    else {
      const an = tn.match(/\((\d{4})\s*-\s*(\d{4})\)/);
      if (an) {
        debut = an[1];
        fin = an[2];
      }
    }
  }

  // Options (« sans radars » = pas de radar)
  const options = [];
  if (/radar/.test(tn) && !/sans (emplacements? )?radars?/.test(tn)) options.push('radar');
  if (/lave.?phares?/.test(tn) && !/sans lave/.test(tn)) options.push('lave_phares');
  if (/park ?assist/.test(tn)) options.push('park_assist');
  const livre = /grilles?|calandre/.test(tn) ? 'calandre' : 'nu';

  // Modèle : ce qui suit « Pare-choc avant » jusqu'à la parenthèse / au tiret
  let corps = t
    .replace(/^\s*pare[\s-]?chocs?\s+(avant|arri[eè]re)\s+/i, '')
    .replace(/\s*\([^)]*\d{4}[^)]*\)/g, ' ')
    .split(/\s[–—]|\s-\s|\s+occasion|\s+neuf|\s+à partir|\s+avec\s|\s+sans\s|\s+emplacements?\s/i)[0]
    .trim();
  const marque = joliMarque(vendeur) || corps.split(/\s+/)[0] || '';
  const mq = norm(marque);
  if (norm(corps).startsWith(mq)) corps = corps.slice(marque.length).trim();
  corps = corps.replace(/^(mercedes[-\s]?benz|mercedes|benz)\s+/i, '').trim();

  // Finition repérée dans le titre
  let finition = 'Standard';
  for (const f of TOUTES_FINITIONS) {
    const re = new RegExp(`(^|\\s|/)${f.replace(/[-\s]/g, '[-\\s]?')}(\\s|$|/)`, 'i');
    if (re.test(corps)) {
      finition = /^gt[-\s]?line$/i.test(f) ? 'GT Line' : /^s[-\s]?line$/i.test(f) ? 'S line' : /^r[-\s]?line$/i.test(f) ? 'R-Line' : /^rs[-\s]?line$/i.test(f) ? 'RS Line' : /^st[-\s]?line$/i.test(f) ? 'ST-Line' : /^n[-\s]?line$/i.test(f) ? 'N Line' : f;
      corps = corps.replace(re, ' ').replace(/\s*\/\s*$/, '').replace(/\s{2,}/g, ' ').trim();
      break;
    }
  }
  return { marque, modele: corps, position, debut, fin, finition, options, livre };
}

export const libPosition = (p) => (p === 'arriere' ? 'arrière' : 'avant');

export function textePeriode(l) {
  if (l.debut && l.fin) return `${l.debut} à ${l.fin}`;
  if (l.debut) return `à partir de ${l.debut}`;
  if (l.fin) return `jusqu'à ${l.fin}`;
  return '';
}

export function texteOptions(l) {
  const o = [...(l.options || []).map((x) => LIB_OPTION[x] || x), ...(l.option_autre ? [l.option_autre] : [])];
  return o.length ? o.join(' + ') : 'sans option';
}

export const texteLivre = (l) => (l.livre === 'calandre' ? 'avec calandre et grilles' : 'nu');

const fmt = (v, dec) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(Number(v) || 0);
export const yuan = (v) => `${fmt(v, Number.isInteger(Math.round(Number(v || 0) * 100) / 100) ? 0 : 2)} ¥`;
export const euro = (v) => `${fmt(v, 2)} €`;

export function textePrix(l) {
  const p = [l.prix_rmb != null ? yuan(l.prix_rmb) : null, l.prix_eur != null ? euro(l.prix_eur) : null].filter(Boolean);
  return p.length ? `${p.join(' / ')} pièce` : '';
}

// « Audi A4 B9 Phase 2 — avant — 05/2019 à 12/2023 — S line — radar + lave-phares — avec calandre et grilles — Qté 2 »
export function ligneTexte(l, { prix = false } = {}) {
  return [
    [l.marque, l.modele].filter(Boolean).join(' '),
    libPosition(l.position),
    textePeriode(l),
    l.finition || 'Standard',
    texteOptions(l),
    texteLivre(l),
    `Qté ${l.quantite}`,
    l.ref ? `Réf. ${l.ref}` : '',
    prix ? textePrix(l) : '',
    l.note || ''
  ]
    .filter(Boolean)
    .join(' — ');
}

export function totaux(lignes) {
  let rmb = 0;
  let eur = 0;
  let sansRmb = 0;
  let sansEur = 0;
  let nb = 0;
  for (const l of lignes) {
    nb += Number(l.quantite) || 0;
    if (l.prix_rmb != null) rmb += Number(l.prix_rmb) * l.quantite;
    else sansRmb += 1;
    if (l.prix_eur != null) eur += Number(l.prix_eur) * l.quantite;
    else sansEur += 1;
  }
  return { rmb, eur, sansRmb, sansEur, nb };
}

// Champ « année » du site : « A6 (4B) PHASE 1 06/1997-07/2001 » ou « CLASSE S W222 PHASE 2 DEPUIS 09/2017 »
export function datesAnnee(txt) {
  const t = String(txt || '');
  const plage = t.match(/(\d{2})\/(\d{4})\s*[-–—à]+\s*(\d{2})\/(\d{4})/);
  if (plage) return { debut: `${plage[1]}/${plage[2]}`, fin: `${plage[3]}/${plage[4]}` };
  const depuis = t.match(/(?:depuis|partir d[eu]?)\s*(\d{2})\/(\d{4})/i);
  if (depuis) return { debut: `${depuis[1]}/${depuis[2]}`, fin: null };
  return null;
}

// Rangement de la liste : avant d'abord, puis arrière ; dans chaque groupe par marque, puis modèle,
// puis génération et phase dans l'ordre des années (ex. Audi A3 8P phase 1, 8P phase 2, 8V phase 1, 8V phase 2).
const sansAccent = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const moisAn = (t) => {
  const m = String(t || '').match(/(\d{1,2})\/(\d{4})/);
  return m ? Number(m[2]) * 100 + Number(m[1]) : null;
};
// Nom du modèle sans la génération : « A3 », « Clio », « Classe A », « Série 3 »…
const nomModele = (modele) => {
  const mots = sansAccent(modele).replace(/[()]/g, ' ').split(/\s+/).filter(Boolean);
  if (!mots.length) return '';
  return /^(classe|serie|range|land|grand|rav|c-?max)$/.test(mots[0]) && mots[1] ? `${mots[0]} ${mots[1]}` : mots[0];
};
const comparer = (a, b) =>
  sansAccent(a.marque).localeCompare(sansAccent(b.marque), 'fr') ||
  nomModele(a.modele).localeCompare(nomModele(b.modele), 'fr', { numeric: true }) ||
  (moisAn(a.debut) != null && moisAn(b.debut) != null ? moisAn(a.debut) - moisAn(b.debut) : 0) ||
  sansAccent(a.modele).localeCompare(sansAccent(b.modele), 'fr', { numeric: true });
// Même marque (sans tenir compte des majuscules ni des accents) dans le même groupe avant/arrière
export const cleMarque = (l) => `${l.position === 'arriere' ? 'arriere' : 'avant'}|${sansAccent(l.marque) || '?'}`;
export const nbMarque = (lignes, l) => lignes.filter((x) => cleMarque(x) === cleMarque(l)).reduce((s, x) => s + (Number(x.quantite) || 0), 0);
export const titreMarque = (l) => (String(l.marque || '').trim() || 'Sans marque').toUpperCase();

// Marques de la liste avec leurs quantités (avant, arrière, total), dans l'ordre alphabétique
export function parMarque(lignes) {
  const m = new Map();
  for (const l of lignes) {
    const k = sansAccent(l.marque) || '?';
    const x = m.get(k) || { cle: k, nom: titreMarque(l), avant: 0, arriere: 0, total: 0, modeles: 0 };
    const q = Number(l.quantite) || 0;
    if (l.position === 'arriere') x.arriere += q;
    else x.avant += q;
    x.total += q;
    x.modeles += 1;
    m.set(k, x);
  }
  return [...m.values()].sort((a, b) => a.cle.localeCompare(b.cle, 'fr'));
}
export const memeMarque = (l, cle) => (sansAccent(l.marque) || '?') === cle;

export const trierParPosition = (lignes) => [...lignes.filter((l) => l.position !== 'arriere').sort(comparer), ...lignes.filter((l) => l.position === 'arriere').sort(comparer)];

export function texteListe(lignesBrutes, { prix = false, ref = '', marque = '' } = {}) {
  const lignes = trierParPosition(lignesBrutes);
  const t = totaux(lignes);
  const marques = parMarque(lignes);
  const out = [
    `France Bumper — commande pare-chocs${marque ? ` ${marque}` : ''}${ref ? ` — Réf. ${ref}` : ''} — ${new Date().toLocaleDateString('fr-FR')}`,
    `${t.nb} pare-choc${t.nb > 1 ? 's' : ''} (${lignes.length} modèle${lignes.length > 1 ? 's' : ''})`
  ];
  if (marques.length > 1) out.push(`Par marque : ${marques.map((x) => `${x.nom} ${x.total}`).join(' · ')}`);
  out.push('');
  let groupe = null;
  let marqueVue = null;
  lignes.forEach((l, i) => {
    const g = l.position === 'arriere' ? 'arriere' : 'avant';
    if (g !== groupe) {
      const n = lignes.filter((x) => (x.position === 'arriere' ? 'arriere' : 'avant') === g).reduce((s, x) => s + (Number(x.quantite) || 0), 0);
      if (groupe) out.push('');
      out.push(`=== PARE-CHOCS ${g === 'arriere' ? 'ARRIÈRE' : 'AVANT'} (${n}) ===`);
      groupe = g;
      marqueVue = null;
    }
    if (cleMarque(l) !== marqueVue) {
      if (marqueVue) out.push('');
      out.push(`--- ${titreMarque(l)} (${nbMarque(lignes, l)}) ---`);
      marqueVue = cleMarque(l);
    }
    out.push(`${i + 1}. ${ligneTexte(l, { prix })}`);
  });
  if (prix) out.push('', `Total : ${yuan(t.rmb)} · ${euro(t.eur)}${t.sansRmb || t.sansEur ? ' (hors lignes sans prix)' : ''}`);
  return out.join('\n');
}

// PDF simple, sans photo
export async function pdfListe(lignesBrutes, { prix = false, ref = '', marque = '' } = {}) {
  const lignes = trierParPosition(lignesBrutes);
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const L = 210;
  const H = 297;
  const m = 12;
  const date = new Date().toLocaleDateString('fr-FR');
  const t = totaux(lignes);
  let page = 1;
  const entete = () => {
    doc.setFillColor(17, 17, 17);
    doc.rect(0, 0, L, 18, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(224, 58, 58);
    doc.text('FRANCE', m, 12);
    doc.setTextColor(255, 255, 255);
    doc.text('BUMPER', m + doc.getTextWidth('FRANCE ') + 1, 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Commande pare-chocs${marque ? ` ${marque}` : ''}${ref ? ` — Réf. ${ref}` : ''} — ${date} — page ${page}`, L - m, 12, { align: 'right' });
  };
  entete();
  doc.setTextColor(17, 17, 17);
  doc.setFontSize(11);
  doc.text(`${t.nb} pare-choc${t.nb > 1 ? 's' : ''} à commander (${lignes.length} modèle${lignes.length > 1 ? 's' : ''})`, m, 27);
  let y = 33;
  const marquesPdf = parMarque(lignes);
  if (marquesPdf.length > 1) {
    doc.setFontSize(10);
    doc.setTextColor(60, 60, 60);
    const lm = doc.splitTextToSize(`Par marque : ${marquesPdf.map((x) => `${x.nom} ${x.total}`).join('  ·  ')}`, L - 2 * m);
    doc.text(lm, m, y);
    y += lm.length * 5 + 2;
  }
  if (prix) {
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(201, 42, 42);
    doc.text(`Total : ${yuan(t.rmb)}  ·  ${euro(t.eur)}`, m, y);
    y += 7;
  }
  let groupe = null;
  let marqueVue = null;
  for (const [i, l] of lignes.entries()) {
    const g = l.position === 'arriere' ? 'arriere' : 'avant';
    if (g !== groupe) {
      if (y + 22 > H - m) {
        doc.addPage();
        page += 1;
        entete();
        y = 26;
      }
      const n = lignes.filter((x) => (x.position === 'arriere' ? 'arriere' : 'avant') === g).reduce((s, x) => s + (Number(x.quantite) || 0), 0);
      doc.setFillColor(g === 'arriere' ? 40 : 201, g === 'arriere' ? 40 : 42, g === 'arriere' ? 40 : 42);
      doc.rect(m, y, L - 2 * m, 8, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(255, 255, 255);
      doc.text(`PARE-CHOCS ${g === 'arriere' ? 'ARRIÈRE' : 'AVANT'} (${n})`, m + 3, y + 5.6);
      y += 11;
      groupe = g;
      marqueVue = null;
    }
    if (cleMarque(l) !== marqueVue) {
      if (y + 20 > H - m) {
        doc.addPage();
        page += 1;
        entete();
        y = 26;
      }
      doc.setFillColor(235, 235, 235);
      doc.rect(m, y, L - 2 * m, 7, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(17, 17, 17);
      doc.text(`${titreMarque(l)} (${nbMarque(lignes, l)})`, m + 3, y + 5);
      y += 9;
      marqueVue = cleMarque(l);
    }
    const titre = `${i + 1}. ${[l.marque, l.modele].filter(Boolean).join(' ')} — ${libPosition(l.position)}`;
    const details = [
      textePeriode(l) ? `Période : ${textePeriode(l)}` : '',
      `Finition : ${l.finition || 'Standard'}`,
      `Options : ${texteOptions(l)}`,
      `Livré : ${texteLivre(l)}`,
      l.ref ? `Réf. ${l.ref}` : '',
      l.note || ''
    ]
      .filter(Boolean)
      .join('   ·   ');
    doc.setFontSize(10);
    const lignesDet = doc.splitTextToSize(details, L - 2 * m - 32);
    const h = 8 + lignesDet.length * 5 + (prix && textePrix(l) ? 5 : 0) + 4;
    if (y + h > H - m) {
      doc.addPage();
      page += 1;
      entete();
      y = 26;
    }
    doc.setDrawColor(220, 220, 220);
    doc.roundedRect(m, y, L - 2 * m, h, 2, 2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(17, 17, 17);
    doc.text(doc.splitTextToSize(titre, L - 2 * m - 34)[0], m + 3, y + 6);
    doc.setFontSize(13);
    doc.setTextColor(201, 42, 42);
    doc.text(`Qté ${l.quantite}`, L - m - 3, y + 6.5, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(60, 60, 60);
    doc.text(lignesDet, m + 3, y + 12);
    if (prix && textePrix(l)) {
      doc.setTextColor(17, 17, 17);
      doc.text(`Prix : ${textePrix(l)}`, m + 3, y + 12 + lignesDet.length * 5);
    }
    y += h + 3;
  }
  const nom = `France-Bumper-commande-pare-chocs-${marque ? `${marque.replace(/[^A-Za-z0-9]+/g, '-')}-` : ''}${ref ? `${ref}-` : ''}${date.replace(/\//g, '-')}.pdf`;
  return new File([doc.output('blob')], nom, { type: 'application/pdf' });
}
