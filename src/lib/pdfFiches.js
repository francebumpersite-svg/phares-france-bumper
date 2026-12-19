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

function lirePage(lignes) {
  // « 01 GAUCHE / Full LED… » ou « S4-01 GAUCHE / Full LED… »
  const RE_COTE = /^(?:[A-Z0-9]{1,4}-)?(\d{1,2})\s+(GAUCHE|DROIT)\b\s*\/?\s*(.*)$/i;
  const i = lignes.findIndex((l) => RE_COTE.test(l.texte));
  if (i < 1) return null;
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
    const cle = [info.marqueBrute, info.modele, info.annees, info.numero, info.cote, info.type_eclairage].join('|');
    let ph = phares.find((p) => p.cle === cle);
    if (!ph) phares.push((ph = { cle, ...info, pages: [], images: [], vus: new Set() }));
    else ph.notes = [...new Set([...ph.notes, ...info.notes])];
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
