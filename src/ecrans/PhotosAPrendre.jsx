// Dropshipping › Photos à prendre
// Le patron demande à Moussa de photographier un phare : photos d'exemple + description (quel phare, quelles vues).
// Moussa ajoute ses photos (bonne qualité, pour le site), puis prévient le patron, qui les enregistre dans son téléphone.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDonnees } from '../lib/donnees.jsx';
import { appelFonction, supabase, urlPhoto } from '../lib/supabase.js';
import { compresserPhoto, dateCourte, libelleCote, normaliser, uid } from '../lib/outils.js';
import { BarreFiltres, Champ, Feuille, Icone, LienRef, PhotoGrande, Segments, Vide, Vignette, useFiltres } from '../composants/ui.jsx';
import { trierParModele } from './Base.jsx';

// Nom lisible d'une demande (notifications, titres)
const nomDemande = (x) =>
  [[x.marque, x.modele].filter(Boolean).join(' '), x.type_eclairage, x.cote ? libelleCote(x.cote) : ''].filter(Boolean).join(' · ') || x.vehicule || 'Phare';

const CONSIGNES =
  "Photos à prendre (bien nettes, bonne lumière, fond clair, sans filigrane) :\n• face avant\n• arrière\n• vue de côté\n• l'étiquette avec la référence (bien lisible)\n• la prise (fiche) bien de face, avec tous les contacts visibles\n\nRegarde les photos d'exemple pour être sûr que c'est le bon modèle. Vérifie la référence sur l'étiquette avant de photographier.";

function descriptionAuto(p) {
  return [
    `Phare avant ${p.cote === 'gauche' ? 'GAUCHE' : 'DROIT'}, ${p.marque} ${p.modele}, ${p.annees}.`,
    p.type_eclairage ? `Éclairage : ${p.type_eclairage}${p.option ? ` (option ${p.marque} ${p.option})` : ''}.` : '',
    p.ref ? `Réf. sur le phare : ${p.ref}` : '',
    p.ref_catalogue ? `Réf. catalogue ${p.marque} : ${p.ref_catalogue}` : '',
    ...(p.notes || []),
    '',
    CONSIGNES
  ]
    .filter((l, i, t) => l || (i > 0 && t[i - 1]))
    .join('\n');
}

const mois = () => new Date().toISOString().slice(0, 7);

// Envoie des photos tout de suite (pas de file d'attente) ; renvoie leurs chemins.
// Un PDF devient une photo par page (ex. fiche phare France Bumper).
const estPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '');
async function envoyerPhotos(fichiers, dossier, max, qualite, onAvance) {
  const blobs = [];
  for (const f of fichiers) {
    if (estPdf(f)) {
      onAvance?.('Lecture du PDF…');
      const { pagesPdf } = await import('../lib/smainFichier.js');
      for (const pg of await pagesPdf(f, 30)) blobs.push(pg.blob);
    } else blobs.push(f);
  }
  const chemins = [];
  let i = 0;
  for (const b of blobs) {
    onAvance?.(`Envoi ${++i}/${blobs.length}…`);
    const blob = b instanceof File ? await compresserPhoto(b, max, qualite) : b;
    let chemin;
    let error = null;
    for (let essai = 0; essai < 4; essai++) {
      chemin = `${dossier}/${mois()}/${uid()}.jpg`;
      ({ error } = await supabase.storage.from('photos').upload(chemin, blob, { contentType: 'image/jpeg' }));
      if (!error) break;
      await new Promise((ok) => setTimeout(ok, 2000 * (essai + 1)));
    }
    if (error) throw error;
    chemins.push(chemin);
  }
  return chemins;
}

// Bouton « ajouter des photos » : appareil photo ou galerie, plusieurs d'un coup
function AjouterPhotos({ libelle, onFichiers, occupe }) {
  const ref = useRef(null);
  return (
    <>
      <button type="button" className="bouton-photo" onClick={() => ref.current?.click()} disabled={!!occupe} style={{ width: '100%' }}>
        <Icone.photo />
        <span>{occupe || libelle}</span>
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/*,application/pdf"
        multiple
        hidden
        onChange={(e) => {
          const f = [...(e.target.files || [])];
          e.target.value = '';
          if (f.length) onFichiers(f);
        }}
      />
    </>
  );
}

function Grille({ chemins, onOuvrir, onRetirer }) {
  if (!chemins.length) return null;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 8 }}>
      {chemins.map((c, i) => (
        <div key={c} className="photo-mini" style={{ position: 'relative' }}>
          <Vignette chemin={c} taille={84} onClick={() => onOuvrir(i)} />
          {onRetirer && (
            <button type="button" className="retirer" aria-label="Retirer la photo" onClick={() => onRetirer(c)}>
              ×
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

// Bouton pour que Moussa reçoive une notification à chaque nouvelle demande
export function ActiverNotif({ libelle = '🔔 Recevoir une notification à chaque nouvelle demande' }) {
  const d = useDonnees();
  const [etat, setEtat] = useState('verif');
  useEffect(() => {
    (async () => {
      if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) return setEtat('indispo');
      if (Notification.permission === 'denied') return setEtat('indispo');
      try {
        const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, ko) => setTimeout(() => ko(new Error('délai')), 5000))]);
        const abo = await reg.pushManager.getSubscription();
        setEtat(abo && Notification.permission === 'granted' ? 'actif' : 'inactif');
      } catch {
        setEtat('indispo');
      }
    })();
  }, []);
  if (etat !== 'inactif') return null;
  async function activer() {
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return setEtat('indispo');
      const { cle } = await appelFonction('notif-photos', { action: 'cle' });
      const pad = '='.repeat((4 - (cle.length % 4)) % 4);
      const brut = atob((cle + pad).replace(/-/g, '+').replace(/_/g, '/'));
      const octets = Uint8Array.from(brut, (ch) => ch.charCodeAt(0));
      const reg = await navigator.serviceWorker.ready;
      let abo = await reg.pushManager.getSubscription();
      if (!abo) abo = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: octets });
      const j = abo.toJSON();
      const { error } = await supabase
        .from('push_abonnements')
        .upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, appareil: navigator.userAgent.slice(0, 200) }, { onConflict: 'endpoint' });
      if (error) throw error;
      setEtat('actif');
    } catch (e) {
      d.setErreur(`Notifications impossibles : ${e.message || e}`);
    }
  }
  return (
    <button type="button" className="btn" style={{ width: '100%', marginBottom: 10 }} onClick={activer}>
      {libelle}
    </button>
  );
}

export default function PhotosAPrendre({ chine = false }) {
  const d = useDonnees();
  const role = d.profil?.role;
  const patron = role === 'admin';
  const [lignes, setLignes] = useState(null);
  const [filtre, setFiltre] = useState('a_faire');
  const [fiche, setFiche] = useState(null);

  async function charger() {
    const { data, error } = await supabase.from('demandes_photos').select('*').order('cree_le', { ascending: false }).limit(500);
    if (error) return d.setErreur(error.message);
    setLignes(data || []);
  }
  useEffect(() => {
    charger();
    const ch = supabase
      .channel('demandes_photos')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'demandes_photos' }, () => charger())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Moussa ne voit que les phares que le patron a cochés « à photographier »
  const visibles = useMemo(() => (lignes || []).filter((x) => !chine || x.coche_le), [lignes, chine]);
  const nbAFaire = visibles.filter((x) => x.statut === 'a_faire').length;
  // Mêmes champs que les phares de Commande phare : tri par modèle, filtres Marque / Modèle / Année / Côté
  const parStatut = useMemo(
    () =>
      visibles
        .filter((x) => filtre === 'tout' || x.statut === filtre)
        .map((x) => ({ ...x, marque: x.marque || '', modele: x.modele || x.vehicule || '', ref_oe: x.ref, note: x.description, created_at: x.cree_le })),
    [visibles, filtre]
  );
  const filtres = useFiltres(parStatut);
  const peutCocher = patron && !chine;
  const aPrevenir = (lignes || []).filter((x) => x.coche_le && !x.notifie_le);
  const [envoi, setEnvoi] = useState(false);

  // Le patron coche / décoche un phare (ou tout un modèle) : Moussa le voit dans sa liste
  async function cocher(liste, on) {
    const ids = liste.map((x) => x.id);
    const champs = on ? { coche_le: new Date().toISOString() } : { coche_le: null, notifie_le: null };
    setLignes((l) => (l || []).map((x) => (ids.includes(x.id) && (!on || !x.coche_le) ? { ...x, ...champs } : x)));
    const q = supabase.from('demandes_photos').update(champs).in('id', ids);
    const { error } = await (on ? q.is('coche_le', null) : q);
    if (error) {
      d.setErreur(error.message);
      charger();
    }
  }

  async function prevenirMoussa() {
    const ids = aPrevenir.map((x) => x.id);
    if (!ids.length) return;
    setEnvoi(true);
    const { error } = await supabase.from('demandes_photos').update({ notifie_le: new Date().toISOString() }).in('id', ids);
    if (error) d.setErreur(error.message);
    else appelFonction('notif-photos', { action: 'nouvelle', ids }).catch(() => {});
    setEnvoi(false);
    charger();
  }
  const vues = useMemo(() => trierParModele(filtres.filtres), [filtres.filtres]);
  const [grande, setGrande] = useState(null);
  const [importer, setImporter] = useState(false);

  const ouverte = fiche?.id ? (lignes || []).find((x) => x.id === fiche.id) || fiche : fiche;

  return (
    <>
      <div style={{ display: 'grid', gap: 8, margin: '10px 0 0' }}>
        {chine && <ActiverNotif />}
        <Segments
          valeur={filtre}
          onChange={setFiltre}
          options={[
            ['a_faire', `À prendre (${nbAFaire})`],
            ['fait', 'Faites'],
            ['tout', 'Toutes']
          ]}
        />
      </div>
      <BarreFiltres {...filtres} />
      {peutCocher && (
        <div className="aide" style={{ margin: '0 0 8px' }}>
          Coche les phares que Moussa doit photographier (ou « ☑ Tout cocher » sur un modèle), puis appuie sur « 📣 Envoyer à Moussa ». Il ne voit que les phares cochés.
        </div>
      )}
      {lignes === null && <p className="details">Chargement…</p>}
      <div className="liste">
        {vues.map((x, i) => {
          const avant = vues[i - 1];
          const nouveauModele = !avant || avant.marque !== x.marque || avant.modele !== x.modele;
          const nSite = x.photos_site?.length || 0;
          const toutes = [...(x.photos_site || []), ...(x.photos_chine || []), ...(x.photos || [])];
          const nChine = x.photos_chine?.length || 0;
          return (
            <div key={x.id} style={{ display: 'contents' }}>
              {nouveauModele && x.modele && (
                <h2 className="groupe" style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
                  <span>{[x.marque, x.modele].filter(Boolean).join(' ')}</span>
                  {peutCocher &&
                    (() => {
                      const memes = vues.filter((v) => v.marque === x.marque && v.modele === x.modele);
                      const tous = memes.every((v) => v.coche_le);
                      return (
                        <button type="button" className="lien-btn" style={{ fontSize: 13 }} onClick={() => cocher(memes, !tous)}>
                          {tous ? 'Tout décocher' : '☑ Tout cocher'}
                        </button>
                      );
                    })()}
                </h2>
              )}
              <div className={peutCocher && x.coche_le ? 'carte sel' : 'carte'}>
                {peutCocher && (
                  <button
                    type="button"
                    className={x.coche_le ? 'case on' : 'case'}
                    aria-pressed={!!x.coche_le}
                    aria-label={`Moussa doit photographier ${nomDemande(x)}`}
                    onClick={() => cocher([x], !x.coche_le)}
                  >
                    {x.coche_le && <Icone.coche />}
                  </button>
                )}
                <Vignette chemin={toutes[0]} taille={110} onClick={() => (toutes.length ? setGrande({ chemins: toutes, i: 0 }) : setFiche(x))} />
                <div className="corps">
                  <button type="button" className="ouvrir" onClick={() => setFiche(x)}>
                    <span className="titre">{x.marque || 'Phare'}</span>
                    <span className="mvc">
                      <span>
                        <span className="lab">Modèle</span>
                        <span className="val">{x.modele || '—'}</span>
                      </span>
                      <span>
                        <span className="lab">Année</span>
                        <span className="val">{x.annees || '—'}</span>
                      </span>
                      <span>
                        <span className="lab">Côté</span>
                        <span className="val">{libelleCote(x.cote)}</span>
                      </span>
                    </span>
                    {x.type_eclairage && (
                      <span className="options-phare">
                        <span className="lab">Options</span> <span className="val">{x.type_eclairage}</span>
                      </span>
                    )}
                  </button>
                  <LienRef valeur={x.ref} />
                  <div className="pastilles">
                    {x.statut === 'fait' ? (
                      <span className="pastille p-vert">✅ {nChine} photo{nChine > 1 ? 's' : ''} reçue{nChine > 1 ? 's' : ''}</span>
                    ) : (
                      <span className="pastille p-orange">📸 À prendre{nChine ? ` · ${nChine} déjà` : ''}</span>
                    )}
                    {peutCocher && !x.coche_le && <span className="pastille">Pas demandé à Moussa</span>}
                    {peutCocher && x.coche_le && !x.notifie_le && <span className="pastille p-orange">Coché · pas encore envoyé</span>}
                    {nSite > 0 && <span className="pastille" style={{ background: '#fff4c2' }}>✨ {nSite} pour le site</span>}
                    <span className="pastille">{dateCourte(x.cree_le)}</span>
                  </div>
                  {toutes.length > 1 && (
                    <div className="mini-photos" aria-label={`${toutes.length} photos`}>
                      {toutes.map((c, k) => (
                        <button key={c} type="button" className="mini-photo" onClick={() => setGrande({ chemins: toutes, i: k })} aria-label={`Photo ${k + 1}`}>
                          <img src={urlPhoto(c)} alt="" loading="lazy" />
                          {k < nSite ? <span>Site</span> : k < nSite + nChine ? <span>Moussa</span> : null}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {lignes && !vues.length && (
        <Vide titre="Aucune demande" texte={filtre === 'a_faire' ? (chine ? 'Les phares à photographier apparaîtront ici.' : 'Appuie sur « Nouvelle demande » ou « Importer un PDF ».') : ''} />
      )}
      {patron && !chine && (
        <div className="barre">
          <div className="barre-in" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {aPrevenir.length > 0 && (
              <button type="button" className="btn btn-rouge" style={{ flex: '1 1 100%' }} onClick={prevenirMoussa} disabled={envoi}>
                {envoi ? 'Envoi…' : `📣 Envoyer à Moussa les ${aPrevenir.length} phare${aPrevenir.length > 1 ? 's' : ''} coché${aPrevenir.length > 1 ? 's' : ''}`}
              </button>
            )}
            <button type="button" className="btn" style={{ flex: 1 }} onClick={() => setImporter(true)}>
              📄 Importer un PDF
            </button>
            <button type="button" className={aPrevenir.length ? 'btn' : 'btn btn-rouge'} style={{ flex: 1 }} onClick={() => setFiche({})}>
              📸 Nouvelle demande
            </button>
          </div>
        </div>
      )}
      {ouverte && <FicheDemande dem={ouverte} chine={chine} patron={patron && !chine} onFermer={() => setFiche(null)} onChange={charger} />}
      {importer && <ImportPdf existantes={lignes || []} onFermer={() => setImporter(false)} onChange={charger} />}
      {grande && <PhotoGrande chemins={grande.chemins} depart={grande.i} onFermer={() => setGrande(null)} />}
    </>
  );
}

// Import d'un PDF « fiches phares » : une demande par phare, avec ses vraies photos
function ImportPdf({ existantes, onFermer, onChange }) {
  const d = useDonnees();
  const ref = useRef(null);
  const [phares, setPhares] = useState(null);
  const [choix, setChoix] = useState(new Set());
  const [occupe, setOccupe] = useState('');
  const [erreur, setErreur] = useState('');
  const [apercus, setApercus] = useState([]);
  const deja = (p) => existantes.some((x) => x.ref && p.ref && normaliser(x.ref).split(/\s*\/\s*/)[0] === normaliser(p.ref));

  useEffect(() => () => apercus.forEach((u) => URL.revokeObjectURL(u)), [apercus]);

  async function lire(f) {
    setErreur('');
    try {
      const { lireFichesPdf } = await import('../lib/pdfFiches.js');
      const l = await lireFichesPdf(f, setOccupe);
      if (!l.length) setErreur('Aucune fiche phare trouvée dans ce PDF.');
      setPhares(l);
      setApercus(l.map((p) => (p.images[0] ? URL.createObjectURL(p.images[0]) : null)));
      setChoix(new Set(l.map((p, i) => (deja(p) ? null : i)).filter((i) => i != null)));
    } catch (e) {
      setErreur(`Lecture impossible : ${e.message || e}`);
    } finally {
      setOccupe('');
    }
  }

  async function creer() {
    setErreur('');
    const ids = [];
    try {
      const liste = phares.filter((_, i) => choix.has(i));
      let n = 0;
      for (const p of liste) {
        n++;
        const photos = [];
        let k = 0;
        for (const b of p.images) {
          setOccupe(`Phare ${n}/${liste.length} · photo ${++k}/${p.images.length}…`);
          let chemin;
          let error = null;
          for (let essai = 0; essai < 4; essai++) {
            chemin = `demandes-photos/${mois()}/${uid()}.jpg`;
            ({ error } = await supabase.storage.from('photos').upload(chemin, b, { contentType: 'image/jpeg' }));
            if (!error) break;
            await new Promise((ok) => setTimeout(ok, 2000 * (essai + 1)));
          }
          if (error) throw error;
          photos.push(chemin);
        }
        const ligne = {
          marque: p.marque,
          modele: p.modele,
          annees: p.annees,
          cote: p.cote,
          type_eclairage: p.type_eclairage,
          ref: [p.ref, p.ref_catalogue].filter(Boolean).join(' / ') || null,
          description: descriptionAuto(p),
          photos
        };
        ligne.vehicule = nomDemande(ligne);
        const r = await supabase.from('demandes_photos').insert(ligne).select('id').single();
        if (r.error) throw r.error;
        ids.push(r.data.id);
      }
      onChange();
      onFermer();
    } catch (e) {
      setErreur(`Erreur : ${e.message || e}${ids.length ? ` (${ids.length} demande(s) déjà créée(s))` : ''}`);
      onChange();
    } finally {
      setOccupe('');
    }
  }

  return (
    <Feuille
      titre="📄 Importer un PDF de phares"
      onFermer={onFermer}
      pied={
        <>
          {erreur && <div className="bandeau erreur">{erreur}</div>}
          {phares?.length > 0 && (
            <button type="button" className="btn btn-rouge btn-plein" onClick={creer} disabled={!!occupe || !choix.size}>
              {occupe || `➕ Ajouter ${choix.size} phare${choix.size > 1 ? 's' : ''} à la liste`}
            </button>
          )}
        </>
      }
    >
      <div className="aide" style={{ marginTop: 0 }}>
        Choisis un PDF « fiches phares » France Bumper : chaque phare est ajouté à la liste avec ses photos, le modèle, les années, le côté et les références. Ensuite, coche ceux que Moussa doit photographier.
      </div>
      {!phares && (
        <>
          <button type="button" className="bouton-photo" style={{ width: '100%' }} onClick={() => ref.current?.click()} disabled={!!occupe}>
            <Icone.photo />
            <span>{occupe || 'Choisir le PDF'}</span>
          </button>
          <input
            ref={ref}
            type="file"
            accept="application/pdf"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) lire(f);
            }}
          />
        </>
      )}
      {phares && (
        <div className="liste">
          {phares.map((p, i) => {
            const on = choix.has(i);
            return (
              <div key={i} className={on ? 'carte sel' : 'carte'}>
                <button
                  type="button"
                  className={on ? 'case on' : 'case'}
                  aria-pressed={on}
                  aria-label={`Choisir ${p.modele} ${p.cote}`}
                  onClick={() =>
                    setChoix((s) => {
                      const n = new Set(s);
                      n.has(i) ? n.delete(i) : n.add(i);
                      return n;
                    })
                  }
                >
                  {on && <Icone.coche />}
                </button>
                <Vignette url={apercus[i]} taille={90} />
                <div className="corps">
                  <div className="titre">
                    {p.marque} {p.modele}
                  </div>
                  <div className="details">
                    {[p.annees, libelleCote(p.cote), p.type_eclairage].filter(Boolean).join(' · ')}
                  </div>
                  <div className="ref">{[p.ref, p.ref_catalogue].filter(Boolean).join(' / ')}</div>
                  <div className="pastilles">
                    <span className="pastille">{p.images.length} photo{p.images.length > 1 ? 's' : ''}</span>
                    {deja(p) && <span className="pastille p-orange">Déjà demandé</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Feuille>
  );
}

function FicheDemande({ dem, chine, patron, onFermer, onChange }) {
  const d = useDonnees();
  const nouveau = !dem.id;
  const [x, setX] = useState(() => {
    const v = { vehicule: '', marque: '', modele: '', annees: '', cote: '', type_eclairage: '', ref: '', description: '', photos: [], photos_chine: [], photos_site: [], note_chine: '', ...dem };
    for (const k of ['vehicule', 'marque', 'modele', 'annees', 'cote', 'type_eclairage', 'ref', 'description', 'note_chine']) v[k] = v[k] || '';
    return v;
  });
  const [occupe, setOccupe] = useState('');
  const [erreur, setErreur] = useState('');
  const [grande, setGrande] = useState(null); // { chemins, i }
  const maj = (k) => (e) => setX((v) => ({ ...v, [k]: e.target.value }));
  const modifiable = patron && (nouveau || x.statut === 'a_faire');

  async function ajouterExemples(fichiers) {
    setErreur('');
    try {
      const ch = await envoyerPhotos(fichiers, 'demandes-photos', 1600, 0.85, setOccupe);
      setX((v) => ({ ...v, photos: [...v.photos, ...ch] }));
    } catch (e) {
      setErreur(`Envoi impossible : ${e.message || e}`);
    } finally {
      setOccupe('');
    }
  }

  // Photos de Moussa (photos_chine) et photos retouchées pour le site (photos_site) : grande qualité,
  // enregistrées tout de suite dans la demande
  async function ajouterPhotos(col, fichiers) {
    setErreur('');
    try {
      const ch = await envoyerPhotos(fichiers, 'photos-site', col === 'photos_site' ? 3000 : 2400, col === 'photos_site' ? 0.92 : 0.9, setOccupe);
      const liste = [...(x[col] || []), ...ch];
      const { error } = await supabase.from('demandes_photos').update({ [col]: liste }).eq('id', x.id);
      if (error) throw error;
      setX((v) => ({ ...v, [col]: liste }));
      onChange();
      // Photos pour le site ajoutées après coup : on prévient le patron
      if (col === 'photos_site' && chine && x.statut === 'fait') appelFonction('notif-photos', { action: 'site', id: x.id }).catch(() => {});
    } catch (e) {
      setErreur(`Envoi impossible : ${e.message || e}`);
    } finally {
      setOccupe('');
    }
  }

  async function retirerPhoto(col, c) {
    const liste = (x[col] || []).filter((p) => p !== c);
    const { error } = await supabase.from('demandes_photos').update({ [col]: liste }).eq('id', x.id);
    if (error) return setErreur(error.message);
    setX((v) => ({ ...v, [col]: liste }));
    onChange();
  }

  async function enregistrer() {
    if (!x.photos.length && !x.description.trim()) return setErreur('Mets au moins une photo ou une description.');
    if (!x.marque.trim() && !x.modele.trim() && !x.vehicule.trim()) return setErreur('Mets au moins la marque et le modèle.');
    setOccupe('Enregistrement…');
    const champs = {
      marque: x.marque.trim() || null,
      modele: x.modele.trim() || null,
      annees: x.annees.trim() || null,
      cote: x.cote || null,
      type_eclairage: x.type_eclairage.trim() || null,
      ref: x.ref.trim() || null,
      description: x.description.trim() || null,
      photos: x.photos
    };
    champs.vehicule = champs.marque || champs.modele ? nomDemande(champs) : x.vehicule.trim() || null;
    const maintenant = new Date().toISOString();
    // Une demande faite à la main est tout de suite cochée et envoyée à Moussa
    const r = nouveau
      ? await supabase.from('demandes_photos').insert({ ...champs, coche_le: maintenant, notifie_le: maintenant }).select('id').single() : await supabase.from('demandes_photos').update(champs).eq('id', x.id);
    setOccupe('');
    if (r.error) return setErreur(r.error.message);
    if (nouveau && r.data?.id) appelFonction('notif-photos', { action: 'nouvelle', id: r.data.id }).catch(() => {});
    onChange();
    onFermer();
  }

  async function terminer() {
    if (!x.photos_chine?.length && !x.photos_site?.length) return setErreur('Ajoute au moins une photo.');
    setOccupe('Envoi…');
    const { error } = await supabase
      .from('demandes_photos')
      .update({ statut: 'fait', fait_le: new Date().toISOString(), note_chine: (x.note_chine || '').trim() || null })
      .eq('id', x.id);
    setOccupe('');
    if (error) return setErreur(error.message);
    appelFonction('notif-photos', { action: 'faite', id: x.id }).catch(() => {});
    onChange();
    onFermer();
  }

  async function remettreAFaire() {
    const { error } = await supabase.from('demandes_photos').update({ statut: 'a_faire', fait_le: null }).eq('id', x.id);
    if (error) return setErreur(error.message);
    setX((v) => ({ ...v, statut: 'a_faire' }));
    onChange();
  }

  async function supprimer() {
    if (!window.confirm('Supprimer cette demande de photos ?')) return;
    const { error } = await supabase.from('demandes_photos').delete().eq('id', x.id);
    if (error) return setErreur(error.message);
    onChange();
    onFermer();
  }

  // Le patron récupère les photos de Moussa dans son téléphone (iPhone : « Enregistrer les images »)
  async function enregistrerTelephone(chemins, suffixe = '') {
    setErreur('');
    setOccupe('Préparation des photos…');
    try {
      const nom = normaliser([x.marque, x.modele, x.cote, (x.ref || '').split('/')[0]].filter(Boolean).join(' ') || x.vehicule || 'phare')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const fichiers = [];
      let i = 0;
      for (const c of chemins) {
        const r = await fetch(urlPhoto(c));
        const b = await r.blob();
        fichiers.push(new File([b], `${nom}${suffixe}-${++i}.jpg`, { type: 'image/jpeg' }));
      }
      if (navigator.canShare?.({ files: fichiers })) {
        try {
          await navigator.share({ files: fichiers });
        } catch (e) {
          if (e?.name !== 'AbortError') throw e;
        }
      } else {
        for (const f of fichiers) {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(f);
          a.download = f.name;
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
      }
    } catch (e) {
      setErreur(`Impossible : ${e.message || e}`);
    } finally {
      setOccupe('');
    }
  }

  const pied = (
    <>
      {erreur && <div className="bandeau erreur">{erreur}</div>}
      {modifiable && (
        <button type="button" className="btn btn-rouge btn-plein" onClick={enregistrer} disabled={!!occupe}>
          {occupe || (nouveau ? '📸 Envoyer la demande à Moussa' : 'Enregistrer')}
        </button>
      )}
      {chine && x.statut === 'a_faire' && (
        <button type="button" className="btn btn-rouge btn-plein" onClick={terminer} disabled={!!occupe || (!x.photos_chine?.length && !x.photos_site?.length)}>
          {occupe || '✅ Photos prises, prévenir le patron'}
        </button>
      )}
    </>
  );

  return (
    <Feuille titre={nouveau ? 'Nouvelle demande de photos' : nomDemande(x)} onFermer={onFermer} pied={pied}>
      <div style={{ display: 'grid', gap: 12 }}>
        <div className="bloc">
          <h4>Le phare à photographier</h4>
          {modifiable ? (
            <>
              <div className="deux">
                <Champ label="Marque">
                  <input value={x.marque} onChange={maj('marque')} placeholder="Ex. BMW" />
                </Champ>
                <Champ label="Modèle">
                  <input value={x.modele} onChange={maj('modele')} placeholder="Ex. Série 3 G20" />
                </Champ>
              </div>
              <Champ label="Années">
                <input value={x.annees} onChange={maj('annees')} placeholder="Ex. 03/2019 à 06/2022" />
              </Champ>
              <Segments valeur={x.cote} onChange={(v) => setX((o) => ({ ...o, cote: v }))} options={[['gauche', 'Gauche'], ['droit', 'Droit']]} />
              <Champ label="Options (éclairage)">
                <input value={x.type_eclairage} onChange={maj('type_eclairage')} placeholder="Ex. Full LED adaptatif Matrix" />
              </Champ>
              <Champ label="Référence (facultatif)">
                <input value={x.ref || ''} onChange={maj('ref')} style={{ fontFamily: 'var(--mono)' }} />
              </Champ>
              <Champ label="Description : quel phare, quelles photos">
                <textarea
                  value={x.description || ''}
                  onChange={maj('description')}
                  rows={4}
                  placeholder="Ex. Phare avant gauche Full LED adaptatif. Photos : face, profil, arrière, l'étiquette avec la référence, les fixations."
                />
              </Champ>
            </>
          ) : (
            <>
              <div className="titre">{nomDemande(x)}</div>
              {x.annees && <div className="details">{x.annees}</div>}
              {x.ref && <div className="ref">Réf. {x.ref}</div>}
              {x.description && <div style={{ whiteSpace: 'pre-line', marginTop: 6, fontSize: 15 }}>{x.description}</div>}
            </>
          )}
        </div>

        <div className="bloc">
          <h4>Photos d’exemple ({x.photos.length})</h4>
          <Grille
            chemins={x.photos}
            onOuvrir={(i) => setGrande({ chemins: x.photos, i })}
            onRetirer={modifiable ? (c) => setX((v) => ({ ...v, photos: v.photos.filter((p) => p !== c) })) : null}
          />
          {modifiable && <AjouterPhotos libelle="Ajouter des photos ou un PDF d’exemple" occupe={occupe} onFichiers={ajouterExemples} />}
          {!x.photos.length && !modifiable && <div className="details">Pas de photo d’exemple.</div>}
        </div>

        {!nouveau && (
          <div className="bloc">
            <h4>{chine ? 'Tes photos' : 'Photos de Moussa'} ({x.photos_chine?.length || 0})</h4>
            <Grille
              chemins={x.photos_chine || []}
              onOuvrir={(i) => setGrande({ chemins: x.photos_chine, i })}
              onRetirer={chine && x.statut === 'a_faire' ? (c) => retirerPhoto('photos_chine', c) : null}
            />
            {chine && x.statut === 'a_faire' && (
              <>
                <AjouterPhotos libelle="📷 Ajouter mes photos" occupe={occupe} onFichiers={(f) => ajouterPhotos('photos_chine', f)} />
                <Champ label="Message pour le patron (facultatif)">
                  <textarea value={x.note_chine || ''} onChange={(e) => setX((v) => ({ ...v, note_chine: e.target.value }))} rows={2} />
                </Champ>
              </>
            )}
            {!chine && !x.photos_chine?.length && <div className="details">Moussa n’a pas encore mis de photo.</div>}
            {x.note_chine && !(chine && x.statut === 'a_faire') && <div className="details">Message : {x.note_chine}</div>}
            {!chine && x.photos_chine?.length > 0 && (
              <button type="button" className="btn" style={{ width: '100%' }} onClick={() => enregistrerTelephone(x.photos_chine)} disabled={!!occupe}>
                {occupe || `📥 Enregistrer les ${x.photos_chine.length} photo${x.photos_chine.length > 1 ? 's' : ''} dans mon téléphone`}
              </button>
            )}
          </div>
        )}

        {!nouveau && (
          <div className="bloc" style={{ borderColor: '#f0c419' }}>
            <h4>✨ Photos pour le site ({x.photos_site?.length || 0})</h4>
            <div className="details" style={{ marginTop: 0 }}>
              {chine
                ? 'Tes photos retouchées (ex. avec ChatGPT), prêtes à mettre sur le site. Enregistre-les d’abord dans tes Photos, puis ajoute-les ici.'
                : 'Photos retouchées par Moussa, prêtes à mettre sur le site.'}
            </div>
            <Grille
              chemins={x.photos_site || []}
              onOuvrir={(i) => setGrande({ chemins: x.photos_site, i })}
              onRetirer={chine || patron ? (c) => retirerPhoto('photos_site', c) : null}
            />
            {(chine || patron) && <AjouterPhotos libelle="✨ Ajouter les photos pour le site" occupe={occupe} onFichiers={(f) => ajouterPhotos('photos_site', f)} />}
            {!chine && x.photos_site?.length > 0 && (
              <button type="button" className="btn btn-rouge" style={{ width: '100%' }} onClick={() => enregistrerTelephone(x.photos_site, '-site')} disabled={!!occupe}>
                {occupe || `📥 Enregistrer les ${x.photos_site.length} photo${x.photos_site.length > 1 ? 's' : ''} pour le site dans mon téléphone`}
              </button>
            )}
          </div>
        )}

        {patron && !nouveau && (
          <div style={{ display: 'grid', gap: 8 }}>
            {x.statut === 'fait' && (
              <button type="button" className="btn" onClick={remettreAFaire}>
                ↩️ Redemander des photos à Moussa
              </button>
            )}
            <button type="button" className="btn btn-danger" onClick={supprimer}>
              🗑️ Supprimer la demande
            </button>
          </div>
        )}
      </div>
      {grande && <PhotoGrande chemins={grande.chemins} depart={grande.i} onFermer={() => setGrande(null)} />}
    </Feuille>
  );
}

// Android : photos partagées vers l'appli (ex. depuis ChatGPT) → Moussa choisit la demande, elles vont dans « Photos pour le site »
export function PartagePhotosSite({ fichiers, onFini }) {
  const [lignes, setLignes] = useState(null);
  const [occupe, setOccupe] = useState('');
  const [erreur, setErreur] = useState('');
  const images = fichiers.filter((f) => (f.type || '').startsWith('image/'));
  const [apercus] = useState(() => images.map((f) => URL.createObjectURL(f)));
  useEffect(() => {
    supabase
      .from('demandes_photos')
      .select('*')
      .order('cree_le', { ascending: false })
      .limit(500)
      .then(({ data }) => setLignes(trierParModele((data || []).map((x) => ({ ...x, modele: x.modele || x.vehicule || '', created_at: x.cree_le })))));
    return () => apercus.forEach((u) => URL.revokeObjectURL(u));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function mettreDans(x) {
    setErreur('');
    try {
      const ch = await envoyerPhotos(images, 'photos-site', 3000, 0.92, setOccupe);
      const liste = [...(x.photos_site || []), ...ch];
      const { error } = await supabase.from('demandes_photos').update({ photos_site: liste }).eq('id', x.id);
      if (error) throw error;
      if (x.statut === 'fait') appelFonction('notif-photos', { action: 'site', id: x.id }).catch(() => {});
      onFini(`✨ ${ch.length} photo${ch.length > 1 ? 's' : ''} ajoutée${ch.length > 1 ? 's' : ''} pour le site : ${nomDemande(x)}`);
    } catch (e) {
      setErreur(`Envoi impossible : ${e.message || e}`);
    } finally {
      setOccupe('');
    }
  }

  return (
    <Feuille titre="✨ Photos pour le site" onFermer={() => onFini('')} pied={erreur ? <div className="bandeau erreur">{erreur}</div> : null}>
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginBottom: 10 }}>
        {apercus.map((u) => (
          <img key={u} src={u} alt="" style={{ width: 84, height: 84, objectFit: 'contain', background: '#fff', borderRadius: 8, border: '1px solid var(--ligne)' }} />
        ))}
      </div>
      {!images.length && <Vide titre="Aucune photo" texte="Partage des photos (pas un autre type de fichier)." />}
      {images.length > 0 && (
        <>
          <div className="aide" style={{ marginTop: 0 }}>
            {occupe || `Appuie sur le phare où mettre ces ${images.length} photo${images.length > 1 ? 's' : ''} :`}
          </div>
          {lignes === null && <p className="details">Chargement…</p>}
          <div className="liste">
            {(lignes || []).map((x) => (
              <button type="button" className="carte" key={x.id} disabled={!!occupe} onClick={() => mettreDans(x)}>
                <Vignette chemin={x.photos_site?.[0] || x.photos_chine?.[0] || x.photos?.[0]} taille={64} />
                <span className="corps">
                  <span className="titre" style={{ display: 'block' }}>{nomDemande(x)}</span>
                  {x.ref && <span className="ref" style={{ display: 'block' }}>Réf. {x.ref}</span>}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </Feuille>
  );
}
