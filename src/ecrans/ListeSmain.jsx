// Onglet « Liste Smain » (patron et Moussa) : listes de phares avant et feux arrière pris par Smain.
// Moussa télécharge la liste (photo, PDF, Excel) : elle est lue automatiquement, il vérifie, enregistre,
// et peut la partager. Vue « Tous les modèles » pour retrouver chaque modèle et son prix.
import { useEffect, useMemo, useRef, useState } from 'react';
import { appelFonction, supabase, urlPhoto } from '../lib/supabase.js';
import { changesEnCache, notreTaux, tauxEnCache } from '../lib/taux.js';
import { Champ, Feuille, PhotoGrande, Segments, Vide } from '../composants/ui.jsx';
import { compresserPhoto, normaliser, uid } from '../lib/outils.js';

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
const nomLigne = (l) => [l.marque, l.modele, l.annees].filter(Boolean).join(' ') || l.reference || 'Article';

export default function ListeSmain() {
  const [listes, setListes] = useState(null);
  const [erreur, setErreur] = useState('');
  const [vue, setVue] = useState('listes');
  const [cat, setCat] = useState('tous');
  const [recherche, setRecherche] = useState('');
  const [ouverte, setOuverte] = useState(null);
  const [nouvelle, setNouvelle] = useState(false);

  async function charger() {
    const { data, error } = await supabase.from('listes_smain').select('*').order('date', { ascending: false }).order('cree_le', { ascending: false });
    if (error) return setErreur(error.message);
    setErreur('');
    setListes(data || []);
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

const ligneVide = () => ({ id: uid(), categorie: 'avant', marque: '', modele: '', annees: '', cote: '', reference: '', description: '', qte: '1', prix_rmb: '', prix_eur: '' });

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
async function contenuALire(f) {
  if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '')) return { fichier: { b64: await enB64(f), type: 'application/pdf' } };
  if (estExcel(f)) {
    const XLSX = await import('xlsx');
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
    return { texte: wb.SheetNames.map((n) => `--- ${n} ---\n${XLSX.utils.sheet_to_csv(wb.Sheets[n])}`).join('\n\n') };
  }
  if (estTexte(f)) return { texte: await f.text() };
  const blob = await compresserPhoto(f, 2000, 0.85);
  return { fichier: { b64: await enB64(blob), type: 'image/jpeg' } };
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
    for (let i = 0; i < liste.length; i++) {
      const f = liste[i];
      setLecture(`Lecture de la liste ${liste.length > 1 ? `${i + 1}/${liste.length} ` : ''}…`);
      try {
        const [fic, contenu] = await Promise.all([envoyerFichier(f), contenuALire(f)]);
        setFichiers((x) => [...x, fic]);
        const d = await appelFonction('liste-smain', contenu);
        const res = d.resultat || {};
        if (res.date && /^\d{4}-\d{2}-\d{2}$/.test(res.date) && !l && i === 0) setDate(res.date);
        if (res.titre && !titre) setTitre(res.titre);
        const nouvelles = (res.lignes || []).map((x) => ({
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
        }));
        ajoutees += nouvelles.length;
        setLignes((ls) => [...ls, ...nouvelles]);
      } catch (e) {
        const m = e.message === 'CLE_MANQUANTE' || e.message === 'CLE_INVALIDE' ? 'La lecture automatique n’est pas configurée (clé Claude).' : e.message;
        setErreur(`${f.name || 'Fichier'} : ${m} Le fichier est gardé ; tu peux taper les lignes à la main.`);
      }
    }
    setLecture(ajoutees ? `${ajoutees} ligne${ajoutees > 1 ? 's' : ''} lue${ajoutees > 1 ? 's' : ''} : vérifie-les avant d’enregistrer.` : '');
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
        return { id: x.id, categorie: x.categorie, marque: x.marque.trim() || null, modele: x.modele.trim() || null, annees: x.annees.trim() || null, cote: x.cote || null, reference: x.reference.trim() || null, description: x.description.trim() || null, qte: n2(x.qte) ?? 1, prix_rmb: r, prix_eur: e };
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
  tete();
  for (const x of l.lignes || []) {
    if (y > 280) {
      doc.addPage();
      y = 15;
      tete();
    }
    const p = prix(x);
    const nom = ascii(`${x.categorie === 'arriere' ? 'AR' : 'AV'} ${nomLigne(x)}${x.cote ? ` ${COTES[x.cote] || ''}` : ''}${x.description ? ` - ${x.description}` : ''}`);
    doc.text(doc.splitTextToSize(nom, 83)[0], 10, y);
    doc.text(doc.splitTextToSize(ascii(x.reference), 43)[0] || '', 95, y);
    doc.text(fmt(n2(x.qte) ?? 1, 0), 140, y);
    doc.text(p.r != null ? ascii(fmt(p.r)) : '-', 155, y);
    doc.text(p.e != null ? ascii(fmt(p.e)) : '-', 180, y);
    y += 6;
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
    if (!window.confirm(`Supprimer la liste du ${dateFr(l.date)} (${(l.lignes || []).length} lignes) ?`)) return;
    const { error } = await supabase.from('listes_smain').delete().eq('id', l.id);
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
