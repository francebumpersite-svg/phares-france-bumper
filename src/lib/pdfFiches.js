// Lecture des PDF « fiches phares » France Bumper (ex. « France-Bumper-BMW-Serie-1-F70-Phares.pdf ») :
// chaque phare occupe une ou plusieurs pages avec, en haut :
//   BMW SÉRIE 1 F70
//   À partir de 10/2024 | Europe, volant à gauche | Hors Shadowline
//   01 GAUCHE / Full LED adaptatifs / Matrix
//   Référence sur le phare | Référence catalogue BMW | Option BMW
//   5A32B51               | 63115A8E2F1             | 552
// On en tire un phare par bloc (marque, modèle, années, côté, éclairage, références) avec ses vraies photos
// (les images posées dans le PDF, pas la page entière).

const MAX = 1600;

function titreModele(s) {
  // « SÉRIE 1 F70 » → « Série 1 F70 » (les codes de châssis restent en majuscules)
  return s
    .split(/\s+/)
    .map((m) => (/\d/.test(m) || m.replace(/[^A-Za-zÀ-ÿ]/g, '').length <= 3 ? m : m.charAt(0) + m.slice(1).toLowerCase()))
    .join(' ');
}

function lignesDePage(items) {
  const lignes = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const y = it.transform[5];
    let l = lignes.find((x) => Math.abs(x.y - y) <= 2.5);
    if (!l) lignes.push((l = { y, mots: [] }));
    l.mots.push({ x: it.transform[4], s: it.str.trim() });
  }
  lignes.sort((a, b) => b.y - a.y);
  for (const l of lignes) {
    l.mots.sort((a, b) => a.x - b.x);
    l.texte = l.mots
      .map((m) => m.s)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return lignes;
}

// 2e format : « Audi Q3 II F3 ............ GAUCHE », puis « À partir de 11/2018 • génération F3 »,
// puis « RÉFÉRENCE CATALOGUE | OPTION / VERSION » et les valeurs dessous
function lirePageB(lignes) {
  let i = lignes.findIndex((l) => l.mots.length >= 2 && /^(GAUCHE|DROIT)$/i.test(l.mots[l.mots.length - 1].s) && /[A-Za-z]/.test(l.mots[0].s));
  let vehicule;
  let coteTexte;
  if (i >= 0) {
    vehicule = lignes[i].mots
      .slice(0, -1)
      .map((m) => m.s)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    coteTexte = lignes[i].mots[lignes[i].mots.length - 1].s;
  } else {
    // « GAUCHE » dans un badge, juste à côté (un peu plus bas) du nom du véhicule
    const j = lignes.findIndex((l, k) => k > 0 && /^(GAUCHE|DROIT)$/i.test(l.texte) && Math.abs(lignes[k - 1].y - l.y) < 12);
    if (j < 0) return null;
    vehicule = lignes[j - 1].texte;
    coteTexte = lignes[j].texte;
    i = j;
  }
  const cote = /gauche/i.test(coteTexte) ? 'gauche' : 'droit';
  // « TOYOTA COROLLA » en majuscules → « Toyota » + « Corolla »
  const vehiculeMots = vehicule.split(/\s+/);
  const toutMaj = vehicule === vehicule.toUpperCase();
  const [marqueBrute0, ...reste0] = vehiculeMots;
  const marque = toutMaj && marqueBrute0.length > 3 ? marqueBrute0.charAt(0) + marqueBrute0.slice(1).toLowerCase() : marqueBrute0;
  const reste = toutMaj ? [titreModele(reste0.join(' '))] : reste0;
  // Ligne des années : morceaux séparés par « • » ou « · » (phase / restylage / dates / éclairage)
  const parts = (lignes[i + 1]?.texte || '').split(/[•·]/).map((x) => x.trim()).filter(Boolean);
  const estDate = (t) => /\d{4}/.test(t);
  const phaseBrute = parts.filter((t) => !estDate(t) && /phase|restyl|lci/i.test(t)).join(' ');
  const phase = phaseBrute === phaseBrute.toUpperCase() ? phaseBrute.charAt(0) + phaseBrute.slice(1).toLowerCase() : phaseBrute;
  // « Famille … dès 09/2022 » → « À partir de 09/2022 » (première date)
  const datesDes = parts.map((t) => t.match(/dès\s+(\d{2}\/\d{4})/i)).filter(Boolean);
  const annees = datesDes.length ? `À partir de ${datesDes[0][1]}` : parts.filter(estDate).join(' • ');
  let eclairageLigne = parts.find((t) => !estDate(t) && /led|x[ée]non|halog|laser|matrix/i.test(t)) || '';
  // Lignes suivantes (avant les photos) : carrosserie, éclairage, « Réf. … : 81170-02X10 », remarques
  const extra = { carrosserie: '', ref: '', notes: parts.filter((t) => /dès\s+\d{2}\/\d{4}/i.test(t)).slice(1) };
  for (let k = i + 2; k < Math.min(lignes.length, i + 6); k++) {
    const t = lignes[k].texte;
    if (/^(FACE|ÉTIQUETTE|ARRIÈRE|RÉFÉRENCE|Repère|Face avant)/i.test(t) || /^[A-ZÉÈ ·]+$/.test(t)) break;
    const mr = t.match(/^Réf\.?[^:]*:\s*([A-Z0-9][A-Z0-9-]{4,})/i);
    if (mr) {
      extra.ref = mr[1];
      continue;
    }
    for (const morceau of t.split(/[•·]/).map((x) => x.trim()).filter(Boolean)) {
      if (/portes|touring|break|berline|coupé|cabrio|sportback|sedan|hayon/i.test(morceau)) extra.carrosserie = morceau;
      else if (!eclairageLigne && /led|x[ée]non|halog|laser|matrix/i.test(morceau)) eclairageLigne = morceau;
      // Référence seule sur sa ligne (ex. « 81A941033 »)
      else if (!extra.ref && /^[A-Z0-9][A-Z0-9-]{6,}$/.test(morceau) && /\d/.test(morceau) && /[A-Z]/.test(morceau)) extra.ref = morceau;
      else extra.notes.push(morceau);
    }
  }
  const repere = lignes.map((l) => l.texte.match(/Repère de l[’']annonce\s*:\s*([A-Z0-9-]+)/i)).find(Boolean);
  // Références et version, rangées sous leurs libellés (colonne de gauche = référence, de droite = version)
  const refs = {};
  const notes = [];
  // libellés en majuscules (« RÉFÉRENCE CONSTRUCTEUR | OPTION / VERSION »), pas une phrase qui commence par « Références… »
  const iLab = lignes.findIndex((l) => /^RÉFÉRENCE/.test(l.texte) && /OPTION|VERSION/.test(l.texte));
  if (iLab >= 0) {
    const labs = lignes[iLab].mots;
    const xRef = labs[0].x;
    const xOpt = (labs.find((m) => /OPTION|VERSION/i.test(m.s)) || labs[labs.length - 1]).x;
    const colRef = [];
    const colOpt = [];
    for (let k = iLab + 1; k < Math.min(lignes.length, iLab + 8); k++) {
      if (/^(FACE|ÉTIQUETTE|ARRIÈRE|Photos France Bumper)/i.test(lignes[k].texte)) break;
      const g = [];
      const dr = [];
      for (const v of lignes[k].mots) (Math.abs(v.x - xOpt) < Math.abs(v.x - xRef) ? dr : g).push(v.s);
      if (g.length) colRef.push(g.join(' ').replace(/\s+/g, ' ').trim());
      if (dr.length) colOpt.push(dr.join(' ').replace(/\s+/g, ' ').trim());
    }
    for (const t of colRef) {
      const m2 = t.match(/^Sur la pièce\s*:\s*(.+)$/i);
      if (m2) refs.ref_piece = m2[1].trim();
      else if (!refs.ref) refs.ref = t;
      else if (!/^Référence/i.test(t)) notes.push(t);
    }
    refs.option = colOpt[0] || '';
    notes.push(...colOpt.slice(1));
  }
  const typeRef = lignes[iLab]?.texte || '';
  const ref = refs.ref || '';
  return {
    numero: cote,
    marque: !marque ? '' : marque.length <= 3 ? marque.toUpperCase() : marque.charAt(0).toUpperCase() + marque.slice(1),
    marqueBrute: marqueBrute0 || '',
    modele: [reste.join(' '), phase ? phase.charAt(0).toUpperCase() + phase.slice(1) : '', extra.carrosserie].filter(Boolean).join(' · '),
    annees,
    cote,
    type_eclairage: (refs.option || eclairageLigne || '').trim(),
    ref: /CATALOGUE/i.test(typeRef) && refs.ref_piece ? refs.ref_piece.replace(/-\d{2}$/, '') : ref || extra.ref,
    ref_catalogue: /CATALOGUE/i.test(typeRef) ? ref : '',
    notes: [...notes, ...extra.notes, refs.ref_piece ? `Sur la pièce : ${refs.ref_piece}` : '', repere ? `Annonce France Bumper : ${repere[1]}` : ''].filter(Boolean)
  };
}

// 3e format : « MERCEDES CLA C117 | BI-XÉNON DIRECTIONNEL ILS », puis « PHARE AVANT GAUCHE »,
// puis « Phase 1 avant restylage | 2013 - 2016 | Europe LHD / ECE », puis la référence seule
function lirePageC(lignes, i) {
  const cote = /gauche/i.test(lignes[i].texte) ? 'gauche' : 'droit';
  const [vehicule = '', ...eclairages] = (lignes[i - 1]?.texte || '').split('|').map((x) => x.trim());
  const [marqueBrute = '', ...reste] = vehicule.split(/\s+/);
  const marque = marqueBrute.length <= 3 ? marqueBrute.toUpperCase() : marqueBrute.charAt(0) + marqueBrute.slice(1).toLowerCase();
  // « BI-XÉNON DIRECTIONNEL ILS » → « Bi-xénon directionnel ILS » (sigles courts gardés en majuscules)
  const doux = (t) =>
    t
      .split(/\s+/)
      .map((m, k) => (m.length <= 3 && m === m.toUpperCase() ? m : k === 0 ? m.charAt(0) + m.slice(1).toLowerCase() : m.toLowerCase()))
      .join(' ');
  const parts = (lignes[i + 1]?.texte || '').split('|').map((x) => x.trim()).filter(Boolean);
  const phase = parts.filter((t) => !/\d{4}/.test(t) && /phase|restyl|lci/i.test(t)).join(' ');
  const annees = parts.filter((t) => /\d{4}/.test(t)).join(' • ');
  const notes = parts.filter((t) => !/\d{4}/.test(t) && !/phase|restyl|lci/i.test(t));
  let ref = '';
  for (let k = i + 2; k < Math.min(lignes.length, i + 7); k++) {
    const t = lignes[k].texte;
    if (/^(FACE|ÉTIQUETTE|ARRIÈRE)/i.test(t)) break;
    if (!ref && /^[A-Z0-9][A-Z0-9-]{6,}$/.test(t) && /\d/.test(t)) ref = t;
    else notes.push(t);
  }
  for (const l of lignes) if (/^Nombre de broches|NON VALIDÉE/i.test(l.texte)) notes.push(l.texte);
  return {
    numero: cote,
    marque,
    marqueBrute,
    modele: [titreModele(reste.join(' ')), phase ? phase.charAt(0).toUpperCase() + phase.slice(1) : ''].filter(Boolean).join(' · '),
    annees,
    cote,
    type_eclairage: doux(eclairages.join(' ')),
    ref,
    ref_catalogue: '',
    notes
  };
}

function lirePage(lignes) {
  const iC = lignes.findIndex((l) => /^PHARE (AVANT|ARRIÈRE) (GAUCHE|DROIT)$/i.test(l.texte));
  if (iC >= 1) return lirePageC(lignes, iC);
  // « 01 GAUCHE / Full LED… » ou « S4-01 GAUCHE / Full LED… »
  const RE_COTE = /^(?:[A-Z0-9]{1,4}-)?(\d{1,2})\s+(GAUCHE|DROIT)\b\s*\/?\s*(.*)$/i;
  const i = lignes.findIndex((l) => RE_COTE.test(l.texte));
  if (i < 1) return lirePageB(lignes);
  const m = lignes[i].texte.match(RE_COTE);
  // Véhicule : les lignes entre « FRANCE BUMPER » et celle des années (ex. « BMW SÉRIE 4 » + « F32 / F33 / F36 — PHASE 1 »)
  const iAnnees = lignes.findIndex((l, k) => k < i && /\|/.test(l.texte) && /\d{2}\/\d{4}|\d{4}/.test(l.texte));
  const iFb = lignes.findIndex((l) => /^FRANCE BUMPER$/i.test(l.texte));
  const vehicule =
    iAnnees > 0
      ? lignes
          .slice(iFb >= 0 && iFb < iAnnees - 1 ? iFb + 1 : iAnnees - 1, iAnnees)
          .map((l) => l.texte)
          .join(' ')
      : lignes[i - 1].texte;
  const [marque, ...reste] = vehicule.split(/\s+/);
  const annees = iAnnees >= 0 ? lignes[iAnnees].texte.split('|')[0].trim() : '';
  // Références : valeurs sous les libellés, rangées par position
  const refs = {};
  const iLab = lignes.findIndex((l) => /Référence sur le phare/i.test(l.texte));
  if (iLab >= 0 && lignes[iLab + 1]) {
    const labs = lignes[iLab].mots;
    for (const v of lignes[iLab + 1].mots) {
      const lab = labs.reduce((a, b) => (Math.abs(b.x - v.x) < Math.abs(a.x - v.x) ? b : a));
      const cle = /sur le phare/i.test(lab.s) ? 'ref' : /catalogue/i.test(lab.s) ? 'ref_catalogue' : /option/i.test(lab.s) ? 'option' : null;
      if (cle) refs[cle] = ((refs[cle] || '') + v.s).trim();
    }
  }
  // Exemplaire photographié (référence complète avec l'indice), utile pour la Chine
  const notes = lignes.map((l) => l.texte).filter((t) => /^(Exemplaire photographié|Étiquette)\s*:/i.test(t));
  return {
    numero: m[1],
    marque: !marque ? '' : marque.length <= 3 ? marque.toUpperCase() : marque.charAt(0) + marque.slice(1).toLowerCase(),
    marqueBrute: marque || '',
    modele: titreModele(reste.join(' ')),
    annees,
    cote: /gauche/i.test(m[2]) ? 'gauche' : 'droit',
    type_eclairage: (m[3] || '').trim(),
    ...refs,
    notes
  };
}

// Image du PDF → JPEG (réduit à MAX px)
async function imageEnJpeg(o) {
  const w0 = o.width;
  const h0 = o.height;
  const r = Math.min(1, MAX / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * r);
  c.height = Math.round(h0 * r);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  if (o.bitmap) ctx.drawImage(o.bitmap, 0, 0, c.width, c.height);
  else if (o.data) {
    const brut = document.createElement('canvas');
    brut.width = w0;
    brut.height = h0;
    const id = brut.getContext('2d').createImageData(w0, h0);
    const d = id.data;
    const s = o.data;
    if (o.kind === 3) d.set(s.subarray(0, d.length));
    else if (o.kind === 2) {
      for (let i = 0, j = 0; j < d.length; i += 3, j += 4) {
        d[j] = s[i];
        d[j + 1] = s[i + 1];
        d[j + 2] = s[i + 2];
        d[j + 3] = 255;
      }
    } else return null;
    brut.getContext('2d').putImageData(id, 0, 0);
    ctx.drawImage(brut, 0, 0, c.width, c.height);
  } else return null;
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
}

export async function lireFichesPdf(fichier, onAvance) {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) }).promise;
  const phares = [];
  for (let n = 1; n <= doc.numPages; n++) {
    onAvance?.(`Lecture page ${n}/${doc.numPages}…`);
    const page = await doc.getPage(n);
    const info = lirePage(lignesDePage((await page.getTextContent()).items));
    if (!info) continue;
    const cle = [info.marqueBrute, info.modele, info.annees, info.numero, info.cote].join('|');
    // Même phare sur plusieurs pages : même clé, ou même référence et même côté
    let ph = phares.find((p) => p.cle === cle || (info.ref && p.ref === info.ref && p.cote === info.cote));
    if (!ph) phares.push((ph = { cle, ...info, pages: [], images: [], vus: new Set() }));
    else {
      ph.notes = [...new Set([...ph.notes, ...info.notes])];
      for (const k of ['type_eclairage', 'ref', 'ref_catalogue', 'option']) if (!ph[k] && info[k]) ph[k] = info[k];
    }
    ph.pages.push(n);
    const ops = await page.getOperatorList();
    const O = pdfjs.OPS;
    for (let k = 0; k < ops.fnArray.length; k++) {
      if (ops.fnArray[k] !== O.paintImageXObject) continue;
      const nom = ops.argsArray[k][0];
      if (ph.vus.has(`${n}:${nom}`)) continue;
      ph.vus.add(`${n}:${nom}`);
      const objs = String(nom).startsWith('g_') ? page.commonObjs : page.objs;
      const o = await new Promise((ok) => objs.get(nom, ok));
      if (!o || o.width < 200 || o.height < 150) continue;
      const blob = await imageEnJpeg(o);
      if (blob) ph.images.push(blob);
    }
  }
  return phares.map(({ cle, vus, marqueBrute, ...p }) => p);
}
