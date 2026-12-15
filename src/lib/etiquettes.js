// Étiquettes de phares : mise en page en millimètres, codes carrés (DataMatrix),
// lecture des codes sur une photo, traitement d'image et création du PDF à imprimer.
import bwipjs from 'bwip-js/browser';
import { normaliser, uid } from './outils.js';
import { srcPhoto } from './donnees.jsx';

export const MARQUES_ETIQUETTE = ['Audi', 'BMW', 'Citroën', 'Ford', 'Mercedes', 'Mini', 'Opel', 'Peugeot', 'Porsche', 'Renault', 'Seat', 'Skoda', 'Toyota', 'Volkswagen', 'Volvo'];

export const POLICE = 'Arial, Helvetica, sans-serif';

// Étiquette vide pour une marque
export const nouvelleEtiquette = (infos = {}) => ({
  marque: '',
  modele: '',
  annees: '',
  cote: null,
  type_eclairage: '',
  ref: '',
  largeur_mm: 90,
  hauteur_mm: 25,
  elements: [],
  photo_origine: null,
  note: '',
  ...infos
});

export const LIBELLES_ELEMENT = { texte: 'Texte', datamatrix: 'Code carré', codebarre: 'Code-barres', image: 'Logo / image', emark: 'Homologation (E)', cadre: 'Cadre' };

// Codes-barres (lignes) : format lu dans la photo → générateur
export const FORMATS_BARRES = {
  Code128: { bcid: 'code128', nom: 'Code 128' },
  Code39: { bcid: 'code39', nom: 'Code 39' },
  Code93: { bcid: 'code93', nom: 'Code 93' },
  ITF: { bcid: 'interleaved2of5', nom: 'ITF (2 parmi 5)' },
  EAN13: { bcid: 'ean13', nom: 'EAN-13' },
  EAN8: { bcid: 'ean8', nom: 'EAN-8' },
  UPCA: { bcid: 'upca', nom: 'UPC-A' },
  Codabar: { bcid: 'rationalizedCodabar', nom: 'Codabar' }
};
const cacheBarres = new Map();
// Largeurs des barres et des espaces (barre, espace, barre…) ; null si le contenu ne va pas avec le format
export function barresCodeBarre(contenu, format = 'Code128') {
  const cle = `${format}|${contenu}`;
  if (cacheBarres.has(cle)) return cacheBarres.get(cle);
  let r = null;
  try {
    const b = bwipjs.raw(FORMATS_BARRES[format]?.bcid || 'code128', contenu, {})?.[0];
    if (b?.sbs) {
      const sbs = Array.from(b.sbs);
      r = { sbs, total: sbs.reduce((a, x) => a + x, 0) };
    }
  } catch {
    r = null;
  }
  cacheBarres.set(cle, r);
  return r;
}

// Mesure réelle d'un texte (police Arial), en mm, pour une taille t
let ctxMesure = null;
export function mesureTexte(texte, t, gras = false) {
  try {
    ctxMesure = ctxMesure || document.createElement('canvas').getContext('2d');
    ctxMesure.font = `${gras ? 700 : 400} 100px Arial, Helvetica, sans-serif`;
    return (ctxMesure.measureText(String(texte || '')).width / 100) * t;
  } catch {
    return String(texte || '').length * t * 0.56;
  }
}

export function nouvelElement(type, et) {
  const W = Number(et.largeur_mm) || 90;
  const H = Number(et.hauteur_mm) || 25;
  const id = uid();
  if (type === 'texte') return { id, type, x: 3, y: H / 2 - 1.5, t: 3, texte: 'Texte', graisse: 0, barre: false };
  if (type === 'datamatrix') return { id, type, x: W / 2 - 5, y: H / 2 - 5, l: 10, contenu: '' };
  if (type === 'codebarre') return { id, type, x: 3, y: H / 2 - 4, l: Math.min(50, W - 6), h: 8, contenu: '', format: 'Code128' };
  if (type === 'emark') return { id, type, x: 3, y: H - 8, d: 6, num: '' };
  if (type === 'cadre') return { id, type, x: 0.5, y: 0.5, l: W - 1, h: H - 1, r: 1.5, ep: 0.3 };
  return { id, type: 'image', x: 2, y: 2, l: 8, h: 8, chemin: null };
}

// Arrondi au pas voulu (0,1 mm par défaut)
export const arrondi = (v, pas = 0.1) => Number((Math.round(Number(v) / pas) * pas).toFixed(2));
const n1 = (v) => Math.round(Number(v) * 10) / 10;

// Gras réglable : 0 normal, 1 gras, 2 plus gras, 3 gras doublé, 4 très épais (la taille ne change pas)
export const NIVEAUX_GRAS = ['Normal', 'Gras', 'Plus gras', 'Gras doublé', 'Très épais'];
export const niveauGras = (el) => (el.graisse != null ? Number(el.graisse) : el.gras ? 1 : 0);
export const contourGras = (el) => {
  const n = niveauGras(el);
  return n >= 2 ? (Number(el.t) || 3) * 0.035 * (n - 1) : 0;
};

// Largeur approximative d'un texte (Arial ≈ 0,56 × la taille par caractère)
export const largeurTexte = (el) => Math.max(1, mesureTexte(el.texte, Number(el.t) || 3, niveauGras(el) > 0) + contourGras(el));

// --- Codes carrés (DataMatrix) ---
const cacheDm = new Map();
export function matriceDataMatrix(texte, rectangulaire = false) {
  const cle = `${rectangulaire ? 'r' : 'c'}|${texte}`;
  if (cacheDm.has(cle)) return cacheDm.get(cle);
  let m = null;
  try {
    const r = bwipjs.raw(rectangulaire ? 'datamatrixrectangular' : 'datamatrix', texte, {});
    const b = r?.[0];
    if (b?.pixs) {
      const pixs = Array.from(b.pixs);
      const lignes = [];
      for (let y = 0; y < b.pixy; y++) lignes.push(pixs.slice(y * b.pixx, (y + 1) * b.pixx));
      m = { l: b.pixx, h: b.pixy, lignes };
    }
  } catch {
    m = null;
  }
  cacheDm.set(cle, m);
  return m;
}

// Chemin SVG des modules noirs, dans une grille de l × h unités
export function cheminMatrice(m) {
  let d = '';
  m.lignes.forEach((ligne, y) => {
    let x = 0;
    while (x < ligne.length) {
      if (ligne[x]) {
        let x2 = x;
        while (x2 < ligne.length && ligne[x2]) x2++;
        d += `M${x} ${y}h${x2 - x}v1h${x - x2}z`;
        x = x2;
      } else x++;
    }
  });
  return d;
}

// Code-barres : zone réellement dessinée. Si les barres touchent un texte écrit juste en dessous
// (le numéro du code) ou juste au-dessus, on les raccourcit pour laisser un petit blanc.
export function zoneCodeBarre(cb, elements) {
  const marge = 0.4;
  let haut = cb.y;
  let bas = cb.y + cb.h;
  for (const t of elements || []) {
    if (t.type !== 'texte' || !t.texte) continue;
    const tt = Number(t.t) || 3;
    const l = largeurTexte(t);
    const commun = Math.min(t.x + l, cb.x + cb.l) - Math.max(t.x, cb.x);
    if (commun <= Math.min(l, cb.l) * 0.3) continue;
    // Haut et bas des chiffres / majuscules (ligne de base à 0,8 × taille)
    const dessus = t.y + tt * 0.08;
    const dessous = t.y + tt * 0.8;
    if (dessous + marge <= haut || dessus - marge >= bas) continue;
    if ((dessus + dessous) / 2 >= cb.y + cb.h / 2) bas = Math.min(bas, dessus - marge);
    else haut = Math.max(haut, dessous + marge);
  }
  // Trop serré : on garde le code-barres tel quel plutôt que de l'écraser
  if (bas - haut < Math.max(2, cb.h * 0.4)) return { y: cb.y, h: cb.h };
  return { y: haut, h: bas - haut };
}

// Texte : largeur maximale avant le code carré, code-barres ou logo placé juste à sa droite
// (ex. grand numéro Valeo qui mord sur le code carré). null = rien à corriger.
export function largeurMaxTexte(el, elements) {
  const w = largeurTexte(el);
  const tt = Number(el.t) || 3;
  const dessus = el.y + tt * 0.08;
  const dessous = el.y + tt * 0.8;
  let lim = Infinity;
  for (const o of elements || []) {
    if (o === el || !['datamatrix', 'codebarre', 'image', 'emark'].includes(o.type)) continue;
    const b = o.type === 'codebarre' ? { x: o.x, ...zoneCodeBarre(o, elements), l: o.l } : boiteElement(o);
    if (b.y >= dessous || b.y + b.h <= dessus) continue; // pas sur la même ligne
    if (b.x <= el.x + 0.5) continue; // l'obstacle n'est pas à droite du début du texte
    if (el.x + w <= b.x - 0.4) continue; // le texte s'arrête avant
    lim = Math.min(lim, b.x - 0.4 - el.x);
  }
  // On serre le texte (jusqu'à 60 % de sa largeur) ; au-delà on n'y touche pas
  return lim < w && lim >= w * 0.6 ? lim : null;
}

// Hauteur réelle d'un élément (pour la sélection et les limites)
export function boiteElement(el) {
  if (el.type === 'texte') return { x: el.x, y: el.y, l: largeurTexte(el), h: el.t };
  if (el.type === 'emark') return { x: el.x, y: el.y, l: el.d, h: el.d };
  if (el.type === 'codebarre') return { x: el.x, y: el.y, l: el.l, h: el.h };
  if (el.type === 'datamatrix') {
    const m = el.contenu ? matriceDataMatrix(el.contenu, el.rect) : null;
    return { x: el.x, y: el.y, l: el.l, h: m ? (el.l * m.h) / m.l : el.l };
  }
  return { x: el.x, y: el.y, l: el.l, h: el.h };
}

// --- Recherche dans le sélecteur ---
export function texteRecherche(e) {
  const ref = String(e.ref || '');
  return normaliser([e.marque, e.modele, e.annees, e.cote, e.type_eclairage, ref, ref.replace(/[\s.\-/]/g, ''), e.note].filter(Boolean).join(' '));
}
export function correspond(e, q) {
  const mots = normaliser(q).split(/\s+/).filter(Boolean);
  if (!mots.length) return true;
  const t = texteRecherche(e);
  const tCompact = t.replace(/[\s.\-/]/g, '');
  return mots.every((m) => t.includes(m) || tCompact.includes(m.replace(/[\s.\-/]/g, '')));
}

// --- Images ---
export function chargerImage(src) {
  return new Promise((ok, ko) => {
    const i = new Image();
    if (!/^(data|blob):/.test(src)) i.crossOrigin = 'anonymous';
    i.onload = () => ok(i);
    i.onerror = () => ko(new Error('Image introuvable'));
    i.src = src;
  });
}

// Tourne l'image (en degrés) puis découpe le rectangle {x, y, l, h} (en fractions de l'image tournée)
export function rogner(img, angle, rect, max = 2200) {
  const a = (angle * Math.PI) / 180;
  const w0 = img.naturalWidth || img.width;
  const h0 = img.naturalHeight || img.height;
  const cos = Math.abs(Math.cos(a));
  const sin = Math.abs(Math.sin(a));
  const W = w0 * cos + h0 * sin;
  const H = w0 * sin + h0 * cos;
  const lx = rect.l * W;
  const ly = rect.h * H;
  const k = Math.min(1, max / Math.max(lx, ly));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(lx * k));
  c.height = Math.max(1, Math.round(ly * k));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.scale(k, k);
  ctx.translate(-rect.x * W, -rect.y * H);
  ctx.translate(W / 2, H / 2);
  ctx.rotate(a);
  ctx.drawImage(img, -w0 / 2, -h0 / 2);
  return c;
}

// Aperçu de l'image tournée (pour l'écran de recadrage)
export function tourner(img, angle, max = 1200) {
  return rogner(img, angle, { x: 0, y: 0, l: 1, h: 1 }, max);
}

// Noir et blanc (seuil automatique si seuil = null)
export function noirEtBlanc(canvas, seuil = null) {
  const c = document.createElement('canvas');
  c.width = canvas.width;
  c.height = canvas.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0);
  const im = ctx.getImageData(0, 0, c.width, c.height);
  const d = im.data;
  let s = seuil;
  if (s == null) {
    // Seuil d'Otsu
    const hist = new Array(256).fill(0);
    for (let i = 0; i < d.length; i += 4) hist[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++;
    const total = d.length / 4;
    let somme = 0;
    for (let i = 0; i < 256; i++) somme += i * hist[i];
    let sB = 0;
    let wB = 0;
    let meilleur = 0;
    s = 128;
    for (let i = 0; i < 256; i++) {
      wB += hist[i];
      if (!wB) continue;
      const wF = total - wB;
      if (!wF) break;
      sB += i * hist[i];
      const mB = sB / wB;
      const mF = (somme - sB) / wF;
      const v = wB * wF * (mB - mF) ** 2;
      if (v > meilleur) {
        meilleur = v;
        s = i;
      }
    }
  }
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = g > s ? 255 : 0;
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  return { canvas: c, seuil: s };
}

export const canvasEnBlob = (c, type = 'image/png', q = 0.9) => new Promise((ok) => c.toBlob(ok, type, q));

export async function canvasEnBase64(c, max = 1568) {
  const k = Math.min(1, max / Math.max(c.width, c.height));
  const t = document.createElement('canvas');
  t.width = Math.round(c.width * k);
  t.height = Math.round(c.height * k);
  t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
  return { b64: t.toDataURL('image/jpeg', 0.92).split(',')[1], type: 'image/jpeg', largeur: t.width, hauteur: t.height };
}

// --- Lecture des codes carrés sur une photo (hors connexion, dans le téléphone) ---
let zxingPret = null;
async function zxing() {
  if (!zxingPret) {
    zxingPret = (async () => {
      const [mod, wasm] = await Promise.all([import('zxing-wasm/reader'), import('zxing-wasm/reader/zxing_reader.wasm?url')]);
      mod.prepareZXingModule({
        overrides: { locateFile: (chemin, prefixe) => (chemin.endsWith('.wasm') ? wasm.default : prefixe + chemin) }
      });
      return mod;
    })();
  }
  return zxingPret;
}

// Renvoie [{ type, format, texte, x, y, l, h }] en fractions de l'image (codes carrés et codes-barres)
export async function lireCodesCarres(canvas) {
  try {
    const { readBarcodes } = await zxing();
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const im = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const res = await readBarcodes(im, { formats: ['DataMatrix', ...Object.keys(FORMATS_BARRES)], tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true, maxNumberOfSymbols: 12 });
    return res
      .filter((r) => r.isValid && r.text)
      .map((r) => {
        const p = r.position;
        const xs = [p.topLeft.x, p.topRight.x, p.bottomLeft.x, p.bottomRight.x];
        const ys = [p.topLeft.y, p.topRight.y, p.bottomLeft.y, p.bottomRight.y];
        const x = Math.min(...xs);
        const y = Math.min(...ys);
        const format = Object.keys(FORMATS_BARRES).find((f) => r.format === f || String(r.format).startsWith(f)) || null;
        return {
          type: r.format === 'DataMatrix' ? 'datamatrix' : 'codebarre',
          format: r.format === 'DataMatrix' ? null : format || 'Code128',
          texte: r.text,
          x: x / canvas.width,
          y: y / canvas.height,
          l: (Math.max(...xs) - x) / canvas.width,
          h: (Math.max(...ys) - y) / canvas.height
        };
      });
  } catch {
    return [];
  }
}

// --- Brouillon d'étiquette à partir de la lecture de la photo ---
// analyse : réponse de Claude (fractions de l'image) ; codes : codes carrés lus dans le téléphone
export function elementsDepuisLecture({ analyse, codes, W, H }) {
  const els = [];
  const cl = (v) => Math.max(0, Math.min(1, Number(v) || 0));
  const restants = [...(codes || [])];
  const recouvre = (a, b) => !(a.x + a.l < b.x || b.x + b.l < a.x || a.y + a.h < b.y || b.y + b.h < a.y);
  const prendre = (type, box) => {
    const i = restants.findIndex((c) => c.type === type && recouvre(c, box));
    return i >= 0 ? restants.splice(i, 1)[0] : null;
  };

  for (const e of analyse?.elements || []) {
    const box = { x: cl(e.x), y: cl(e.y), l: cl(e.l), h: cl(e.h) };
    if (e.type === 'texte' && String(e.texte || '').trim()) {
      const texte = String(e.texte).trim();
      const gras = !!e.gras;
      const cap = box.h * H;
      const tHaut = Math.max(0.8, cap / 0.716);
      // Taille calée sur la largeur du texte d'origine (plus fiable), si elle reste proche de la hauteur
      const l1 = mesureTexte(texte, 1, gras);
      const tLarg = l1 > 0 ? (box.l * W) / l1 : tHaut;
      const t = Math.max(0.8, Math.min(14, tLarg > tHaut * 0.6 && tLarg < tHaut * 1.5 ? tLarg : tHaut));
      // Ligne de base = bas des majuscules dans la photo
      const base = (box.y + box.h) * H;
      els.push({ id: uid(), type: 'texte', x: n1(box.x * W), y: n1(base - t * 0.8), t: n1(t), texte, graisse: gras ? 1 : 0, barre: !!e.barre });
    } else if (e.type === 'datamatrix') {
      const c = prendre('datamatrix', box);
      if (c) els.push({ id: uid(), type: 'datamatrix', x: n1(c.x * W), y: n1(c.y * H), l: n1(Math.max(2, c.l * W)), contenu: c.texte });
      else els.push({ id: uid(), type: 'datamatrix', x: n1(box.x * W), y: n1(box.y * H), l: n1(Math.max(2, Math.min(box.l * W, box.h * H))), contenu: '' });
    } else if (e.type === 'codebarre') {
      const c = prendre('codebarre', box);
      els.push({
        id: uid(),
        type: 'codebarre',
        x: n1(box.x * W),
        y: n1(box.y * H),
        l: n1(Math.max(5, box.l * W)),
        h: n1(Math.max(2, box.h * H)),
        contenu: c?.texte || '',
        format: c?.format || 'Code128'
      });
    } else if (e.type === 'emark') {
      const d = Math.max(2, Math.min(box.l * W, box.h * H));
      els.push({ id: uid(), type: 'emark', x: n1(box.x * W), y: n1(box.y * H), d: n1(d), num: String(e.num ?? '').replace(/[^\dA-Za-z]/g, '') });
    } else if (e.type === 'logo') {
      els.push({ id: uid(), type: 'image', x: n1(box.x * W), y: n1(box.y * H), l: n1(Math.max(2, box.l * W)), h: n1(Math.max(2, box.h * H)), chemin: null, aDecouper: box });
    }
  }
  // Codes-barres non lus : on prend le texte écrit juste au-dessus ou en dessous (c'est presque toujours son contenu)
  for (const el of els) {
    if (el.type !== 'codebarre' || el.contenu) continue;
    const t = texteProche(els, el);
    if (t) {
      el.contenu = t;
      el.devine = true;
    }
  }
  // Barres raccourcies si elles touchent le numéro écrit dessous (ou un texte au-dessus)
  for (const el of els) {
    if (el.type !== 'codebarre') continue;
    const z = zoneCodeBarre(el, els);
    el.y = n1(z.y);
    el.h = n1(z.h);
  }
  // Codes lus dans le téléphone mais pas repérés par Claude (ou Claude indisponible)
  for (const c of restants) {
    if (c.type === 'datamatrix') els.push({ id: uid(), type: 'datamatrix', x: n1(c.x * W), y: n1(c.y * H), l: n1(Math.max(2, c.l * W)), contenu: c.texte });
    else els.push({ id: uid(), type: 'codebarre', x: n1(c.x * W), y: n1(c.y * H), l: n1(Math.max(5, c.l * W)), h: n1(Math.max(5, c.h * H)), contenu: c.texte, format: c.format });
  }
  return els;
}

// Texte le plus proche au-dessus ou en dessous d'un code-barres (sans les espaces), ou null
export function texteProche(elements, cb) {
  let meilleur = null;
  for (const t of elements || []) {
    if (t.type !== 'texte' || !t.texte) continue;
    const b = boiteElement(t);
    const commun = Math.min(b.x + b.l, cb.x + cb.l) - Math.max(b.x, cb.x);
    if (commun < Math.min(b.l, cb.l) * 0.5) continue;
    const ecart = b.y + b.h <= cb.y + 1 ? cb.y - (b.y + b.h) : b.y >= cb.y + cb.h - 1 ? b.y - (cb.y + cb.h) : null;
    if (ecart == null || ecart > 4) continue;
    const contenu = t.texte.replace(/\s+/g, '');
    // Un code : chiffres et majuscules, pas des mots (« Made in… »)
    if (contenu.length < 4 || !/^[0-9A-Za-z\-.]+$/.test(contenu) || /[a-z]{3,}/.test(contenu)) continue;
    const score = Math.max(0, ecart) + (b.y + b.h <= cb.y + 1 ? 0 : 1.5); // au-dessus en priorité
    if (!meilleur || score < meilleur.score) meilleur = { score, contenu };
  }
  return meilleur?.contenu || null;
}

// --- Impression ---
async function enDataUrl(src) {
  if (!src) return null;
  if (src.startsWith('data:')) return src;
  try {
    const r = await fetch(src, { mode: 'cors' });
    const b = await r.blob();
    return await new Promise((ok) => {
      const fr = new FileReader();
      fr.onload = () => ok(fr.result);
      fr.onerror = () => ok(null);
      fr.readAsDataURL(b);
    });
  } catch {
    return null;
  }
}

// Images de l'étiquette en data URL (obligatoire pour dessiner le SVG dans un canvas)
export async function imagesPourImpression(et) {
  const m = {};
  for (const el of et.elements || []) if (el.type === 'image' && el.chemin && !m[el.chemin]) m[el.chemin] = await enDataUrl(srcPhoto(el.chemin));
  return m;
}

// Problèmes à signaler avant impression
export function avertissements(et) {
  const a = [];
  const W = Number(et.largeur_mm);
  const H = Number(et.hauteur_mm);
  if (!(W > 0 && H > 0)) a.push('La taille de l’étiquette n’est pas renseignée.');
  for (const el of et.elements || []) {
    if (el.type === 'datamatrix' && !el.contenu) a.push('Un code carré n’a pas de contenu : il ne sera pas imprimé.');
    if (el.type === 'datamatrix' && el.contenu && !matriceDataMatrix(el.contenu, el.rect)) a.push(`Le code carré « ${el.contenu.slice(0, 20)} » ne peut pas être créé.`);
    if (el.type === 'codebarre' && !el.contenu) a.push('Un code-barres n’a pas de contenu : il ne sera pas imprimé.');
    if (el.type === 'codebarre' && el.contenu && el.devine) a.push(`Code-barres « ${el.contenu.slice(0, 24)} » rempli avec le texte écrit à côté : vérifie-le en scannant l’original si tu peux.`);
    if (el.type === 'codebarre' && el.contenu && !barresCodeBarre(el.contenu, el.format)) a.push(`Le code-barres « ${el.contenu.slice(0, 20)} » ne va pas avec le format ${FORMATS_BARRES[el.format]?.nom || el.format}.`);
    if (el.type === 'image' && !el.chemin) a.push('Un logo n’a pas d’image : il ne sera pas imprimé.');
    const b = boiteElement(el);
    if (b.x < -0.5 || b.y < -0.5 || b.x + b.l > W + 0.5 || b.y + b.h > H + 0.5) {
      const nom = el.type === 'texte' ? `« ${el.texte} »` : LIBELLES_ELEMENT[el.type].toLowerCase();
      a.push(`${el.type === 'texte' ? 'Le texte' : 'L’élément'} ${nom} dépasse du bord.`);
    }
  }
  return [...new Set(a)];
}

// Dessine le SVG en image noir et blanc (dpi points par pouce)
export async function svgEnCanvas(svg, W, H, dpi = 600) {
  const px = (mm) => Math.round((mm / 25.4) * dpi);
  const img = await chargerImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  const c = document.createElement('canvas');
  c.width = px(W);
  c.height = px(H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return noirEtBlanc(c, 150).canvas;
}

// Image légère pour l'imprimante TSC (appli TSC Mobile Utility / TSC Web Print) :
// JPEG sur fond blanc, à 300 dpi, AU FORMAT DU ROULEAU chargé dans la TSC (ex. 50 × 30 mm).
// L'étiquette est posée au centre sans être déformée (réduite seulement si elle est plus grande que le rouleau).
export function imageTsc(canvas, W, H, rouleau = { l: 50, h: 30 }, dpi = 600, remplir = false) {
  const RL = Number(rouleau?.l) || W;
  const RH = Number(rouleau?.h) || H;
  const px = (mm) => Math.round((mm / 25.4) * dpi);
  const c = document.createElement('canvas');
  c.width = px(RL);
  c.height = px(RH);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingEnabled = true;
  // Réduction si l'étiquette est plus grande que le rouleau ; agrandissement seulement avec « remplir »
  const k = remplir ? echelleRemplir(W, H, { l: RL, h: RH }) : Math.min(1, RL / W, RH / H);
  const w = px(W * k);
  const h = px(H * k);
  ctx.drawImage(canvas, Math.round((c.width - w) / 2), Math.round((c.height - h) / 2), w, h);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.95));
}

// Taille du rouleau TSC, gardée sur ce téléphone
export function lireRouleauTsc() {
  try {
    const r = JSON.parse(localStorage.getItem('rouleau_tsc') || 'null');
    if (r && Number(r.l) > 0 && Number(r.h) > 0) return { l: Number(r.l), h: Number(r.h) };
  } catch {
    /* rien */
  }
  return { l: 50, h: 30 };
}
export function garderRouleauTsc(r) {
  try {
    localStorage.setItem('rouleau_tsc', JSON.stringify(r));
  } catch {
    /* rien */
  }
}

// PDF à la taille exacte de l'étiquette, une page par exemplaire
// Marge laissée autour quand on agrandit l'étiquette pour remplir le rouleau (coins arrondis des étiquettes)
export const MARGE_REMPLIR = 2;
// Facteur pour que l'étiquette remplisse le rouleau (mêmes proportions, centrée)
export function echelleRemplir(W, H, rouleau) {
  const RL = Number(rouleau?.l);
  const RH = Number(rouleau?.h);
  if (!(RL > 0 && RH > 0 && W > 0 && H > 0)) return 1;
  const m = MARGE_REMPLIR * 2;
  return Math.max(0.1, Math.min((RL - m) / W, (RH - m) / H));
}

// page : { l, h } du rouleau pour agrandir l'étiquette au centre de la page ; sinon page = taille réelle
export async function pdfEtiquette(canvas, W, H, copies = 1, page = null) {
  const { jsPDF } = await import('jspdf');
  const PW = page ? Number(page.l) : W;
  const PH = page ? Number(page.h) : H;
  const k = page ? echelleRemplir(W, H, page) : 1;
  const w = W * k;
  const h = H * k;
  const sens = PW >= PH ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation: sens, unit: 'mm', format: [PW, PH], compress: true });
  const png = canvas.toDataURL('image/png');
  for (let i = 0; i < copies; i++) {
    if (i) doc.addPage([PW, PH], sens);
    doc.addImage(png, 'PNG', (PW - w) / 2, (PH - h) / 2, w, h, 'etiquette', 'FAST');
  }
  return doc.output('blob');
}

// Choix « agrandir pour remplir le rouleau », gardé sur le téléphone
export function lireRemplir() {
  try {
    return localStorage.getItem('remplir_rouleau') === '1';
  } catch {
    return false;
  }
}
export function garderRemplir(v) {
  try {
    localStorage.setItem('remplir_rouleau', v ? '1' : '0');
  } catch {
    /* rien */
  }
}

export const nomFichier = (et) =>
  `Etiquette ${[et.marque, et.modele, et.ref].filter(Boolean).join(' ')}`
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 ._-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);

// Envoie le fichier vers le menu Partager (Imprimer / appli Brother), sinon l'ouvre
export async function partagerFichier(blob, nom, type) {
  const f = new File([blob], nom, { type });
  if (navigator.canShare?.({ files: [f] })) {
    try {
      await navigator.share({ files: [f], title: nom });
      return 'partage';
    } catch (e) {
      if (e?.name === 'AbortError') return 'annule';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nom;
  a.target = '_blank';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'ouvert';
}

// --- Redressement d'une photo prise de biais ---
// coins : 4 points { x, y } en fractions de l'image (haut-gauche, haut-droit, bas-droit, bas-gauche).
// Renvoie un canvas où l'étiquette est remise droite et à plat (correction de perspective).
function resoudre(A, b) {
  const n = b.length;
  const M = A.map((l, i) => [...l, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const v = M[c][c];
    if (Math.abs(v) < 1e-12) return null;
    for (let k = c; k <= n; k++) M[c][k] /= v;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c];
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((l) => l[n]);
}

// Homographie qui envoie les points dst[i] sur src[i]
function homographie(dst, src) {
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const [u, v] = dst[i];
    const [x, y] = src[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }
  const h = resoudre(A, b);
  return h ? [...h, 1] : null;
}

// Remet les 4 points dans l'ordre haut-gauche, haut-droit, bas-droit, bas-gauche,
// quel que soit l'ordre où on les a posés (sinon l'étiquette sort à l'envers, comme dans un miroir)
export function ordonnerCoins(coins) {
  const cx = coins.reduce((s, c) => s + c.x, 0) / 4;
  const cy = coins.reduce((s, c) => s + c.y, 0) / 4;
  // Tri par angle autour du centre (sens des aiguilles d'une montre, l'axe y allant vers le bas)
  const tries = [...coins].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  // Point de départ : celui en haut à gauche (plus petite somme x + y)
  let i0 = 0;
  tries.forEach((c, i) => {
    if (c.x + c.y < tries[i0].x + tries[i0].y) i0 = i;
  });
  return [0, 1, 2, 3].map((k) => tries[(i0 + k) % 4]);
}

export function redresser(source, coinsBruts, max = 2200) {
  const coins = ordonnerCoins(coinsBruts);
  const w0 = source.width;
  const h0 = source.height;
  const P = coins.map((c) => [c.x * w0, c.y * h0]);
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let W = Math.max(d(P[0], P[1]), d(P[3], P[2]));
  let H = Math.max(d(P[0], P[3]), d(P[1], P[2]));
  const k = Math.min(1, max / Math.max(W, H));
  W = Math.max(2, Math.round(W * k));
  H = Math.max(2, Math.round(H * k));
  const h = homographie(
    [
      [0, 0],
      [W, 0],
      [W, H],
      [0, H]
    ],
    P
  );
  const sortie = document.createElement('canvas');
  sortie.width = W;
  sortie.height = H;
  if (!h) return sortie;
  const src = source.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w0, h0).data;
  const ctx = sortie.getContext('2d');
  const im = ctx.createImageData(W, H);
  const o = im.data;
  for (let v = 0; v < H; v++) {
    for (let u = 0; u < W; u++) {
      const z = h[6] * (u + 0.5) + h[7] * (v + 0.5) + h[8];
      const x = (h[0] * (u + 0.5) + h[1] * (v + 0.5) + h[2]) / z - 0.5;
      const y = (h[3] * (u + 0.5) + h[4] * (v + 0.5) + h[5]) / z - 0.5;
      const i = (v * W + u) * 4;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      if (x0 < 0 || y0 < 0 || x0 >= w0 - 1 || y0 >= h0 - 1) {
        o[i] = o[i + 1] = o[i + 2] = o[i + 3] = 255;
        continue;
      }
      const fx = x - x0;
      const fy = y - y0;
      const a = (y0 * w0 + x0) * 4;
      const bb = a + 4;
      const c = a + w0 * 4;
      const dd = c + 4;
      for (let ch = 0; ch < 3; ch++) {
        o[i + ch] = (src[a + ch] * (1 - fx) + src[bb + ch] * fx) * (1 - fy) + (src[c + ch] * (1 - fx) + src[dd + ch] * fx) * fy;
      }
      o[i + 3] = 255;
    }
  }
  ctx.putImageData(im, 0, 0);
  return sortie;
}

// Logo net : agrandi, lissé puis passé en noir et blanc (seuil réglable : plus haut = plus foncé)
export function logoNet(source, seuil = null, lisser = true) {
  const w0 = source.width;
  const h0 = source.height;
  const k = lisser ? Math.max(1, Math.min(4, 700 / Math.max(w0, h0))) : 1;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * k));
  c.height = Math.max(1, Math.round(h0 * k));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(source, 0, 0, c.width, c.height);
  if (lisser) {
    // Flou léger (moyenne sur un carré) : les bords en escalier deviennent des courbes après le seuil
    const r = Math.max(1, Math.round(k * 0.7));
    const im = ctx.getImageData(0, 0, c.width, c.height);
    const d = im.data;
    const W = c.width;
    const H = c.height;
    const g = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    const tmp = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      let somme = 0;
      for (let x = -r; x <= r; x++) somme += g[y * W + Math.min(W - 1, Math.max(0, x))];
      for (let x = 0; x < W; x++) {
        tmp[y * W + x] = somme / (2 * r + 1);
        somme += g[y * W + Math.min(W - 1, x + r + 1)] - g[y * W + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < W; x++) {
      let somme = 0;
      for (let y = -r; y <= r; y++) somme += tmp[Math.min(H - 1, Math.max(0, y)) * W + x];
      for (let y = 0; y < H; y++) {
        const v = somme / (2 * r + 1);
        const i = (y * W + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = v;
        somme += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x];
      }
    }
    ctx.putImageData(im, 0, 0);
  }
  return noirEtBlanc(c, seuil);
}

// --- Cadrage automatique : trouve les 4 coins de l'étiquette (zone claire) sur la photo ---
// Renvoie [{x,y} ×4] en fractions (haut-gauche, haut-droit, bas-droit, bas-gauche), ou null si pas trouvé.
export function detecterEtiquette(source) {
  const max = 360;
  const k = Math.min(1, max / Math.max(source.width, source.height));
  const W = Math.max(8, Math.round(source.width * k));
  const H = Math.max(8, Math.round(source.height * k));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  // Gris + léger flou (3 × 3)
  const g0 = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) g0[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  const g = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < W && yy < H) {
            s += g0[yy * W + xx];
            n++;
          }
        }
      g[y * W + x] = s / n;
    }
  // Seuil d'Otsu
  const hist = new Array(256).fill(0);
  for (let i = 0; i < W * H; i++) hist[Math.min(255, Math.round(g[i]))]++;
  let somme = 0;
  for (let i = 0; i < 256; i++) somme += i * hist[i];
  let sB = 0;
  let wB = 0;
  let meilleurV = 0;
  let otsu = 128;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = W * H - wB;
    if (!wF) break;
    sB += i * hist[i];
    const v = wB * wF * (sB / wB - (somme - sB) / wF) ** 2;
    if (v > meilleurV) {
      meilleurV = v;
      otsu = i;
    }
  }

  // Masque clair rongé de r pixels : coupe les liaisons fines entre l'étiquette et un fond clair
  const ronger = (m, r) => {
    if (!r) return m;
    const t = new Uint8Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let ok = 1;
        for (let dx = -r; dx <= r && ok; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= W || !m[y * W + xx]) ok = 0;
        }
        t[y * W + x] = ok;
      }
    const o = new Uint8Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let ok = 1;
        for (let dy = -r; dy <= r && ok; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= H || !t[yy * W + x]) ok = 0;
        }
        o[y * W + x] = ok;
      }
    return o;
  };

  // Luminosité moyenne (dans l'image grise) le long d'un segment décalé de « dec » pixels vers n
  const lum = (a, b, n, dec) => {
    let t = 0;
    let k = 0;
    for (let i = 1; i < 20; i++) {
      const f = 0.08 + (0.84 * i) / 20;
      const x = Math.round(a[0] + (b[0] - a[0]) * f + n[0] * dec);
      const y = Math.round(a[1] + (b[1] - a[1]) * f + n[1] * dec);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      t += g[y * W + x];
      k++;
    }
    return k ? t / k : null;
  };

  let meilleur = null;
  for (const seuil of [otsu, otsu + 25, otsu - 25, otsu + 50, otsu - 50]) {
    if (seuil < 60 || seuil > 245) continue;
    const base = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) base[i] = g[i] > seuil ? 1 : 0;
    for (const r of [0, 2, 4]) {
      const m = ronger(base, r);
      const vu = new Uint8Array(W * H);
      const pile = new Int32Array(W * H);
      for (let p0 = 0; p0 < W * H; p0++) {
        if (vu[p0] || !m[p0]) continue;
        let haut = 0;
        pile[haut++] = p0;
        vu[p0] = 1;
        let aire = 0;
        let bord = 0;
        const contour = [];
        while (haut) {
          const p = pile[--haut];
          const x = p % W;
          const y = (p - x) / W;
          aire++;
          if (x <= r || y <= r || x >= W - 1 - r || y >= H - 1 - r) bord++;
          if (x === 0 || y === 0 || x === W - 1 || y === H - 1 || !m[p - 1] || !m[p + 1] || !m[p - W] || !m[p + W]) contour.push(x, y);
          if (x > 0 && !vu[p - 1] && m[p - 1]) (vu[p - 1] = 1), (pile[haut++] = p - 1);
          if (x < W - 1 && !vu[p + 1] && m[p + 1]) (vu[p + 1] = 1), (pile[haut++] = p + 1);
          if (y > 0 && !vu[p - W] && m[p - W]) (vu[p - W] = 1), (pile[haut++] = p - W);
          if (y < H - 1 && !vu[p + W] && m[p + W]) (vu[p + W] = 1), (pile[haut++] = p + W);
        }
        if (aire < W * H * 0.03) continue;
        const pts = quadrilatere(contour, r);
        if (!pts) continue;
        let surf = 0;
        for (let i = 0; i < 4; i++) {
          const [x1, y1] = pts[i];
          const [x2, y2] = pts[(i + 1) % 4];
          surf += x1 * y2 - x2 * y1;
        }
        surf = Math.abs(surf) / 2;
        if (surf < W * H * 0.04 || surf > W * H * 0.97) continue;
        const plein = aire / surf;
        if (plein < 0.4 || plein > 1.3) continue;
        // Contraste de chaque bord : clair dedans, sombre dehors (une étiquette blanche se détache nettement)
        const cx = (pts[0][0] + pts[1][0] + pts[2][0] + pts[3][0]) / 4;
        const cy = (pts[0][1] + pts[1][1] + pts[2][1] + pts[3][1]) / 4;
        const ecarts = [];
        let dedans = 0;
        for (let i = 0; i < 4; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % 4];
          const lg = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          let n = [-(b[1] - a[1]) / lg, (b[0] - a[0]) / lg];
          const mx = (a[0] + b[0]) / 2;
          const my = (a[1] + b[1]) / 2;
          if (n[0] * (cx - mx) + n[1] * (cy - my) < 0) n = [-n[0], -n[1]];
          const lIn = lum(a, b, n, 3);
          const lOut = lum(a, b, n, -3);
          ecarts.push(lIn != null && lOut != null ? lIn - lOut : 0);
          dedans += lIn || 0;
        }
        const contraste = 0.5 * (ecarts.reduce((s, v) => s + v, 0) / 4) + 0.5 * Math.min(...ecarts);
        if (contraste < 20) continue;
        const touche = bord / Math.max(1, 2 * (W + H));
        const score =
          surf *
          Math.min(1, plein / 0.75) *
          (contraste / 100) ** 2 *
          (dedans / 4 / 255) *
          (touche > 0.03 ? 0.02 : touche > 0.005 ? 0.4 : 1);
        if (!meilleur || score > meilleur.score) meilleur = { score, pts };
      }
    }
  }
  if (!meilleur) return null;
  // Un tout petit peu de marge vers l'extérieur
  const cx = meilleur.pts.reduce((s, p) => s + p[0], 0) / 4;
  const cy = meilleur.pts.reduce((s, p) => s + p[1], 0) / 4;
  return meilleur.pts.map(([x, y]) => ({
    x: Math.max(0, Math.min(1, (cx + (x + 0.5 - cx) * 1.012) / W)),
    y: Math.max(0, Math.min(1, (cy + (y + 0.5 - cy) * 1.012) / H))
  }));
}

// Enveloppe convexe (points [x0, y0, x1, y1…]) → [[x, y]…] dans l'ordre
function enveloppe(plat) {
  const P = [];
  for (let i = 0; i < plat.length; i += 2) P.push([plat[i], plat[i + 1]]);
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (P.length < 3) return P;
  const croix = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const bas = [];
  for (const p of P) {
    while (bas.length >= 2 && croix(bas[bas.length - 2], bas[bas.length - 1], p) <= 0) bas.pop();
    bas.push(p);
  }
  const hautL = [];
  for (let i = P.length - 1; i >= 0; i--) {
    const p = P[i];
    while (hautL.length >= 2 && croix(hautL[hautL.length - 2], hautL[hautL.length - 1], p) <= 0) hautL.pop();
    hautL.push(p);
  }
  bas.pop();
  hautL.pop();
  return bas.concat(hautL);
}

// Les 4 coins d'une zone claire : plus grand quadrilatère dans son enveloppe, puis chaque côté recalé
// sur le bord réel (droite ajustée), ce qui retrouve aussi les coins arrondis. r = pixels rongés à rendre.
function quadrilatere(contour, r) {
  const E = enveloppe(contour);
  const n = E.length;
  if (n < 4) return null;
  const aireT = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  // Départ : la diagonale la plus longue, puis le point le plus loin de chaque côté
  let cx = 0;
  let cy = 0;
  for (const p of E) (cx += p[0]), (cy += p[1]);
  cx /= n;
  cy /= n;
  let ia = 0;
  for (let i = 0; i < n; i++) if (Math.hypot(E[i][0] - cx, E[i][1] - cy) > Math.hypot(E[ia][0] - cx, E[ia][1] - cy)) ia = i;
  let ib = ia;
  for (let i = 0; i < n; i++) if (Math.hypot(E[i][0] - E[ia][0], E[i][1] - E[ia][1]) > Math.hypot(E[ib][0] - E[ia][0], E[ib][1] - E[ia][1])) ib = i;
  if (ib === ia) return null;
  const loin = (de, a) => {
    let best = -1;
    let bi = -1;
    for (let k = (de + 1) % n; k !== a; k = (k + 1) % n) {
      const v = aireT(E[de], E[a], E[k]);
      if (v > best) (best = v), (bi = k);
    }
    return bi;
  };
  let q = [ia, loin(ia, ib), ib, loin(ib, ia)];
  if (q.includes(-1)) return null;
  // Agrandit le quadrilatère coin par coin jusqu'à ce que plus rien ne bouge
  for (let tour = 0; tour < 30; tour++) {
    let bouge = false;
    for (let j = 0; j < 4; j++) {
      const avant = q[(j + 3) % 4];
      const apres = q[(j + 1) % 4];
      let best = aireT(E[avant], E[q[j]], E[apres]);
      let bi = q[j];
      for (let k = (avant + 1) % n; k !== apres; k = (k + 1) % n) {
        const v = aireT(E[avant], E[k], E[apres]);
        if (v > best + 1e-9) (best = v), (bi = k);
      }
      if (bi !== q[j]) (q[j] = bi), (bouge = true);
    }
    if (!bouge) break;
  }
  let Q = q.map((i) => E[i]);
  // Remet dans l'ordre haut-gauche, haut-droit, bas-droit, bas-gauche (sens des aiguilles à l'écran)
  const mx = (Q[0][0] + Q[1][0] + Q[2][0] + Q[3][0]) / 4;
  const my = (Q[0][1] + Q[1][1] + Q[2][1] + Q[3][1]) / 4;
  Q.sort((a, b) => Math.atan2(a[1] - my, a[0] - mx) - Math.atan2(b[1] - my, b[0] - mx));
  let d0 = 0;
  for (let i = 1; i < 4; i++) if (Q[i][0] + Q[i][1] < Q[d0][0] + Q[d0][1]) d0 = i;
  Q = [0, 1, 2, 3].map((i) => Q[(d0 + i) % 4]);

  // Chaque côté : droite ajustée sur les points du contour proches de ce côté (milieu du côté seulement)
  const droites = [];
  for (let i = 0; i < 4; i++) {
    const a = Q[i];
    const b = Q[(i + 1) % 4];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lg = Math.hypot(dx, dy) || 1;
    const ux = dx / lg;
    const uy = dy / lg;
    let nx = -uy;
    let ny = ux;
    if (nx * (mx - a[0]) + ny * (my - a[1]) > 0) (nx = -nx), (ny = -ny); // normale vers l'extérieur
    const tol = Math.max(2, lg * 0.035);
    let sx = 0;
    let sy = 0;
    let k = 0;
    const choisis = [];
    for (let j = 0; j < contour.length; j += 2) {
      const px = contour[j] - a[0];
      const py = contour[j + 1] - a[1];
      const t = (px * ux + py * uy) / lg;
      if (t < 0.12 || t > 0.88) continue;
      const dist = px * nx + py * ny;
      if (Math.abs(dist) > tol) continue;
      choisis.push(contour[j], contour[j + 1]);
      sx += contour[j];
      sy += contour[j + 1];
      k++;
    }
    let ox = a[0];
    let oy = a[1];
    let vx = ux;
    let vy = uy;
    if (k >= 8) {
      ox = sx / k;
      oy = sy / k;
      let sxx = 0;
      let syy = 0;
      let sxy = 0;
      for (let j = 0; j < choisis.length; j += 2) {
        const px = choisis[j] - ox;
        const py = choisis[j + 1] - oy;
        sxx += px * px;
        syy += py * py;
        sxy += px * py;
      }
      const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      vx = Math.cos(ang);
      vy = Math.sin(ang);
      if (vx * ux + vy * uy < 0) (vx = -vx), (vy = -vy);
      // Droite trop différente du côté de départ : on garde le côté de départ
      if (vx * ux + vy * uy < 0.97) (ox = a[0]), (oy = a[1]), (vx = ux), (vy = uy);
    }
    // On repousse le bord vers l'extérieur : pixels rongés + demi-pixel du contour
    ox += nx * (r + 0.5);
    oy += ny * (r + 0.5);
    droites.push({ ox, oy, vx, vy });
  }
  const diag = Math.hypot(Q[2][0] - Q[0][0], Q[2][1] - Q[0][1]);
  const res = [];
  for (let i = 0; i < 4; i++) {
    const L1 = droites[(i + 3) % 4];
    const L2 = droites[i];
    const det = L1.vx * -L2.vy - L1.vy * -L2.vx;
    let p = null;
    if (Math.abs(det) > 1e-6) {
      const t = ((L2.ox - L1.ox) * -L2.vy - (L2.oy - L1.oy) * -L2.vx) / det;
      p = [L1.ox + L1.vx * t, L1.oy + L1.vy * t];
    }
    if (!p || Math.hypot(p[0] - Q[i][0], p[1] - Q[i][1]) > diag * 0.2) p = Q[i];
    res.push(p);
  }
  return res;
}

// --- Remise à l'endroit d'après les codes-barres de l'étiquette ---
// Un code-barres se lit de gauche à droite : s'il est à l'envers ou couché, on tourne la photo.
// Renvoie { canvas, tour } (tour = quart de tour appliqué en degrés, 0 si rien n'a changé ou pas de code lu).
export async function orienterEtiquette(canvas) {
  try {
    const { readBarcodes } = await zxing();
    const k = Math.min(1, 1600 / Math.max(canvas.width, canvas.height));
    let c = canvas;
    if (k < 1) {
      c = document.createElement('canvas');
      c.width = Math.round(canvas.width * k);
      c.height = Math.round(canvas.height * k);
      c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
    }
    const im = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
    const res = await readBarcodes(im, { formats: ['DataMatrix', ...Object.keys(FORMATS_BARRES)], tryHarder: true, tryRotate: true, tryInvert: true, maxNumberOfSymbols: 12 });
    const votes = [0, 0, 0, 0];
    for (const r of res) {
      if (!r.isValid || !r.text) continue;
      // Les codes carrés (DataMatrix) sont souvent imprimés tournés par rapport au texte de l'étiquette
      // (ex. étiquettes Valeo BMW) : on ne s'en sert pas pour décider du sens, seulement des codes-barres
      if (r.format === 'DataMatrix') continue;
      const p = r.position;
      const ang = (Math.atan2(p.topRight.y - p.topLeft.y, p.topRight.x - p.topLeft.x) * 180) / Math.PI;
      const q = ((Math.round(ang / 90) % 4) + 4) % 4; // 0 droit, 1 couché vers le bas, 2 à l'envers, 3 couché vers le haut
      votes[q] += Math.hypot(p.topRight.x - p.topLeft.x, p.topRight.y - p.topLeft.y);
    }
    let q = 0;
    for (let i = 1; i < 4; i++) if (votes[i] > votes[q]) q = i;
    if (!votes[q] || q === 0) return { canvas, tour: 0 };
    return { canvas: quartDeTour(canvas, (360 - q * 90) % 360), tour: (360 - q * 90) % 360 };
  } catch {
    return { canvas, tour: 0 };
  }
}

// Tourne un canvas de 90, 180 ou 270 degrés (sens des aiguilles d'une montre)
export function quartDeTour(canvas, deg) {
  const d = ((deg % 360) + 360) % 360;
  if (!d) return canvas;
  const c = document.createElement('canvas');
  const couche = d === 90 || d === 270;
  c.width = couche ? canvas.height : canvas.width;
  c.height = couche ? canvas.width : canvas.height;
  const ctx = c.getContext('2d');
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((d * Math.PI) / 180);
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return c;
}

// Met tous les éléments à l'échelle (k = nouvelle largeur / ancienne largeur)
export function mettreAEchelle(elements, k) {
  const e = (n) => (n == null ? n : Math.round(Number(n) * k * 1000) / 1000);
  return (elements || []).map((el) => ({ ...el, x: e(el.x), y: e(el.y), l: e(el.l), h: e(el.h), t: e(el.t), d: e(el.d), r: e(el.r), ep: e(el.ep) }));
}

// Tailles déjà utilisées pour une marque, les plus proches de la forme (hauteur / largeur) en premier
export function taillesConnues(etiquettes, marque, ratio) {
  const vues = new Map();
  for (const e of etiquettes || []) {
    if (marque && e.marque !== marque) continue;
    const W = Number(e.largeur_mm);
    const H = Number(e.hauteur_mm);
    if (!(W > 0 && H > 0)) continue;
    const cle = `${W}x${H}`;
    if (vues.has(cle)) continue;
    const ecart = ratio ? Math.abs(H / W - ratio) / ratio : 1;
    vues.set(cle, { W, H, ecart, memeForme: ecart < 0.08, exemple: e });
  }
  return [...vues.values()].sort((a, b) => a.ecart - b.ecart);
}
