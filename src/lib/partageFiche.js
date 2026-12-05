// Transfert d'une fiche fournisseur : texte + fiche en PDF (dessinée sur un canvas, chinois compris)
// + fichiers du catalogue, envoyés par le menu « Partager » du téléphone (WhatsApp, WeChat, Mail…).
import { srcPhoto } from './donnees.jsx';

const nettoyerNom = (t) => String(t || 'fichier').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120);

export const typeMime = (nom) => {
  const n = String(nom || '').toLowerCase();
  if (n.endsWith('.xlsx')) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (n.endsWith('.xls')) return 'application/vnd.ms-excel';
  if (/\.(jpe?g)$/.test(n)) return 'image/jpeg';
  if (n.endsWith('.png')) return 'image/png';
  return 'application/pdf';
};

// Nom du fichier partagé (avec la bonne extension)
export function nomFichierCatalogue(x, i) {
  const base = nettoyerNom(x.nom || (x.type === 'pdf' ? `Catalogue ${i + 1}.pdf` : `Catalogue page ${i + 1}.jpg`));
  if (/\.(pdf|xlsx?|jpe?g|png)$/i.test(base)) return base;
  return `${base}${x.type === 'pdf' ? '.pdf' : '.jpg'}`;
}

// Lignes de la fiche (libellé, valeur), dans l'ordre d'affichage
export function lignesFiche(f) {
  return [
    ['Nom en chinois', f.nom_chinois],
    ['Contact', f.contact_nom],
    ['Téléphone', f.telephone],
    ['WhatsApp', f.whatsapp],
    ['WeChat', f.wechat],
    ['E-mail', f.email],
    ['Site web', f.site_web],
    ['Adresse', [f.adresse, f.ville].filter(Boolean).join(', ')],
    ['Adresse en chinois', f.adresse_chinois],
    ['Marques', (f.marques || []).join(', ')],
    ['Catégories', (f.categories || []).join(', ')],
    ["Ce qu'ils vendent", f.produits],
    ['Salon', f.salon],
    ['Catalogue en ligne', f.catalogue_lien]
  ].filter(([, v]) => v && String(v).trim());
}

export function texteFiche(f, nomsJoints = []) {
  const l = [`Fournisseur : ${f.nom}`, ...lignesFiche(f).map(([a, b]) => `${a} : ${b}`)];
  if (nomsJoints.length) l.push('', 'Fichiers joints :', ...nomsJoints.map((n) => `- ${n}`));
  return l.join('\n');
}

async function chargerImage(chemin) {
  try {
    const b = await (await fetch(srcPhoto(chemin))).blob();
    return await createImageBitmap(b);
  } catch {
    return null;
  }
}

// ---------- Fiche en PDF ----------
const L = 1240; // A4 à 150 dpi
const H = 1754;
const M = 80;
const POLICE = '-apple-system, "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif';

// Coupe un texte à la largeur (mots, et caractère par caractère pour le chinois ou les mots trop longs)
function couper(ctx, texte, largeur) {
  const lignes = [];
  for (const para of String(texte).split('\n')) {
    let ligne = '';
    const morceaux = para.match(/[⺀-鿿豈-﫿＀-￯]|[^\s⺀-鿿豈-﫿＀-￯]+|\s+/g) || [''];
    for (const m of morceaux) {
      const essai = ligne + m;
      if (ctx.measureText(essai).width <= largeur) {
        ligne = essai;
        continue;
      }
      if (ligne.trim()) lignes.push(ligne.trimEnd());
      ligne = m.trimStart();
      while (ctx.measureText(ligne).width > largeur && ligne.length > 1) {
        let n = ligne.length - 1;
        while (n > 1 && ctx.measureText(ligne.slice(0, n)).width > largeur) n--;
        lignes.push(ligne.slice(0, n));
        ligne = ligne.slice(n);
      }
    }
    lignes.push(ligne.trimEnd());
  }
  return lignes;
}

function nouvellePage() {
  const c = document.createElement('canvas');
  c.width = L;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, L, H);
  ctx.textBaseline = 'top';
  return { c, ctx };
}

const enJpeg = (c) => new Promise((ok) => c.toBlob((b) => ok(b), 'image/jpeg', 0.85));

export async function fichePdf(f, nomsJoints = []) {
  const pages = [];
  let { c, ctx } = nouvellePage();
  let y = M;
  const suite = async (h) => {
    if (y + h <= H - M) return;
    pages.push(await enJpeg(c));
    ({ c, ctx } = nouvellePage());
    y = M;
  };

  // Titre
  ctx.fillStyle = '#c8102e';
  ctx.fillRect(M, y, L - 2 * M, 8);
  y += 30;
  ctx.fillStyle = '#111';
  ctx.font = `700 46px ${POLICE}`;
  for (const l of couper(ctx, f.nom || 'Fournisseur', L - 2 * M)) {
    ctx.fillText(l, M, y);
    y += 58;
  }
  y += 16;

  // Infos
  for (const [lib, val] of lignesFiche(f)) {
    ctx.font = `600 24px ${POLICE}`;
    const lv = (() => {
      ctx.font = `400 32px ${POLICE}`;
      return couper(ctx, val, L - 2 * M);
    })();
    await suite(34 + lv.length * 42 + 18);
    ctx.fillStyle = '#777';
    ctx.font = `600 24px ${POLICE}`;
    ctx.fillText(lib.toUpperCase(), M, y);
    y += 34;
    ctx.fillStyle = '#111';
    ctx.font = `400 32px ${POLICE}`;
    for (const l of lv) {
      ctx.fillText(l, M, y);
      y += 42;
    }
    y += 18;
  }

  if (nomsJoints.length) {
    ctx.font = `400 28px ${POLICE}`;
    const lv = nomsJoints.flatMap((n) => couper(ctx, `• ${n}`, L - 2 * M));
    await suite(34 + lv.length * 38 + 18);
    ctx.fillStyle = '#777';
    ctx.font = `600 24px ${POLICE}`;
    ctx.fillText('FICHIERS JOINTS', M, y);
    y += 34;
    ctx.fillStyle = '#111';
    ctx.font = `400 28px ${POLICE}`;
    for (const l of lv) {
      ctx.fillText(l, M, y);
      y += 38;
    }
    y += 18;
  }

  // Photos : stand, carte(s) de visite, QR WeChat / WhatsApp
  const images = [
    ...(f.photos || []).slice(0, 1).map((ch) => ['Stand', ch]),
    ...(f.carte_visite || []).map((ch) => ['Carte de visite', ch]),
    ...(f.wechat_qr ? [['QR WeChat', f.wechat_qr]] : []),
    ...(f.whatsapp_qr ? [['QR WhatsApp', f.whatsapp_qr]] : [])
  ];
  for (const [lib, ch] of images) {
    const img = await chargerImage(ch);
    if (!img) continue;
    const qr = lib.startsWith('QR');
    const maxL = qr ? 420 : L - 2 * M;
    const maxH = qr ? 420 : 700;
    const r = Math.min(maxL / img.width, maxH / img.height, 2);
    const w = Math.round(img.width * r);
    const h = Math.round(img.height * r);
    await suite(34 + h + 24);
    ctx.fillStyle = '#777';
    ctx.font = `600 24px ${POLICE}`;
    ctx.fillText(lib.toUpperCase(), M, y);
    y += 34;
    ctx.drawImage(img, M, y, w, h);
    y += h + 24;
  }

  ctx.fillStyle = '#999';
  ctx.font = `400 20px ${POLICE}`;
  ctx.fillText(`Fiche du ${new Date().toLocaleDateString('fr-FR')}`, M, H - M + 20);
  pages.push(await enJpeg(c));

  const pdf = await jpegsEnPdf(pages);
  return new File([pdf], `Fiche ${nettoyerNom(f.nom)}.pdf`, { type: 'application/pdf' });
}

// PDF minimal : une image JPEG pleine page par page (A4)
async function jpegsEnPdf(blobs) {
  const enc = new TextEncoder();
  const morceaux = [];
  const decalages = [];
  let taille = 0;
  const ecrire = (x) => {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    morceaux.push(b);
    taille += b.length;
  };
  const objet = (n, corps) => {
    decalages[n] = taille;
    ecrire(`${n} 0 obj\n`);
    for (const p of corps) ecrire(p);
    ecrire('\nendobj\n');
  };
  const n = blobs.length;
  // 1 = catalogue, 2 = pages, puis pour chaque page : page, contenu, image
  const idPage = (i) => 3 + i * 3;
  ecrire('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  objet(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
  objet(2, [`<< /Type /Pages /Kids [${Array.from({ length: n }, (_, i) => `${idPage(i)} 0 R`).join(' ')}] /Count ${n} >>`]);
  for (let i = 0; i < n; i++) {
    const p = idPage(i);
    const jpeg = new Uint8Array(await blobs[i].arrayBuffer());
    const flux = 'q 595.28 0 0 841.89 0 0 cm /Im0 Do Q';
    objet(p, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`]);
    objet(p + 1, [`<< /Length ${flux.length} >>\nstream\n${flux}\nendstream`]);
    objet(p + 2, [`<< /Type /XObject /Subtype /Image /Width ${L} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream']);
  }
  const total = 3 + n * 3;
  const xref = taille;
  ecrire(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) ecrire(`${String(decalages[i]).padStart(10, '0')} 00000 n \n`);
  ecrire(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(morceaux, { type: 'application/pdf' });
}

// Télécharge les fichiers du catalogue choisis
export async function fichiersCatalogue(liste, onAvance) {
  const res = [];
  for (const [k, { x, i }] of liste.entries()) {
    onAvance?.(k + 1, liste.length);
    const b = await (await fetch(srcPhoto(x.chemin))).blob();
    const nom = nomFichierCatalogue(x, i);
    res.push(new File([b], nom, { type: typeMime(nom) }));
  }
  return res;
}
