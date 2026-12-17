// Liste Smain : préparation des fichiers téléchargés et récupération des photos des phares
// - Excel : texte numéroté « [ligne N] » + photos rangées par ligne (images posées sur la feuille,
//   images dans les cellules WPS « DISPIMG » et Excel 365 « image dans la cellule »)
// - PDF : chaque page rendue en image (lue comme une photo)
// - Image : réduite pour la lecture, puis chaque photo de phare découpée d'après le cadre donné par Claude

const COTE_MAX = 1568; // au-delà, Claude réduit l'image : on la réduit nous-mêmes pour garder les mêmes pixels

async function versJpeg(source, max = COTE_MAX, qualite = 0.88) {
  const bitmap = await createImageBitmap(source);
  const ratio = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * ratio);
  const h = Math.round(bitmap.height * ratio);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', qualite));
  return { blob, largeur: w, hauteur: h };
}

export async function imagePourLecture(fichierOuBlob) {
  return versJpeg(fichierOuBlob);
}

// Découpe la photo d'un phare (cadre en pixels de l'image lue), avec une petite marge
export async function rogner(blob, cadre, largeur, hauteur) {
  const x = Number(cadre?.x);
  const y = Number(cadre?.y);
  const l = Number(cadre?.l);
  const h = Number(cadre?.h);
  if (![x, y, l, h].every((v) => Number.isFinite(v)) || l < 8 || h < 8) return null;
  const m = Math.round(Math.max(l, h) * 0.04);
  const x0 = Math.max(0, Math.round(x - m));
  const y0 = Math.max(0, Math.round(y - m));
  const x1 = Math.min(largeur, Math.round(x + l + m));
  const y1 = Math.min(hauteur, Math.round(y + h + m));
  if (x1 - x0 < 8 || y1 - y0 < 8) return null;
  const bitmap = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = x1 - x0;
  c.height = y1 - y0;
  c.getContext('2d').drawImage(bitmap, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
}

// PDF → une image par page
export async function pagesPdf(fichier, maxPages = 20) {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) }).promise;
  const pages = [];
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const page = await doc.getPage(i);
    const v1 = page.getViewport({ scale: 1 });
    const scale = COTE_MAX / Math.max(v1.width, v1.height);
    const vp = page.getViewport({ scale });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width);
    c.height = Math.round(vp.height);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, canvas: c, viewport: vp }).promise;
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
    pages.push({ blob, largeur: c.width, hauteur: c.height });
  }
  return pages;
}

// ---------- Excel ----------
const dec = new TextDecoder();
const lire = (fichiers, chemin) => (fichiers[chemin] ? dec.decode(fichiers[chemin]) : '');
const dossier = (chemin) => chemin.slice(0, chemin.lastIndexOf('/') + 1);
// Chemin cible d'une relation (relatif au fichier qui la déclare)
function resoudre(base, cible) {
  if (cible.startsWith('/')) return cible.slice(1);
  const parts = (dossier(base) + cible).split('/');
  const out = [];
  for (const p of parts) {
    if (p === '..') out.pop();
    else if (p !== '.') out.push(p);
  }
  return out.join('/');
}
function relations(fichiers, chemin) {
  const rels = `${dossier(chemin)}_rels/${chemin.slice(chemin.lastIndexOf('/') + 1)}.rels`;
  const xml = lire(fichiers, rels);
  const map = {};
  for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = m[0].match(/\bId="([^"]+)"/)?.[1];
    const cible = m[0].match(/\bTarget="([^"]+)"/)?.[1];
    if (id && cible) map[id] = resoudre(chemin, cible);
  }
  return map;
}
const lettresEnNumero = (ref) => Number(ref.replace(/^[A-Z]+/, '')) || 0;
const typeImage = (chemin) => (/\.png$/i.test(chemin) ? 'image/png' : /\.jpe?g$/i.test(chemin) ? 'image/jpeg' : /\.gif$/i.test(chemin) ? 'image/gif' : /\.webp$/i.test(chemin) ? 'image/webp' : /\.bmp$/i.test(chemin) ? 'image/bmp' : null);

// Photos de chaque feuille : { cheminFeuille: Map<numéro de ligne (1 = première), [chemins media]> }
function photosParFeuille(fichiers, feuilles) {
  const res = {};
  // Images WPS « DISPIMG » (xl/cellimages.xml)
  const wps = {};
  const cellXml = lire(fichiers, 'xl/cellimages.xml');
  if (cellXml) {
    const rels = relations(fichiers, 'xl/cellimages.xml');
    for (const m of cellXml.matchAll(/<(?:\w+:)?cellImage\b[\s\S]*?<\/(?:\w+:)?cellImage>/g)) {
      const nom = m[0].match(/\bname="([^"]+)"/)?.[1];
      const rid = m[0].match(/r:embed="([^"]+)"/)?.[1];
      if (nom && rid && rels[rid]) wps[nom] = rels[rid];
    }
  }
  // Images Excel 365 dans la cellule (xl/richData)
  const riche = [];
  const relsRiche = lire(fichiers, 'xl/richData/richValueRel.xml');
  if (relsRiche) {
    const rels = relations(fichiers, 'xl/richData/richValueRel.xml');
    const ids = [...relsRiche.matchAll(/<rel\b[^>]*r:id="([^"]+)"/g)].map((m) => rels[m[1]]);
    const rv = lire(fichiers, 'xl/richData/rdrichvalue.xml');
    for (const m of rv.matchAll(/<rv\b[\s\S]*?<\/rv>/g)) {
      const v = m[0].match(/<v[^>]*>(\d+)<\/v>/)?.[1];
      riche.push(v != null ? ids[Number(v)] : null);
    }
  }
  for (const feuille of feuilles) {
    const parLigne = new Map();
    const ajouter = (ligne, media) => {
      if (!media || !typeImage(media) || !fichiers[media]) return;
      if (!parLigne.has(ligne)) parLigne.set(ligne, []);
      if (!parLigne.get(ligne).includes(media)) parLigne.get(ligne).push(media);
    };
    const xml = lire(fichiers, feuille);
    // Cellules avec DISPIMG ou image 365 (attribut vm)
    for (const m of xml.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const ref = m[1].match(/\br="([A-Z]+\d+)"/)?.[1];
      if (!ref) continue;
      const ligne = lettresEnNumero(ref);
      const id = m[2].match(/DISPIMG\((?:&quot;|")([^"&]+)(?:&quot;|")/)?.[1];
      if (id) ajouter(ligne, wps[id]);
      const vm = m[1].match(/\bvm="(\d+)"/)?.[1];
      if (vm && riche.length) ajouter(ligne, riche[Number(vm) - 1]);
    }
    // Images posées sur la feuille (dessin)
    const relsFeuille = relations(fichiers, feuille);
    for (const rid of [...xml.matchAll(/<drawing\b[^>]*r:id="([^"]+)"/g)].map((x) => x[1])) {
      const dessin = relsFeuille[rid];
      if (!dessin) continue;
      const dxml = lire(fichiers, dessin);
      const drels = relations(fichiers, dessin);
      for (const a of dxml.matchAll(/<(?:\w+:)?(?:twoCellAnchor|oneCellAnchor)\b[\s\S]*?<\/(?:\w+:)?(?:twoCellAnchor|oneCellAnchor)>/g)) {
        const de = a[0].match(/<(?:\w+:)?from>[\s\S]*?<(?:\w+:)?row>(\d+)<\/(?:\w+:)?row>/)?.[1];
        const a2 = a[0].match(/<(?:\w+:)?to>[\s\S]*?<(?:\w+:)?row>(\d+)<\/(?:\w+:)?row>/)?.[1];
        const rid2 = a[0].match(/r:embed="([^"]+)"/)?.[1];
        if (de == null || !rid2) continue;
        // Ligne de l'image : celle de son coin haut-gauche (si elle déborde, la ligne du milieu)
        const r0 = Number(de);
        const r1 = a2 != null ? Number(a2) : r0;
        ajouter(Math.floor((r0 + r1) / 2) + 1, drels[rid2]);
      }
    }
    res[feuille] = parLigne;
  }
  return res;
}

// Excel → texte numéroté pour la lecture + photos par numéro « [ligne N] »
export async function lireExcel(fichier) {
  const [XLSX, { unzipSync }] = await Promise.all([import('xlsx'), import('fflate')]);
  const donnees = new Uint8Array(await fichier.arrayBuffer());
  const wb = XLSX.read(donnees, { type: 'array' });
  // Chemin de chaque feuille dans le zip (pour les photos)
  let fichiers = {};
  try {
    fichiers = unzipSync(donnees);
  } catch {
    fichiers = {};
  }
  const wbXml = lire(fichiers, 'xl/workbook.xml');
  const wbRels = relations(fichiers, 'xl/workbook.xml');
  const chemins = [...wbXml.matchAll(/<sheet\b[^>]*>/g)].map((m) => wbRels[m[0].match(/r:id="([^"]+)"/)?.[1]]);
  const photos = chemins.filter(Boolean).length ? photosParFeuille(fichiers, chemins.filter(Boolean)) : {};

  const lignes = [];
  const rangs = new Map(); // numéro global → [chemins media]
  let n = 0;
  wb.SheetNames.forEach((nom, i) => {
    const ws = wb.Sheets[nom];
    if (!ws || !ws['!ref']) return;
    const debut = XLSX.utils.decode_range(ws['!ref']).s.r;
    const tableau = XLSX.utils.sheet_to_json(ws, { header: 1, blankrows: true, defval: '', raw: false });
    const parLigne = photos[chemins[i]] || new Map();
    lignes.push(`--- Feuille « ${nom} » ---`);
    tableau.forEach((cellules, j) => {
      const numero = debut + j + 1;
      const texte = cellules
        .map((c) => String(c ?? '').replace(/\s+/g, ' ').trim())
        .filter((c) => c && !/^#NAME\?$|^=?_?x?l?f?n?\.?DISPIMG/i.test(c))
        .join(' | ');
      const medias = parLigne.get(numero) || [];
      if (!texte && !medias.length) return;
      n++;
      lignes.push(`[ligne ${n}] ${texte}${medias.length ? ' (photo)' : ''}`);
      if (medias.length) rangs.set(n, medias);
    });
  });
  const blobDe = (media) => new Blob([fichiers[media]], { type: typeImage(media) || 'image/png' });
  return { texte: lignes.join('\n'), photos: rangs, blobDe };
}
