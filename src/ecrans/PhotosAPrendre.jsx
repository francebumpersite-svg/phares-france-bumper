// Dropshipping › Photos à prendre
// Le patron demande à Moussa de photographier un phare : photos d'exemple + description (quel phare, quelles vues).
// Moussa ajoute ses photos (bonne qualité, pour le site), puis prévient le patron, qui les enregistre dans son téléphone.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDonnees } from '../lib/donnees.jsx';
import { appelFonction, supabase, urlPhoto } from '../lib/supabase.js';
import { compresserPhoto, dateCourte, normaliser, uid } from '../lib/outils.js';
import { Champ, Feuille, Icone, PhotoGrande, Segments, Vide, Vignette } from '../composants/ui.jsx';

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
    const chemin = `${dossier}/${mois()}/${uid()}.jpg`;
    const { error } = await supabase.storage.from('photos').upload(chemin, blob, { contentType: 'image/jpeg' });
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
  const [q, setQ] = useState('');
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

  const nbAFaire = (lignes || []).filter((x) => x.statut === 'a_faire').length;
  const vues = useMemo(() => {
    const n = normaliser(q);
    return (lignes || []).filter((x) => {
      if (filtre !== 'tout' && x.statut !== filtre) return false;
      if (n && !normaliser([x.vehicule, x.ref, x.description].join(' ')).includes(n)) return false;
      return true;
    });
  }, [lignes, filtre, q]);

  const ouverte = fiche?.id ? (lignes || []).find((x) => x.id === fiche.id) || fiche : fiche;

  return (
    <>
      <div style={{ display: 'grid', gap: 8, margin: '10px 0' }}>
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
        <label className="recherche">
          <Icone.loupe />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Véhicule, référence…" aria-label="Rechercher" />
        </label>
      </div>
      {lignes === null && <p className="details">Chargement…</p>}
      <div className="liste">
        {vues.map((x) => (
          <button type="button" className="carte" key={x.id} onClick={() => setFiche(x)}>
            <Vignette chemin={x.photos_chine?.[0] || x.photos?.[0]} taille={64} />
            <span className="corps">
              <span className="titre" style={{ display: 'block' }}>{x.vehicule || 'Phare'}</span>
              {x.ref && <span className="ref" style={{ display: 'block' }}>Réf. {x.ref}</span>}
              {x.description && (
                <span className="details" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {x.description}
                </span>
              )}
              <span className="pastilles">
                {x.statut === 'fait' ? (
                  <span className="pastille p-vert">✅ {x.photos_chine?.length || 0} photo{(x.photos_chine?.length || 0) > 1 ? 's' : ''} reçue{(x.photos_chine?.length || 0) > 1 ? 's' : ''}</span>
                ) : (
                  <span className="pastille p-orange">📸 À prendre{x.photos_chine?.length ? ` · ${x.photos_chine.length} déjà` : ''}</span>
                )}
                <span className="pastille">{dateCourte(x.cree_le)}</span>
              </span>
            </span>
          </button>
        ))}
      </div>
      {lignes && !vues.length && (
        <Vide titre="Aucune demande" texte={filtre === 'a_faire' ? (chine ? 'Les phares à photographier apparaîtront ici.' : 'Appuie sur « Nouvelle demande de photos ».') : ''} />
      )}
      {patron && !chine && (
        <div className="barre">
          <div className="barre-in">
            <button type="button" className="btn btn-rouge" onClick={() => setFiche({})}>
              📸 Nouvelle demande de photos
            </button>
          </div>
        </div>
      )}
      {ouverte && <FicheDemande dem={ouverte} chine={chine} patron={patron && !chine} onFermer={() => setFiche(null)} onChange={charger} />}
    </>
  );
}

function FicheDemande({ dem, chine, patron, onFermer, onChange }) {
  const d = useDonnees();
  const nouveau = !dem.id;
  const [x, setX] = useState(() => ({ vehicule: '', ref: '', description: '', photos: [], photos_chine: [], note_chine: '', ...dem }));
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

  // Photos de Moussa : grande qualité (pour le site), enregistrées tout de suite dans la demande
  async function ajouterPhotosChine(fichiers) {
    setErreur('');
    try {
      const ch = await envoyerPhotos(fichiers, 'photos-site', 2400, 0.9, setOccupe);
      const photos_chine = [...(x.photos_chine || []), ...ch];
      const { error } = await supabase.from('demandes_photos').update({ photos_chine }).eq('id', x.id);
      if (error) throw error;
      setX((v) => ({ ...v, photos_chine }));
      onChange();
    } catch (e) {
      setErreur(`Envoi impossible : ${e.message || e}`);
    } finally {
      setOccupe('');
    }
  }

  async function retirerPhotoChine(c) {
    const photos_chine = (x.photos_chine || []).filter((p) => p !== c);
    const { error } = await supabase.from('demandes_photos').update({ photos_chine }).eq('id', x.id);
    if (error) return setErreur(error.message);
    setX((v) => ({ ...v, photos_chine }));
    onChange();
  }

  async function enregistrer() {
    if (!x.photos.length && !x.description.trim()) return setErreur('Mets au moins une photo ou une description.');
    setOccupe('Enregistrement…');
    const champs = { vehicule: x.vehicule.trim() || null, ref: x.ref.trim() || null, description: x.description.trim() || null, photos: x.photos };
    const r = nouveau ? await supabase.from('demandes_photos').insert(champs).select('id').single() : await supabase.from('demandes_photos').update(champs).eq('id', x.id);
    setOccupe('');
    if (r.error) return setErreur(r.error.message);
    if (nouveau && r.data?.id) appelFonction('notif-photos', { action: 'nouvelle', id: r.data.id }).catch(() => {});
    onChange();
    onFermer();
  }

  async function terminer() {
    if (!x.photos_chine?.length) return setErreur('Ajoute au moins une photo.');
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
  async function enregistrerTelephone() {
    setErreur('');
    setOccupe('Préparation des photos…');
    try {
      const nom = normaliser([x.vehicule, x.ref].filter(Boolean).join(' ') || 'phare')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const fichiers = [];
      let i = 0;
      for (const c of x.photos_chine) {
        const r = await fetch(urlPhoto(c));
        const b = await r.blob();
        fichiers.push(new File([b], `${nom}-${++i}.jpg`, { type: 'image/jpeg' }));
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
        <button type="button" className="btn btn-rouge btn-plein" onClick={terminer} disabled={!!occupe || !x.photos_chine?.length}>
          {occupe || '✅ Photos prises, prévenir le patron'}
        </button>
      )}
    </>
  );

  return (
    <Feuille titre={nouveau ? 'Nouvelle demande de photos' : x.vehicule || 'Photos à prendre'} onFermer={onFermer} pied={pied}>
      <div style={{ display: 'grid', gap: 12 }}>
        <div className="bloc">
          <h4>Le phare à photographier</h4>
          {modifiable ? (
            <>
              <Champ label="Véhicule">
                <input value={x.vehicule || ''} onChange={maj('vehicule')} placeholder="Ex. BMW X3 G01 · Full LED adaptatif · Gauche" />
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
              <div className="titre">{x.vehicule || 'Phare'}</div>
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
              onRetirer={chine && x.statut === 'a_faire' ? retirerPhotoChine : null}
            />
            {chine && x.statut === 'a_faire' && (
              <>
                <AjouterPhotos libelle="📷 Ajouter mes photos" occupe={occupe} onFichiers={ajouterPhotosChine} />
                <Champ label="Message pour le patron (facultatif)">
                  <textarea value={x.note_chine || ''} onChange={(e) => setX((v) => ({ ...v, note_chine: e.target.value }))} rows={2} />
                </Champ>
              </>
            )}
            {!chine && !x.photos_chine?.length && <div className="details">Moussa n’a pas encore mis de photo.</div>}
            {x.note_chine && !(chine && x.statut === 'a_faire') && <div className="details">Message : {x.note_chine}</div>}
            {!chine && x.photos_chine?.length > 0 && (
              <button type="button" className="btn btn-rouge" style={{ width: '100%' }} onClick={enregistrerTelephone} disabled={!!occupe}>
                {occupe || `📥 Enregistrer les ${x.photos_chine.length} photo${x.photos_chine.length > 1 ? 's' : ''} dans mon téléphone`}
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
