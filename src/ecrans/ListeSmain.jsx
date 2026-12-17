// Onglet « Liste Smain » (patron et Moussa) : listes de phares avant et feux arrière pris par Smain.
// Moussa télécharge la liste (photo, PDF, Excel) : elle est lue automatiquement, il vérifie, enregistre,
// et peut la partager. Vue « Tous les modèles » pour retrouver chaque modèle et son prix.
import { useEffect, useMemo, useRef, useState } from 'react';
import { appelFonction, supabase, urlPhoto } from '../lib/supabase.js';
import { changesEnCache, notreTaux, tauxEnCache } from '../lib/taux.js';
import { Champ, Feuille, PhotoGrande, Segments, Vide } from '../composants/ui.jsx';
import { compresserPhoto, normaliser, uid } from '../lib/outils.js';
import { imagePourLecture, lireExcel, pagesPdf, rogner } from '../lib/smainFichier.js';
import Corbeille from '../composants/Corbeille.jsx';

const n2 = (v) => (v === '' || v == null || Number.isNaN(Number(String(v).replace(',', '.').replace(/\s/g, ''))) ? null : Math.round(Number(String(v).replace(',', '.').replace(/\s/g, '')) * 100) / 100);
const fmt = (v, dec = 2) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v || 0);
const yuan = (v) => `${fmt(v, Number.isInteger(Math.round((v || 0) * 100) / 100) ? 0 : 2)} ¥`;
const euro = (v) => `${fmt(v)} €`;
const aujourdhui = () => new Date().toISOString().slice(0, 10);
const dateFr = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR') : '');
const txt = (v) => (v == null ? '' : String(v));

const CATEGORIES = { avant: 'Phare avant', arriere: 'Feu arrière' };
const COTES = { '': '—', gauche: 'Gauche', droit: 'Droit', paire: 'Paire' };

function tauxEurYuan() {
  return notreTaux(changesEnCache())?.EUR?.taux || tauxEnCache()?.CNY || null;
}
// Prix unitaires ¥ et € : la monnaie manquante est calculée avec notre taux
function prix(l) {
  const t = tauxEurYuan();
  let r = n2(l.prix_rmb);
  let e = n2(l.prix_eur);
  if (r == null && e != null && t) r = e * t;
  if (e == null && r != null && t) e = r / t;
  return { r, e };
}
function totaux(lignes) {
  let qte = 0;
  let rmb = 0;
  let eur = 0;
  let avant = 0;
  let arriere = 0;
  let sansPrix = 0;
  for (const l of lignes || []) {
    const q = n2(l.qte) ?? 1;
    qte += q;
    if (l.categorie === 'arriere') arriere += q;
    else avant += q;
    const p = prix(l);
    if (p.r == null && p.e == null) sansPrix++;
    rmb += q * (p.r || 0);
    eur += q * (p.e || 0);
  }
  return { qte, rmb, eur, avant, arriere, sansPrix };
}
// Photo du phare d'une ligne : petite vignette, appui = en grand
function MiniPhoto({ chemin, taille = 56 }) {
  const [grand, setGrand] = useState(false);
  return (
    <>
      <span
        role="button"
        tabIndex={0}
        className="vignette"
        style={{ width: taille, height: taille, flex: 'none' }}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setGrand(true);
        }}
        onKeyDown={(e) => e.key === 'Enter' && setGrand(true)}
        aria-label="Agrandir la photo du phare"
      >
        <img src={urlPhoto(chemin)} alt="Phare" loading="lazy" />
      </span>
      {grand && (
        <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} role="presentation">
          <PhotoGrande url={urlPhoto(chemin)} onFermer={() => setGrand(false)} />
        </div>
      )}
    </>
  );
}

const nomLigne = (l) => [l.marque, l.modele, l.annees].filter(Boolean).join(' ') || l.reference || 'Article';

export default function ListeSmain() {
  const [listes, setListes] = useState(null);
  const [erreur, setErreur] = useState('');
  const [vue, setVue] = useState('listes');
  const [cat, setCat] = useState('tous');
  const [recherche, setRecherche] = useState('');
  const [ouverte, setOuverte] = useState(null);
  const [nouvelle, setNouvelle] = useState(false);
  // Corbeille : listes supprimées, qu'on peut remettre
  const [corbeille, setCorbeille] = useState([]);
  const [voirCorbeille, setVoirCorbeille] = useState(false);

  async function charger() {
    const { data, error } = await supabase.from('listes_smain').select('*').order('date', { ascending: false }).order('cree_le', { ascending: false });
    if (error) return setErreur(error.message);
    setErreur('');
    setListes((data || []).filter((x) => !x.supprimee_le));
    setCorbeille((data || []).filter((x) => x.supprimee_le).sort((a, b) => b.supprimee_le.localeCompare(a.supprimee_le)));
  }
  useEffect(() => {
    charger();
  }, []);

  const q = normaliser(recherche);
  const garde = (l) => (cat === 'tous' || (cat === 'arriere' ? l.categorie === 'arriere' : l.categorie !== 'arriere')) && (!q || normaliser([nomLigne(l), l.reference, l.description].join(' ')).includes(q));
  const modeles = useMemo(
    () =>
      (listes || [])
        .flatMap((x) => (x.lignes || []).map((l) => ({ ...l, liste: x })))
        .filter(garde)
        .sort((a, b) => nomLigne(a).localeCompare(nomLigne(b), 'fr') || (a.liste.date < b.liste.date ? 1 : -1)),
    [listes, cat, q]
  );
  const listesVues = (listes || []).filter((x) => (cat === 'tous' && !q) || (x.lignes || []).some(garde));
  const tout = totaux((listes || []).flatMap((x) => (x.lignes || []).filter(garde)));
  const l = ouverte && (listes || []).find((x) => x.id === ouverte);

  return (
    <>
      <div className="outils">
        <Segments
          valeur={vue}
          onChange={setVue}
          options={[
            ['listes', `Listes (${(listes || []).length})`],
            ['modeles', 'Tous les modèles']
          ]}
        />
        <Segments
          petit
          valeur={cat}
          onChange={setCat}
          options={[
            ['tous', 'Tout'],
            ['avant', 'Phares avant'],
            ['arriere', 'Feux arrière']
          ]}
        />
        <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher un modèle, une référence…" style={{ marginTop: 6 }} />
      </div>
      <main>
        {erreur && <div className="bandeau erreur">Chargement impossible : {erreur}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
          <button type="button" className="btn" style={{ height: 36, fontSize: 13 }} onClick={() => setVoirCorbeille(true)}>
            🗑️ Corbeille ({corbeille.length})
          </button>
        </div>
        {voirCorbeille && (
          <Corbeille
            items={corbeille}
            titre={(x) => `Liste du ${dateFr(x.date)}${x.titre ? ` · ${x.titre}` : ''}`}
            details={(x) => `${(x.lignes || []).length} ligne${(x.lignes || []).length > 1 ? 's' : ''}`}
            onRemettre={async (x) => {
              const { error } = await supabase.from('listes_smain').update({ supprimee_le: null, supprimee_par: null }).eq('id', x.id);
              if (error) return window.alert(`Impossible de remettre la liste : ${error.message}`);
              charger();
            }}
            onFermer={() => setVoirCorbeille(false)}
          />
        )}
        {listes && listes.length > 0 && (
          <div className="bloc" style={{ marginBottom: 10 }}>
            <div className="lab">
              {fmt(tout.qte, 0)} article{tout.qte > 1 ? 's' : ''} · {fmt(tout.avant, 0)} phare{tout.avant > 1 ? 's' : ''} avant · {fmt(tout.arriere, 0)} feu{tout.arriere > 1 ? 'x' : ''} arrière
            </div>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 20, fontWeight: 800 }}>
              <span>{yuan(tout.rmb)}</span>
              <span>{euro(tout.eur)}</span>
            </div>
          </div>
        )}

        {vue === 'listes' && (
          <div className="liste">
            {listesVues.map((x) => {
              const t = totaux(x.lignes);
              const image = (x.fichiers || []).find((f) => f.type === 'image');
              return (
                <button type="button" className="carte" key={x.id} onClick={() => setOuverte(x.id)} style={{ textAlign: 'left', width: '100%' }}>
                  {image && (
                    <div className="vignette" style={{ width: 64, height: 64 }}>
                      <img src={urlPhoto(image.chemin)} alt="Liste" loading="lazy" />
                    </div>
                  )}
                  <div className="corps">
                    <div className="titre">
                      {dateFr(x.date)}
                      {x.titre ? ` · ${x.titre}` : ''}
                    </div>
                    <div className="details">
                      {fmt(t.qte, 0)} article{t.qte > 1 ? 's' : ''} ({(x.lignes || []).length} ligne{(x.lignes || []).length > 1 ? 's' : ''})
                      {t.avant ? ` · ${fmt(t.avant, 0)} avant` : ''}
                      {t.arriere ? ` · ${fmt(t.arriere, 0)} arrière` : ''}
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>
                      {yuan(t.rmb)} · {euro(t.eur)}
                    </div>
                    {t.sansPrix > 0 && <div style={{ fontSize: 12, color: '#c92a2a' }}>{t.sansPrix} ligne(s) sans prix</div>}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {vue === 'modeles' && (
          <div className="liste" style={{ gap: 6 }}>
            {modeles.map((m, i) => {
              const p = prix(m);
              return (
                <button type="button" className="carte" key={`${m.liste.id}-${m.id || i}`} onClick={() => setOuverte(m.liste.id)} style={{ textAlign: 'left', width: '100%' }}>
                  {m.photo && <MiniPhoto chemin={m.photo} taille={64} />}
                  <div className="corps">
                    <div className="titre" style={{ fontSize: 15 }}>
                      {nomLigne(m)}
                      {m.cote ? ` · ${COTES[m.cote] || m.cote}` : ''}
                    </div>
                    <div style={{ fontSize: 13 }}>
                      {CATEGORIES[m.categorie] || 'Phare avant'}
                      {m.reference ? ` · Réf. ${m.reference}` : ''}
                      {m.description ? ` · ${m.description}` : ''}
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>
                      {fmt(n2(m.qte) ?? 1, 0)} × {p.r != null ? yuan(p.r) : '—'} · {p.e != null ? euro(p.e) : '—'}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--texte-2)' }}>
                      Liste du {dateFr(m.liste.date)}
                      {m.liste.titre ? ` · ${m.liste.titre}` : ''}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {listes && !listes.length && <Vide titre="Aucune liste Smain" texte="Appuie sur « + Nouvelle liste » et télécharge la liste (photo, PDF ou Excel) : elle est lue automatiquement." />}
        {listes && listes.length > 0 && vue === 'modeles' && !modeles.length && <div className="aide">Aucun modèle trouvé.</div>}
        {!listes && !erreur && <div className="aide">Chargement…</div>}
      </main>
      <div className="barre">
        <div className="barre-in">
          <button type="button" className="btn btn-rouge btn-plein" onClick={() => setNouvelle(true)}>
            + Nouvelle liste
          </button>
        </div>
      </div>
      {nouvelle && (
        <FicheListe
          onFermer={() => setNouvelle(false)}
          onEnregistre={async (id) => {
            setNouvelle(false);
            await charger();
            setOuverte(id);
          }}
        />
      )}
      {l && <DetailListe l={l} onFermer={() => setOuverte(null)} onChange={charger} />}
    </>
  );
}

const ligneVide = () => ({ id: uid(), categorie: 'avant', marque: '', modele: '', annees: '', cote: '', reference: '', description: '', qte: '1', prix_rmb: '', prix_eur: '', photo: '' });

// Fichier → contenu à lire : image réduite, PDF tel quel, Excel / CSV en texte
const enB64 = (blob) =>
  new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1]);
    r.onerror = ko;
    r.readAsDataURL(blob);
  });
const estExcel = (f) => /\.(xlsx|xls|ods)$/i.test(f.name || '') || /spreadsheet|excel/.test(f.type || '');
const estTexte = (f) => /\.(csv|txt)$/i.test(f.name || '') || /^text\//.test(f.type || '');
// Photo d'un phare (découpée ou tirée de l'Excel) → enregistrée, renvoie son chemin
async function envoyerPhoto(blob) {
  const petite = await compresserPhoto(blob, 900, 0.85);
  const chemin = `smain/photos/${new Date().toISOString().slice(0, 7)}/${uid()}.jpg`;
  const { error } = await supabase.storage.from('photos').upload(chemin, petite, { contentType: 'image/jpeg' });
  return error ? '' : chemin;
}

// Lit un fichier : renvoie { date, titre, lignes } avec la photo de chaque phare quand le fichier en a
async function lireFichier(f, avancer) {
  const vers = (x) => ({
    ...ligneVide(),
    categorie: x.categorie === 'arriere' ? 'arriere' : 'avant',
    marque: x.marque || '',
    modele: x.modele || '',
    annees: x.annees || '',
    cote: ['gauche', 'droit', 'paire'].includes(x.cote) ? x.cote : '',
    reference: x.reference || '',
    description: x.description || '',
    qte: txt(x.qte ?? 1),
    prix_rmb: txt(n2(x.prix_rmb)),
    prix_eur: txt(n2(x.prix_eur))
  });
  const res = { date: null, titre: null, lignes: [] };
  const garder = (r) => {
    if (!res.date && r.date) res.date = r.date;
    if (!res.titre && r.titre) res.titre = r.titre;
  };

  if (estExcel(f)) {
    const x = await lireExcel(f);
    const d = await appelFonction('liste-smain', { texte: x.texte });
    const r = d.resultat || {};
    garder(r);
    const lus = r.lignes || [];
    // Photos : d'après le numéro [ligne N] ; sinon, dans l'ordre si le nombre correspond
    const rangsPhotos = [...x.photos.keys()];
    const sansRang = lus.every((l) => !Number(l.rang));
    const pris = new Set();
    for (let i = 0; i < lus.length; i++) {
      const l = vers(lus[i]);
      let medias = Number(lus[i].rang) ? x.photos.get(Number(lus[i].rang)) : null;
      if (!medias && sansRang && rangsPhotos.length === lus.length) medias = x.photos.get(rangsPhotos[i]);
      const media = (medias || []).find((m) => !pris.has(m)) || (medias || [])[0];
      if (media) {
        pris.add(media);
        avancer(`Photos ${i + 1}/${lus.length}…`);
        l.photo = await envoyerPhoto(x.blobDe(media));
      }
      res.lignes.push(l);
    }
    return res;
  }
  if (estTexte(f)) {
    const d = await appelFonction('liste-smain', { texte: await f.text() });
    garder(d.resultat || {});
    res.lignes = (d.resultat?.lignes || []).map(vers);
    return res;
  }
  // PDF (page par page) ou image : lecture + découpe de la photo de chaque phare
  const estPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '');
  const images = estPdf ? await pagesPdf(f) : [await imagePourLecture(f)];
  for (let p = 0; p < images.length; p++) {
    const im = images[p];
    if (images.length > 1) avancer(`Lecture page ${p + 1}/${images.length}…`);
    const d = await appelFonction('liste-smain', { fichier: { b64: await enB64(im.blob), type: 'image/jpeg' }, largeur: im.largeur, hauteur: im.hauteur });
    const r = d.resultat || {};
    garder(r);
    for (const x of r.lignes || []) {
      const l = vers(x);
      if (x.photo) {
        const morceau = await rogner(im.blob, x.photo, im.largeur, im.hauteur).catch(() => null);
        if (morceau) l.photo = await envoyerPhoto(morceau);
      }
      res.lignes.push(l);
    }
  }
  return res;
}

// Fichier d'origine gardé avec la liste (photo réduite, PDF / Excel tels quels)
async function envoyerFichier(f) {
  const image = !/pdf/i.test(f.type || '') && !estExcel(f) && !estTexte(f) && /^image\//.test(f.type || 'image/');
  const blob = image ? await compresserPhoto(f, 2000, 0.85) : f;
  const ext = image ? 'jpg' : (f.name || '').split('.').pop()?.toLowerCase() || 'bin';
  const chemin = `smain/${new Date().toISOString().slice(0, 7)}/${uid()}.${ext}`;
  const { error } = await supabase.storage.from('photos').upload(chemin, blob, { contentType: image ? 'image/jpeg' : f.type || 'application/octet-stream' });
  if (error) throw new Error(error.message);
  return { chemin, type: image ? 'image' : ext === 'pdf' ? 'pdf' : 'fichier', nom: f.name || '' };
}

function FicheListe({ l, onFermer, onEnregistre }) {
  const [date, setDate] = useState(l?.date || aujourdhui());
  const [titre, setTitre] = useState(l?.titre || '');
  const [note, setNote] = useState(l?.note || '');
  const [fichiers, setFichiers] = useState(l?.fichiers || []);
  const [lignes, setLignes] = useState(() => (l?.lignes || []).map((x) => ({ ...ligneVide(), ...Object.fromEntries(Object.entries(x).map(([k, v]) => [k, ['qte', 'prix_rmb', 'prix_eur'].includes(k) ? txt(v) : v ?? ''])) })));
  const [lecture, setLecture] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');
  const ref = useRef(null);

  const maj = (id, champs) => setLignes((ls) => ls.map((x) => (x.id === id ? { ...x, ...champs } : x)));

  async function telecharger(liste) {
    setErreur('');
    let ajoutees = 0;
    let photos = 0;
    for (let i = 0; i < liste.length; i++) {
      const f = liste[i];
      const nom = liste.length > 1 ? `${i + 1}/${liste.length} ` : '';
      setLecture(`Lecture de la liste ${nom}…`);
      try {
        const [fic, res] = await Promise.all([envoyerFichier(f), lireFichier(f, (m) => setLecture(`Lecture de la liste ${nom}: ${m}`))]);
        setFichiers((x) => [...x, fic]);
        if (res.date && /^\d{4}-\d{2}-\d{2}$/.test(res.date) && !l && i === 0) setDate(res.date);
        if (res.titre) setTitre((t) => t || res.titre);
        ajoutees += res.lignes.length;
        photos += res.lignes.filter((x) => x.photo).length;
        setLignes((ls) => [...ls, ...res.lignes]);
      } catch (e) {
        const m = e.message === 'CLE_MANQUANTE' || e.message === 'CLE_INVALIDE' ? 'La lecture automatique n’est pas configurée (clé Claude).' : e.message;
        setErreur(`${f.name || 'Fichier'} : ${m} Le fichier est gardé ; tu peux taper les lignes à la main.`);
      }
    }
    setLecture(
      ajoutees
        ? `${ajoutees} ligne${ajoutees > 1 ? 's' : ''} lue${ajoutees > 1 ? 's' : ''}, ${photos} photo${photos > 1 ? 's' : ''} de phare récupérée${photos > 1 ? 's' : ''} : vérifie avant d’enregistrer.`
        : ''
    );
  }

  async function enregistrer() {
    if (!lignes.length && !fichiers.length) return setErreur('Télécharge la liste ou ajoute au moins une ligne.');
    setOccupe(true);
    const t = tauxEurYuan();
    const ligne = {
      date: date || aujourdhui(),
      titre: titre.trim() || null,
      note: note.trim() || null,
      fichiers,
      lignes: lignes.map((x) => {
        let r = n2(x.prix_rmb);
        let e = n2(x.prix_eur);
        // La monnaie manquante est enregistrée avec le taux du jour
        if (r == null && e != null && t) r = Math.round(e * t * 100) / 100;
        if (e == null && r != null && t) e = Math.round((r / t) * 100) / 100;
        return { id: x.id, categorie: x.categorie, marque: x.marque.trim() || null, modele: x.modele.trim() || null, annees: x.annees.trim() || null, cote: x.cote || null, reference: x.reference.trim() || null, description: x.description.trim() || null, qte: n2(x.qte) ?? 1, prix_rmb: r, prix_eur: e, photo: x.photo || null };
      })
    };
    const res = l ? await supabase.from('listes_smain').update(ligne).eq('id', l.id).select().single() : await supabase.from('listes_smain').insert(ligne).select().single();
    setOccupe(false);
    if (res.error) return setErreur(`Enregistrement impossible : ${res.error.message}`);
    onEnregistre(res.data.id);
  }

  const t = totaux(lignes);
  return (
    <Feuille
      titre={l ? 'Modifier la liste' : 'Nouvelle liste Smain'}
      onFermer={onFermer}
      pied={
        <button type="button" className="btn btn-rouge btn-plein" onClick={enregistrer} disabled={occupe || !!lecture.startsWith('Lecture')}>
          {occupe ? 'Enregistrement…' : `Enregistrer (${lignes.length} ligne${lignes.length > 1 ? 's' : ''})`}
        </button>
      }
    >
      <button type="button" className="btn btn-rouge" style={{ width: '100%', marginBottom: 6 }} onClick={() => ref.current?.click()} disabled={lecture.startsWith('Lecture')}>
        {lecture.startsWith('Lecture') ? lecture : '⬆️ Télécharger la liste (photo, PDF, Excel)'}
      </button>
      <input
        ref={ref}
        type="file"
        multiple
        accept="image/*,application/pdf,.pdf,.xlsx,.xls,.ods,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        hidden
        onChange={(e) => {
          const f = [...(e.target.files || [])];
          e.target.value = '';
          if (f.length) telecharger(f);
        }}
      />
      <div className="aide">La liste est lue automatiquement (phares avant et feux arrière, quantités, prix). Tu peux envoyer plusieurs photos ou fichiers.</div>
      {lecture && !lecture.startsWith('Lecture') && <div className="bandeau">{lecture}</div>}
      {erreur && <div className="bandeau erreur">{erreur}</div>}
      {fichiers.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '6px 0' }}>
          {fichiers.map((f) => (
            <div key={f.chemin} className="pastille" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              {f.type === 'image' ? '🖼️' : f.type === 'pdf' ? '📄' : '📊'} {f.nom || f.type}
              <button type="button" onClick={() => setFichiers((x) => x.filter((y) => y.chemin !== f.chemin))} aria-label="Retirer le fichier" style={{ border: 'none', background: 'none', color: '#c92a2a', fontWeight: 800 }}>
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="deux">
        <Champ label="Date de la liste">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Champ>
        <Champ label="Titre (facultatif)">
          <input value={titre} onChange={(e) => setTitre(e.target.value)} />
        </Champ>
      </div>

      <div className="lab">Lignes ({lignes.length})</div>
      {lignes.map((x, i) => (
        <div className="bloc" key={x.id} style={{ marginBottom: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700, gap: 6 }}>
            <span>{i + 1}.</span>
            {x.photo && <MiniPhoto chemin={x.photo} />}
            <select value={x.categorie} onChange={(e) => maj(x.id, { categorie: e.target.value })} style={{ flex: 1 }}>
              {Object.entries(CATEGORIES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-danger" style={{ padding: '0 10px', height: 32, fontSize: 13 }} onClick={() => setLignes((ls) => ls.filter((y) => y.id !== x.id))}>
              Retirer
            </button>
          </div>
          <div className="deux">
            <Champ label="Marque">
              <input value={x.marque} onChange={(e) => maj(x.id, { marque: e.target.value })} />
            </Champ>
            <Champ label="Modèle">
              <input value={x.modele} onChange={(e) => maj(x.id, { modele: e.target.value })} />
            </Champ>
          </div>
          <div className="deux">
            <Champ label="Années">
              <input value={x.annees} onChange={(e) => maj(x.id, { annees: e.target.value })} />
            </Champ>
            <Champ label="Côté">
              <select value={x.cote} onChange={(e) => maj(x.id, { cote: e.target.value })}>
                {Object.entries(COTES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Champ>
          </div>
          <Champ label="Référence">
            <input value={x.reference} onChange={(e) => maj(x.id, { reference: e.target.value })} />
          </Champ>
          {x.photo && (
            <button type="button" className="lien-btn" style={{ fontSize: 13, marginBottom: 6 }} onClick={() => maj(x.id, { photo: '' })}>
              Retirer la photo de cette ligne
            </button>
          )}
          <Champ label="Précisions (LED, xénon…)">
            <input value={x.description} onChange={(e) => maj(x.id, { description: e.target.value })} />
          </Champ>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
            <Champ label="Quantité">
              <input inputMode="numeric" value={x.qte} onChange={(e) => maj(x.id, { qte: e.target.value })} />
            </Champ>
            <Champ label="Prix ¥ (pièce)">
              <input inputMode="decimal" value={x.prix_rmb} onChange={(e) => maj(x.id, { prix_rmb: e.target.value })} placeholder="0" />
            </Champ>
            <Champ label="Prix € (pièce)">
              <input inputMode="decimal" value={x.prix_eur} onChange={(e) => maj(x.id, { prix_eur: e.target.value })} placeholder="auto" />
            </Champ>
          </div>
        </div>
      ))}
      <button type="button" className="btn" style={{ width: '100%', marginBottom: 10 }} onClick={() => setLignes((ls) => [...ls, ligneVide()])}>
        + Ajouter une ligne à la main
      </button>

      <div className="bloc" style={{ marginBottom: 10 }}>
        <div className="lab" style={{ marginTop: 0 }}>
          Total : {fmt(t.qte, 0)} article{t.qte > 1 ? 's' : ''} ({fmt(t.avant, 0)} avant · {fmt(t.arriere, 0)} arrière)
        </div>
        <div style={{ fontSize: 18, fontWeight: 800 }}>
          {yuan(t.rmb)} · {euro(t.eur)}
        </div>
        <div className="aide" style={{ marginBottom: 0 }}>
          Le prix vide (¥ ou €) est calculé avec notre taux du jour.{t.sansPrix ? ` ${t.sansPrix} ligne(s) sans prix.` : ''}
        </div>
      </div>
      <Champ label="Note (facultatif)">
        <input value={note} onChange={(e) => setNote(e.target.value)} />
      </Champ>
    </Feuille>
  );
}

// PDF de la liste à partager (texte simple : RMB et EUR, lisibles partout)
async function pdfListe(l) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const t = totaux(l.lignes);
  const ascii = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '');
  let y = 15;
  doc.setFontSize(16);
  doc.text(ascii(`Liste Smain - ${dateFr(l.date)}${l.titre ? ` - ${l.titre}` : ''}`), 10, y);
  y += 8;
  doc.setFontSize(10);
  doc.text(ascii(`${fmt(t.qte, 0)} articles (${fmt(t.avant, 0)} phares avant, ${fmt(t.arriere, 0)} feux arriere) - Total ${fmt(t.rmb)} RMB / ${fmt(t.eur)} EUR`), 10, y);
  y += 8;
  doc.setFont(undefined, 'bold');
  const tete = () => {
    doc.setFont(undefined, 'bold');
    doc.text('Article', 10, y);
    doc.text('Ref.', 95, y);
    doc.text('Qte', 140, y);
    doc.text('RMB', 155, y);
    doc.text('EUR', 180, y);
    doc.setFont(undefined, 'normal');
    y += 6;
  };
  // Photos des phares (si la liste en a) : petite vignette au début de la ligne
  const avecPhotos = (l.lignes || []).some((x) => x.photo);
  const images = {};
  if (avecPhotos) {
    await Promise.all(
      (l.lignes || [])
        .filter((x) => x.photo)
        .map(async (x) => {
          try {
            const b = await (await fetch(urlPhoto(x.photo))).blob();
            images[x.photo] = await new Promise((ok) => {
              const r = new FileReader();
              r.onload = () => ok(r.result);
              r.readAsDataURL(b);
            });
          } catch {
            /* photo indisponible */
          }
        })
    );
  }
  const dx = avecPhotos ? 16 : 0; // place de la vignette
  const haut = avecPhotos ? 16 : 6;
  tete();
  for (const x of l.lignes || []) {
    if (y + haut > 290) {
      doc.addPage();
      y = 15;
      tete();
    }
    const p = prix(x);
    if (images[x.photo]) {
      try {
        doc.addImage(images[x.photo], 'JPEG', 10, y - 4, 14, 14);
      } catch {
        /* image illisible */
      }
    }
    const ty = avecPhotos ? y + 3 : y;
    const nom = ascii(`${x.categorie === 'arriere' ? 'AR' : 'AV'} ${nomLigne(x)}${x.cote ? ` ${COTES[x.cote] || ''}` : ''}${x.description ? ` - ${x.description}` : ''}`);
    doc.text(doc.splitTextToSize(nom, 83 - dx)[0], 10 + dx, ty);
    doc.text(doc.splitTextToSize(ascii(x.reference), 43)[0] || '', 95, ty);
    doc.text(fmt(n2(x.qte) ?? 1, 0), 140, ty);
    doc.text(p.r != null ? ascii(fmt(p.r)) : '-', 155, ty);
    doc.text(p.e != null ? ascii(fmt(p.e)) : '-', 180, ty);
    y += haut;
  }
  return new File([doc.output('blob')], `Liste-Smain-${l.date}.pdf`, { type: 'application/pdf' });
}

function DetailListe({ l, onFermer, onChange }) {
  const [modifier, setModifier] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [partage, setPartage] = useState(false);
  const t = totaux(l.lignes);
  const images = (l.fichiers || []).filter((f) => f.type === 'image');

  async function partager() {
    setPartage(true);
    try {
      const pdf = await pdfListe(l);
      const texte = `Liste Smain du ${dateFr(l.date)}${l.titre ? ` · ${l.titre}` : ''} : ${fmt(t.qte, 0)} articles · ${yuan(t.rmb)} · ${euro(t.eur)}`;
      if (navigator.canShare?.({ files: [pdf] })) await navigator.share({ files: [pdf], title: `Liste Smain ${dateFr(l.date)}`, text: texte });
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(pdf);
        a.download = pdf.name;
        a.click();
      }
    } catch (e) {
      if (e?.name !== 'AbortError') window.alert(`Partage impossible : ${e.message}`);
    } finally {
      setPartage(false);
    }
  }
  async function supprimer() {
    if (!window.confirm(`Mettre la liste du ${dateFr(l.date)} (${(l.lignes || []).length} lignes) à la corbeille ? Tu pourras la remettre si c’est une erreur.`)) return;
    const { data: s } = await supabase.auth.getSession();
    const { error } = await supabase
      .from('listes_smain')
      .update({ supprimee_le: new Date().toISOString(), supprimee_par: s?.session?.user?.id || null })
      .eq('id', l.id);
    if (error) return window.alert(`Suppression impossible : ${error.message}`);
    onFermer();
    onChange();
  }

  if (modifier)
    return (
      <FicheListe
        l={l}
        onFermer={() => setModifier(false)}
        onEnregistre={async () => {
          setModifier(false);
          await onChange();
        }}
      />
    );

  return (
    <Feuille titre={`Liste Smain du ${dateFr(l.date)}`} onFermer={onFermer}>
      {l.titre && <div className="details">{l.titre}</div>}
      {l.note && <div className="aide">{l.note}</div>}
      <div className="bloc" style={{ margin: '8px 0' }}>
        <div className="lab" style={{ marginTop: 0 }}>
          {fmt(t.qte, 0)} article{t.qte > 1 ? 's' : ''} · {fmt(t.avant, 0)} phare{t.avant > 1 ? 's' : ''} avant · {fmt(t.arriere, 0)} feu{t.arriere > 1 ? 'x' : ''} arrière
        </div>
        <div style={{ fontSize: 20, fontWeight: 800 }}>
          {yuan(t.rmb)} · {euro(t.eur)}
        </div>
        {t.sansPrix > 0 && <div style={{ fontSize: 12, color: '#c92a2a' }}>{t.sansPrix} ligne(s) sans prix</div>}
      </div>
      <button type="button" className="btn btn-rouge" style={{ width: '100%', marginBottom: 10 }} onClick={partager} disabled={partage}>
        {partage ? 'Préparation…' : '📤 Partager la liste (PDF)'}
      </button>

      {(l.fichiers || []).length > 0 && (
        <>
          <div className="lab">Liste d’origine</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
            {images.map((f, i) => (
              <button key={f.chemin} type="button" className="vignette" style={{ width: 84, height: 84 }} onClick={() => setPhoto(i)} aria-label="Agrandir">
                <img src={urlPhoto(f.chemin)} alt="Liste" loading="lazy" />
              </button>
            ))}
            {(l.fichiers || [])
              .filter((f) => f.type !== 'image')
              .map((f) => (
                <a key={f.chemin} className="pastille" href={urlPhoto(f.chemin)} target="_blank" rel="noreferrer">
                  {f.type === 'pdf' ? '📄' : '📊'} {f.nom || 'Fichier'}
                </a>
              ))}
          </div>
        </>
      )}

      <div className="lab">Articles ({(l.lignes || []).length})</div>
      <div className="liste" style={{ gap: 6 }}>
        {(l.lignes || []).map((x, i) => {
          const p = prix(x);
          return (
            <div key={x.id || i} className="carte">
              {x.photo && <MiniPhoto chemin={x.photo} taille={64} />}
              <div className="corps">
                <div className="titre" style={{ fontSize: 15 }}>
                  {nomLigne(x)}
                  {x.cote ? ` · ${COTES[x.cote] || x.cote}` : ''}
                </div>
                <div style={{ fontSize: 13 }}>
                  {CATEGORIES[x.categorie] || 'Phare avant'}
                  {x.reference ? ` · Réf. ${x.reference}` : ''}
                  {x.description ? ` · ${x.description}` : ''}
                </div>
                <div style={{ fontSize: 14, fontWeight: 700 }}>
                  {fmt(n2(x.qte) ?? 1, 0)} × {p.r != null ? yuan(p.r) : '—'} · {p.e != null ? euro(p.e) : '—'}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="deux" style={{ marginTop: 14 }}>
        <button type="button" className="btn" onClick={() => setModifier(true)}>
          Modifier la liste
        </button>
        <button type="button" className="btn btn-danger" onClick={supprimer}>
          Supprimer
        </button>
      </div>
      {photo != null && <PhotoGrande chemins={images.map((f) => urlPhoto(f.chemin))} depart={photo} onFermer={() => setPhoto(null)} />}
    </Feuille>
  );
}
