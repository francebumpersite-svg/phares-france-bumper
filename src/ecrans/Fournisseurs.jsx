// Onglet Fournisseurs : base des fournisseurs rencontrés dans les salons (Automechanika Shanghai…)
// Visible seulement par les comptes qui ont l'accès (le patron et ceux à qui il le donne).
import { useMemo, useRef, useState } from 'react';
import { srcPhoto, useDonnees } from '../lib/donnees.jsx';
import { appelFonction } from '../lib/supabase.js';
import { dateCourte, lireQr, normaliser, premierLien } from '../lib/outils.js';
import { fichePdf, fichiersCatalogue, nomFichierCatalogue, texteFiche } from '../lib/partageFiche.js';
import { Champ, Feuille, Icone, PhotoGrande, Vide, Vignette } from '../composants/ui.jsx';

export const CATEGORIES = ['Pare-chocs', 'Phares & feux', 'Calandres', 'Rétroviseurs', 'Tôlerie', 'Body kits', 'Reconditionné', 'Pièces américaines', 'Mécanique & électronique', 'Peinture & garage', 'Divers'];
export const TOUTES_MARQUES = 'Toutes marques';
// « BMW, Mercedes » → ['BMW', 'Mercedes'] (sans doublons ni cases vides)
const listeMarques = (t) => [...new Set(String(t || '').split(/[,;/\n]+/).map((m) => m.trim()).filter(Boolean))];
const trierFr = (a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' });
const SALON_DEFAUT = 'Automechanika Shanghai 2026';
const CLE_SALON = 'dernier-salon';

const lireSalon = () => {
  try {
    return localStorage.getItem(CLE_SALON) || SALON_DEFAUT;
  } catch {
    return SALON_DEFAUT;
  }
};
const garderSalon = (s) => {
  try {
    if (s) localStorage.setItem(CLE_SALON, s);
  } catch {
    /* rien */
  }
};

const chiffres = (t) => String(t || '').replace(/[^\d]/g, '');
// wa.me veut l'indicatif sans « 00 » devant (0086… → 86…)
export const lienWhatsapp = (num) => `https://wa.me/${chiffres(num).replace(/^0+/, '')}`;
const lienCarte = (f) =>
  f.lat != null && f.lng != null
    ? `https://maps.apple.com/?ll=${f.lat},${f.lng}&q=${encodeURIComponent(f.nom || 'Fournisseur')}`
    : `https://maps.apple.com/?q=${encodeURIComponent([f.adresse, f.ville, 'China'].filter(Boolean).join(', '))}`;

export default function Fournisseurs() {
  const d = useDonnees();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [marque, setMarque] = useState('');
  const [ville, setVille] = useState('');
  const [salon, setSalon] = useState('');
  const [fiche, setFiche] = useState(null);

  const liste = d.fournisseurs || [];
  const toutesCats = useMemo(() => [...new Set([...CATEGORIES, ...liste.flatMap((f) => f.categories || [])])], [liste]);
  // Marques triées par nombre de fournisseurs (les plus fréquentes en haut), « Toutes marques » à part
  const marques = useMemo(() => {
    const n = {};
    for (const f of liste) for (const m of f.marques || []) if (m !== TOUTES_MARQUES) n[m] = (n[m] || 0) + 1;
    return Object.keys(n).sort((a, b) => trierFr(a, b)).map((m) => ({ m, n: n[m] }));
  }, [liste]);
  const villes = useMemo(() => [...new Set(liste.map((f) => f.ville).filter(Boolean))].sort(), [liste]);
  const salons = useMemo(() => [...new Set(liste.map((f) => f.salon).filter(Boolean))].sort(), [liste]);

  const filtres = useMemo(() => {
    const n = normaliser(q);
    const res = liste.filter((f) => {
      if (cat && !(f.categories || []).includes(cat)) return false;
      // Une marque choisie : ses spécialistes + ceux qui font toutes marques
      if (marque && !(f.marques || []).some((m) => m === marque || m === TOUTES_MARQUES)) return false;
      if (ville && f.ville !== ville) return false;
      if (salon && f.salon !== salon) return false;
      if (n && !normaliser([f.nom, f.contact_nom, f.ville, f.adresse, f.salon, f.wechat, f.whatsapp, f.nom_chinois, f.telephone, f.email, f.produits, ...(f.marques || []), ...(f.categories || [])].join(' ')).includes(n)) return false;
      return true;
    });
    // Avec une marque choisie, les spécialistes de la marque passent avant les « toutes marques »
    if (!marque) return res;
    const specialiste = (f) => ((f.marques || []).includes(marque) ? 0 : 1);
    return [...res].sort((a, b) => specialiste(a) - specialiste(b));
  }, [liste, q, cat, marque, ville, salon]);

  const filtrage = Boolean(q.trim() || marque || cat || ville || salon);
  const ouverte = fiche && fiche.id ? liste.find((f) => f.id === fiche.id) || fiche : fiche;

  return (
    <>
      <div className="outils">
        <label className="recherche">
          <Icone.loupe />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, contact, ville, WeChat…" aria-label="Rechercher un fournisseur" />
        </label>
        <div className="deux">
          <select value={marque} onChange={(e) => setMarque(e.target.value)} aria-label="Marque">
            <option value="">Toutes les marques</option>
            {marques.map(({ m, n }) => (
              <option key={m} value={m}>
                {m} ({n})
              </option>
            ))}
          </select>
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Catégorie">
            <option value="">Toutes les catégories</option>
            {toutesCats.map((c) => (
              <option key={c} value={c}>
                {c} ({liste.filter((f) => (f.categories || []).includes(c)).length})
              </option>
            ))}
          </select>
        </div>
        {(villes.length > 1 || salons.length > 1) && (
          <div className="deux">
            <select value={ville} onChange={(e) => setVille(e.target.value)} aria-label="Ville">
              <option value="">Toutes les villes</option>
              {villes.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <select value={salon} onChange={(e) => setSalon(e.target.value)} aria-label="Salon">
              <option value="">Tous les salons</option>
              {salons.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </div>
        )}
        {liste.length > 0 && (
          <div className="aide" style={{ margin: 0 }}>
            <strong>
              {filtrage ? `${filtres.length} sur ${liste.length}` : liste.length} fournisseur{liste.length > 1 ? 's' : ''}
            </strong>
            {marque ? ` pour ${marque} (les « toutes marques » sont à la fin)` : ''}
            {filtrage && (
              <>
                {' · '}
                <button type="button" className="lien-btn" style={{ padding: 0, fontSize: 12 }} onClick={() => { setQ(''); setMarque(''); setCat(''); setVille(''); setSalon(''); }}>
                  Tout effacer
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <main>
        <div className="liste">
          {filtres.map((f) => (
            <button type="button" className="carte" key={f.id} onClick={() => setFiche(f)}>
              <Vignette chemin={f.photos?.[0]} taille={72} alt={`Stand ${f.nom}`} />
              <div className="corps">
                <div className="titre">{f.nom}</div>
                <div className="details">{[f.ville, f.salon].filter(Boolean).join(' · ') || dateCourte(f.created_at)}</div>
                {f.note ? <Etoiles valeur={f.note} petit /> : null}
                <div className="pastilles">
                  {(f.categories || []).map((c) => (
                    <span key={c} className="pastille p-bleu">
                      {c}
                    </span>
                  ))}
                </div>
              </div>
            </button>
          ))}
        </div>
        {!filtres.length && (
          <Vide
            titre={liste.length ? 'Aucun fournisseur avec ces filtres' : 'Aucun fournisseur pour l’instant'}
            texte={liste.length ? '' : 'Au salon, appuie sur « + Nouveau fournisseur » et prends le stand en photo.'}
          />
        )}
      </main>
      <div className="barre">
        <div className="barre-in">
          <button type="button" className="btn btn-rouge" onClick={() => setFiche({})}>
            + Nouveau fournisseur
          </button>
        </div>
      </div>
      {ouverte && <FicheFournisseur f={ouverte} toutesCats={toutesCats} salons={salons} onFermer={() => setFiche(null)} />}
    </>
  );
}

function Etoiles({ valeur, onChange, petit }) {
  if (!onChange) {
    return (
      <div className={petit ? 'etoiles petit' : 'etoiles'} aria-label={`Note ${valeur} sur 5`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={n <= valeur ? 'on' : ''}>
            ★
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className="etoiles" role="radiogroup" aria-label="Note sur 5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={valeur === n} aria-label={`${n} étoile${n > 1 ? 's' : ''}`} className={n <= (valeur || 0) ? 'on' : ''} onClick={() => onChange(valeur === n ? null : n)}>
          ★
        </button>
      ))}
    </div>
  );
}

function FicheFournisseur({ f, toutesCats, salons, onFermer }) {
  const d = useDonnees();
  const [mode, setMode] = useState(f.id ? 'voir' : 'modifier');
  if (mode === 'voir')
    return (
      <VoirFournisseur
        f={f}
        onFermer={onFermer}
        onModifier={() => setMode('modifier')}
        onSupprimer={
          ['admin', 'chine'].includes(d.profil?.role)
            ? async () => {
                if (!window.confirm(`Supprimer définitivement ${f.nom} ? Ses photos, sa carte de visite et son catalogue seront retirés de l'appli.`)) return;
                await d.supprimerFournisseur(f.id);
                onFermer();
              }
            : null
        }
      />
    );
  return <ModifierFournisseur f={f} toutesCats={toutesCats} salons={salons} onFermer={f.id ? () => setMode('voir') : onFermer} onSupprime={onFermer} peutSupprimer={['admin', 'chine'].includes(d.profil?.role)} />;
}

function VoirFournisseur({ f, onFermer, onModifier, onSupprimer }) {
  const [vue, setVue] = useState(0);
  const [grande, setGrande] = useState(null);
  const [copie, setCopie] = useState(false);
  const [transfert, setTransfert] = useState(false);
  const photos = f.photos || [];
  const images = (f.catalogue || []).filter((x) => x.type !== 'pdf');
  const pdfs = (f.catalogue || []).filter((x) => x.type === 'pdf');

  const ouvrirWechat = async () => {
    try {
      await navigator.clipboard.writeText(f.wechat);
      setCopie(true);
      setTimeout(() => setCopie(false), 2500);
    } catch {
      /* rien */
    }
    window.location.href = 'weixin://';
  };

  return (
    <Feuille
      titre={f.nom}
      onFermer={onFermer}
      pied={
        <div className={onSupprimer ? 'deux' : ''}>
          {onSupprimer && (
            <button type="button" className="btn btn-danger" onClick={onSupprimer}>
              Supprimer
            </button>
          )}
          <button type="button" className="btn btn-rouge btn-plein" onClick={onModifier}>
            Modifier ce fournisseur
          </button>
        </div>
      }
    >
      <button type="button" className="btn btn-noir btn-plein" style={{ marginBottom: 12 }} onClick={() => setTransfert(true)}>
        📤 Transférer la fiche{(f.catalogue || []).length ? ' + catalogue' : ''}
      </button>
      {transfert && <TransfertFiche f={f} onFermer={() => setTransfert(false)} />}
      {photos.length > 0 && (
        <>
          <button type="button" className="galerie-grande" onClick={() => setGrande({ liste: photos, i: vue })} aria-label="Agrandir la photo du stand">
            <img src={srcPhoto(photos[Math.min(vue, photos.length - 1)])} alt={`Stand ${f.nom}`} />
          </button>
          {photos.length > 1 && (
            <div className="galerie-mini">
              {photos.map((c, i) => (
                <div key={c} className={i === vue ? 'on' : ''} style={{ flex: 'none' }}>
                  <Vignette chemin={c} taille={64} onClick={() => setVue(i)} alt={`Photo ${i + 1}`} />
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <div className="contacts">
        {(f.whatsapp || f.whatsapp_lien) && (
          <a className="btn btn-vert" href={f.whatsapp_lien || lienWhatsapp(f.whatsapp)} target="_blank" rel="noreferrer">
            <Icone.whatsapp /> WhatsApp
          </a>
        )}
        {f.wechat_qr ? (
          <button type="button" className="btn btn-wechat" onClick={() => ajouterWechat(f)}>
            Ajouter sur WeChat
          </button>
        ) : f.wechat ? (
          <button type="button" className="btn btn-wechat" onClick={ouvrirWechat}>
            {copie ? 'ID copié ✓' : 'WeChat'}
          </button>
        ) : null}
        {(f.adresse || f.ville || f.lat != null) && (
          <a className="btn" href={lienCarte(f)} target="_blank" rel="noreferrer">
            Itinéraire
          </a>
        )}
      </div>
      {f.wechat_qr && (
        <div className="bloc qr-bloc">
          <Vignette chemin={f.wechat_qr} taille={96} onClick={() => setGrande({ liste: [f.wechat_qr], i: 0 })} alt="QR code WeChat" />
          <div style={{ display: 'grid', gap: 8 }}>
            <div className="aide" style={{ margin: 0 }}>
              « Ajouter sur WeChat » enregistre le QR dans tes photos et ouvre WeChat : touche <strong>+</strong> › <strong>Scanner</strong> › icône <strong>photo</strong> en bas, puis choisis le QR. (WeChat n'autorise pas une autre appli à ouvrir un contact directement.)
              {f.wechat_lien ? ' QR vérifié ✓' : ''}
            </div>
            <button type="button" className="petit-bouton neutre" onClick={() => enregistrerQr(f)}>
              Enregistrer dans Photos
            </button>
          </div>
        </div>
      )}
      {!f.wechat_qr && f.wechat && <div className="aide">WeChat : l'identifiant est copié, colle-le dans « Ajouter un contact ».</div>}

      <div className="bloc">
        {f.note ? <Etoiles valeur={f.note} /> : null}
        <div className="deux">
          <Info l="Contact" v={f.contact_nom} />
          <Info l="Salon" v={f.salon} />
          <Info l="WhatsApp" v={f.whatsapp} />
          <Info l="WeChat" v={f.wechat} />
        </div>
        {f.nom_chinois && <Info l="Nom en chinois" v={f.nom_chinois} />}
        {f.produits && <Info l="Ce qu'ils vendent" v={f.produits} />}
        {(f.marques || []).length > 0 && <Info l="Marques" v={f.marques.join(', ')} />}
        {(f.telephone || f.email) && (
          <div className="deux">
            <Info l="Téléphone" v={f.telephone ? <a href={`tel:${f.telephone.split('/')[0].replace(/[^\d+]/g, '')}`}>{f.telephone}</a> : null} />
            <Info l="E-mail" v={f.email ? <a href={`mailto:${f.email}`}>{f.email}</a> : null} />
          </div>
        )}
        {f.site_web && <Info l="Site web" v={<a href={lienValide(f.site_web)} target="_blank" rel="noreferrer">{f.site_web}</a>} />}
        <Info l="Adresse" v={[f.adresse, f.ville].filter(Boolean).join(', ')} />
        {f.adresse_chinois && <Info l="Adresse en chinois (à montrer au taxi)" v={<span className="texte-chinois">{f.adresse_chinois}</span>} />}
        {f.lat != null && <div className="aide">Position GPS enregistrée.</div>}
        {(f.categories || []).length > 0 && (
          <div className="pastilles" style={{ marginTop: 0 }}>
            {f.categories.map((c) => (
              <span key={c} className="pastille p-bleu">
                {c}
              </span>
            ))}
          </div>
        )}
      </div>

      {(images.length > 0 || pdfs.length > 0 || f.catalogue_qr || f.catalogue_lien) && (
        <div className="bloc">
          <h4>Catalogue</h4>
          {f.catalogue_lien && (
            <a className="btn btn-noir btn-plein" href={lienValide(f.catalogue_lien)} target="_blank" rel="noreferrer">
              Ouvrir le catalogue en ligne
            </a>
          )}
          {f.catalogue_qr && (
            <div className="qr-bloc" style={{ display: 'grid', gap: 10 }}>
              <Vignette chemin={f.catalogue_qr} taille={96} onClick={() => setGrande({ liste: [f.catalogue_qr], i: 0 })} alt="QR code du catalogue" />
              <div className="aide" style={{ margin: 0 }}>
                {f.catalogue_lien ? 'QR code du catalogue (le lien a été lu automatiquement).' : 'QR code du catalogue : appuie dessus pour l’afficher en grand et le scanner.'}
              </div>
            </div>
          )}
          {images.length > 0 && (
            <div className="galerie-mini" style={{ flexWrap: 'wrap' }}>
              {images.map((x, i) => (
                <Vignette key={x.chemin} chemin={x.chemin} taille={76} onClick={() => setGrande({ liste: images.map((y) => y.chemin), i })} alt={`Page ${i + 1} du catalogue`} />
              ))}
            </div>
          )}
          {pdfs.map((x) => (
            <a key={x.chemin} className="lien-pdf" href={srcPhoto(x.chemin)} target="_blank" rel="noreferrer">
              📄 {x.nom || 'Catalogue PDF'}
            </a>
          ))}
        </div>
      )}
      {(f.carte_visite || []).length > 0 && (
        <div className="bloc">
          <h4>Carte de visite</h4>
          <div className="galerie-mini" style={{ flexWrap: 'wrap' }}>
            {f.carte_visite.map((c, i) => (
              <Vignette key={c} chemin={c} taille={110} onClick={() => setGrande({ liste: f.carte_visite, i })} alt={`Carte de visite ${i + 1}`} />
            ))}
          </div>
        </div>
      )}
      <div className="aide">Ajouté le {dateCourte(f.created_at)}</div>
      {grande && <PhotoGrande chemins={grande.liste} depart={grande.i} onFermer={() => setGrande(null)} />}
    </Feuille>
  );
}

const PUCE_LIGNE = { textAlign: 'left', height: 'auto', minHeight: 40, padding: '8px 12px', whiteSpace: 'normal', borderRadius: 12 };

// Transférer : fiche en PDF + fichiers du catalogue, par le menu Partager (WhatsApp, WeChat, Mail…)
// En 2 temps : « Préparer » télécharge les fichiers, puis « Envoyer » ouvre le partage
// (l'iPhone refuse d'ouvrir le partage si on attend trop longtemps après l'appui).
function TransfertFiche({ f, onFermer }) {
  const cat = (f.catalogue || []).map((x, i) => ({ x, i, nom: nomFichierCatalogue(x, i) }));
  const [choix, setChoix] = useState(() => new Set(['fiche', ...cat.map((c) => c.i)]));
  const [etat, setEtat] = useState('');
  const [prets, setPrets] = useState(null);
  const [erreur, setErreur] = useState('');
  const [liens, setLiens] = useState(null);

  const basculer = (k) => {
    setPrets(null);
    setLiens(null);
    setChoix((c) => {
      const n = new Set(c);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  };
  const choisis = cat.filter((c) => choix.has(c.i));
  const mo = (o) => `${(o / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;

  async function preparer() {
    setErreur('');
    setLiens(null);
    try {
      const fichiers = [];
      if (choix.has('fiche')) {
        setEtat('Création de la fiche PDF…');
        fichiers.push(await fichePdf(f, choisis.map((c) => c.nom)));
      }
      fichiers.push(...(await fichiersCatalogue(choisis, (k, n) => setEtat(`Téléchargement du catalogue ${k}/${n}…`))));
      setPrets(fichiers);
    } catch {
      setErreur('Un fichier n’a pas pu être téléchargé. Vérifie la connexion et réessaie.');
    }
    setEtat('');
  }

  async function envoyer() {
    const texte = texteFiche(f, choisis.map((c) => c.nom));
    try {
      if (prets.length && navigator.canShare?.({ files: prets })) {
        await navigator.share({ files: prets, title: f.nom, text: texte });
        return onFermer();
      }
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
    // Pas de partage de fichiers possible (ordinateur…) : liens de téléchargement
    setLiens(prets.map((x) => ({ nom: x.name, url: URL.createObjectURL(x) })));
    try {
      await navigator.clipboard.writeText(texte);
    } catch {
      /* rien */
    }
  }

  const total = prets ? prets.reduce((t, x) => t + x.size, 0) : 0;
  return (
    <Feuille
      titre="Transférer la fiche"
      onFermer={onFermer}
      pied={
        prets ? (
          <button type="button" className="btn btn-rouge btn-plein" onClick={envoyer}>
            Envoyer ({prets.length} fichier{prets.length > 1 ? 's' : ''}, {mo(total)})
          </button>
        ) : (
          <button type="button" className="btn btn-rouge btn-plein" disabled={!!etat || !choix.size} onClick={preparer}>
            {etat || 'Préparer l’envoi'}
          </button>
        )
      }
    >
      <div className="aide" style={{ marginTop: 0 }}>
        Choisis ce que tu envoies, puis « Préparer l’envoi » et « Envoyer » : le menu Partager s’ouvre (WhatsApp, WeChat, Mail…). Les infos de la fiche sont aussi mises en texte dans le message.
      </div>
      <div className="lab">Fichiers</div>
      <div className="puces" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
        <button type="button" className={choix.has('fiche') ? 'puce on' : 'puce'} aria-pressed={choix.has('fiche')} onClick={() => basculer('fiche')} style={PUCE_LIGNE}>
          {choix.has('fiche') ? '✓ ' : ''}Fiche du fournisseur (PDF : contacts, adresse, marques, carte de visite, QR)
        </button>
        {cat.map((c) => (
          <button key={c.x.chemin} type="button" className={choix.has(c.i) ? 'puce on' : 'puce'} aria-pressed={choix.has(c.i)} onClick={() => basculer(c.i)} style={PUCE_LIGNE}>
            {choix.has(c.i) ? '✓ ' : ''}
            {c.nom}
          </button>
        ))}
      </div>
      {!cat.length && <div className="aide">Pas de catalogue dans cette fiche.</div>}
      {erreur && <div className="bandeau erreur">{erreur}</div>}
      {liens && (
        <div className="bloc">
          <div className="aide" style={{ marginTop: 0 }}>
            Ici l’envoi direct n’est pas possible : télécharge les fichiers ci-dessous (le texte de la fiche est copié, colle-le dans ton message).
          </div>
          {liens.map((l) => (
            <a key={l.url} className="lien-pdf" href={l.url} download={l.nom}>
              ⬇️ {l.nom}
            </a>
          ))}
        </div>
      )}
    </Feuille>
  );
}

// Photo → base64 (réduite à 1600 px) pour la lecture de la carte
async function imageEnBase64(fichier) {
  const url = URL.createObjectURL(fichier);
  try {
    const img = await new Promise((ok, ko) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = ko;
      i.src = url;
    });
    const r = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * r);
    c.height = Math.round(img.naturalHeight * r);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return { b64: c.toDataURL('image/jpeg', 0.85).split(',')[1], type: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const lienValide = (t) => (/^https?:\/\//i.test(t) ? t : `https://${t}`);

// Ajouter sur WeChat : enregistre le QR dans Photos puis ouvre WeChat (scanner › album)
async function ajouterWechat(f) {
  await enregistrerQr(f);
  setTimeout(() => {
    window.location.href = 'weixin://';
  }, 400);
}

// Partage du QR WeChat vers « Enregistrer l'image » (iPhone) ; sinon ouverture de l'image
async function enregistrerQr(f) {
  const url = srcPhoto(f.wechat_qr);
  try {
    const blob = await (await fetch(url)).blob();
    const fichier = new File([blob], `wechat-${(f.nom || 'fournisseur').replace(/[^\w-]+/g, '-')}.jpg`, { type: blob.type || 'image/jpeg' });
    if (navigator.canShare?.({ files: [fichier] })) {
      await navigator.share({ files: [fichier], title: `QR WeChat ${f.nom}` });
      return;
    }
  } catch (e) {
    if (e?.name === 'AbortError') return;
  }
  window.open(url, '_blank');
}

function Info({ l, v }) {
  return (
    <div>
      <div className="lab">{l}</div>
      <div className="val">{v || '—'}</div>
    </div>
  );
}

function AjoutFichiers({ libelle, accept, onFichiers, grand, unSeul }) {
  const { preparerFichier } = useDonnees();
  const ref = useRef(null);
  const [occupe, setOccupe] = useState(false);
  return (
    <>
      <button type="button" className={grand ? 'bouton-photo grand' : 'bouton-photo'} onClick={() => ref.current?.click()} disabled={occupe}>
        <Icone.photo />
        <span>{occupe ? 'Préparation…' : libelle}</span>
      </button>
      <input
        ref={ref}
        type="file"
        accept={accept}
        multiple={!unSeul}
        hidden
        onChange={async (e) => {
          const fichiers = [...(e.target.files || [])];
          e.target.value = '';
          if (!fichiers.length) return;
          setOccupe(true);
          try {
            const res = [];
            for (const fi of fichiers) res.push({ ...(await preparerFichier(fi)), original: fi });
            onFichiers(res);
          } finally {
            setOccupe(false);
          }
        }}
      />
    </>
  );
}

function ModifierFournisseur({ f, toutesCats, salons, onFermer, onSupprime, peutSupprimer }) {
  const d = useDonnees();
  const [x, setX] = useState(() => ({
    nom: '',
    salon: lireSalon(),
    contact_nom: '',
    whatsapp: '',
    wechat: '',
    wechat_qr: null,
    adresse: '',
    ville: '',
    lat: null,
    lng: null,
    categories: [],
    marques: [],
    note: null,
    photos: [],
    catalogue: [],
    catalogue_qr: null,
    catalogue_lien: '',
    carte_visite: [],
    nom_chinois: '',
    telephone: '',
    email: '',
    site_web: '',
    produits: '',
    adresse_chinois: '',
    whatsapp_qr: null,
    whatsapp_lien: '',
    wechat_lien: '',
    ...f
  }));
  const [qrContact, setQrContact] = useState({});
  const [scan, setScan] = useState('');
  const [ops, setOps] = useState([]);
  const [erreur, setErreur] = useState('');
  const [autreCat, setAutreCat] = useState('');
  const [marquesTexte, setMarquesTexte] = useState(() => (f.marques || []).join(', '));
  const [gps, setGps] = useState('');
  const [qrMsg, setQrMsg] = useState('');
  const maj = (k) => (e) => setX((y) => ({ ...y, [k]: e.target.value }));
  const cats = [...new Set([...toutesCats, ...x.categories])];

  const basculerCat = (c) => setX((y) => ({ ...y, categories: y.categories.includes(c) ? y.categories.filter((z) => z !== c) : [...y.categories, c] }));

  const maPosition = () => {
    if (!navigator.geolocation) return setGps('Localisation indisponible sur ce téléphone.');
    setGps('Recherche de la position…');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setX((y) => ({ ...y, lat: Math.round(p.coords.latitude * 1e6) / 1e6, lng: Math.round(p.coords.longitude * 1e6) / 1e6 }));
        setGps('');
      },
      () => setGps('Position refusée ou introuvable. Autorise la localisation pour l’appli dans les réglages du téléphone.'),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  async function enregistrer() {
    if (!x.nom.trim()) return setErreur('Le nom du fournisseur est obligatoire.');
    const ligne = {
      ...x,
      nom: x.nom.trim(),
      salon: x.salon.trim() || null,
      catalogue_lien: (x.catalogue_lien || '').trim() || null,
      note: x.note || null,
      marques: listeMarques(marquesTexte)
    };
    garderSalon(ligne.salon);
    await d.enregistrerFournisseur(ligne, ops);
    onFermer();
  }

  return (
    <Feuille
      titre={f.id ? 'Modifier le fournisseur' : 'Nouveau fournisseur'}
      onFermer={onFermer}
      pied={
        <>
          {erreur && <div className="bandeau erreur">{erreur}</div>}
          <div className={f.id && peutSupprimer ? 'deux' : ''}>
            {f.id && peutSupprimer && (
              <button
                type="button"
                className="btn btn-danger"
                onClick={async () => {
                  if (!window.confirm(`Supprimer ${f.nom} ?`)) return;
                  await d.supprimerFournisseur(f.id);
                  onSupprime();
                }}
              >
                Supprimer
              </button>
            )}
            <button type="button" className="btn btn-rouge btn-plein" onClick={enregistrer}>
              Enregistrer
            </button>
          </div>
        </>
      }
    >
      <div className="scan-carte">
        <div className="scan-titre">📇 Carte de visite</div>
        {(x.carte_visite || []).length > 0 && (
          <div className="galerie-mini" style={{ flexWrap: 'wrap' }}>
            {x.carte_visite.map((c) => (
              <div key={c} className="avec-x">
                <Vignette chemin={c} taille={90} alt="Carte de visite" />
                <button type="button" className="retirer" aria-label="Retirer cette photo de carte" onClick={() => setX((y) => ({ ...y, carte_visite: y.carte_visite.filter((z) => z !== c) }))}>
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
        <AjoutFichiers
          grand={!(x.carte_visite || []).length}
          accept="image/*"
          libelle={(x.carte_visite || []).length ? 'Scanner une autre face' : 'Scanner une carte de visite'}
          onFichiers={async (res) => {
            setX((y) => ({ ...y, carte_visite: [...(y.carte_visite || []), ...res.map((r) => r.chemin)] }));
            setOps((o) => [...o, ...res.map((r) => r.op)]);
            setScan('Lecture et traduction de la carte…');
            try {
              const images = await Promise.all(res.map((r) => imageEnBase64(r.original)));
              const r = await appelFonction('carte-visite', { images });
              const c = r.champs || {};
              setX((y) => {
                const z = { ...y };
                for (const k of ['nom', 'nom_chinois', 'contact_nom', 'telephone', 'whatsapp', 'wechat', 'email', 'site_web', 'adresse', 'adresse_chinois', 'ville', 'produits']) {
                  const v = typeof c[k] === 'string' ? c[k].trim() : '';
                  if (v && v.toLowerCase() !== 'null' && !String(y[k] || '').trim()) {
                    z[k] = v;
                  }
                }
                return z;
              });
              setScan('Carte lue et traduite ✓ Choisis la catégorie toi-même, vérifie les champs puis enregistre.');
            } catch (e) {
              const m = String(e?.message || e);
              setScan(
                m.includes('CLE_MANQUANTE')
                  ? 'La photo de la carte est gardée, mais la lecture automatique n’est pas encore activée (clé Claude à ajouter une fois).'
                  : m.includes('CLE_INVALIDE')
                    ? 'La photo est gardée, mais la clé Claude est refusée : vérifie la clé dans les réglages du serveur.'
                    : `La photo est gardée, mais je n’ai pas pu lire la carte : ${m}`
              );
            }
          }}
        />
        {scan && <div className="aide">{scan}</div>}
        {!scan && <div className="aide">Prends la carte en photo (recto, puis verso si besoin) : tout se remplit et se traduit en français. La catégorie, c’est toi qui la choisis.</div>}
      </div>

      <div className="lab">Photos du stand</div>
      {x.photos.length > 0 && (
        <div className="galerie-mini" style={{ flexWrap: 'wrap' }}>
          {x.photos.map((c) => (
            <div key={c} className="avec-x">
              <Vignette chemin={c} taille={76} alt="Photo du stand" />
              <button type="button" className="retirer" aria-label="Retirer cette photo" onClick={() => setX((y) => ({ ...y, photos: y.photos.filter((z) => z !== c) }))}>
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      <AjoutFichiers
        grand={!x.photos.length}
        accept="image/*"
        libelle={x.photos.length ? 'Ajouter des photos' : 'Photo du stand'}
        onFichiers={(res) => {
          setX((y) => ({ ...y, photos: [...y.photos, ...res.map((r) => r.chemin)] }));
          setOps((o) => [...o, ...res.map((r) => r.op)]);
        }}
      />

      <Champ label="Nom du fournisseur">
        <input value={x.nom} onChange={maj('nom')} placeholder="Ex. Danyang Auto Lamp Co." />
      </Champ>
      <Champ label="Nom en chinois">
        <input value={x.nom_chinois || ''} onChange={maj('nom_chinois')} placeholder="Rempli par la carte de visite" />
      </Champ>
      <Champ label="Ce qu'ils vendent">
        <input value={x.produits || ''} onChange={maj('produits')} placeholder="Ex. phares adaptables, feux arrière" />
      </Champ>
      <Champ label="Marques (séparées par des virgules)">
        <input value={marquesTexte} onChange={(e) => setMarquesTexte(e.target.value)} placeholder="Ex. BMW, Mercedes — ou « Toutes marques »" />
      </Champ>
      <Champ label="Salon où tu l'as rencontré">
        <input value={x.salon || ''} onChange={maj('salon')} list="liste-salons" />
        <datalist id="liste-salons">
          {[...new Set([SALON_DEFAUT, ...salons])].map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </Champ>

      <div className="lab">Catégories</div>
      <div className="puces">
        {cats.map((c) => (
          <button key={c} type="button" className={x.categories.includes(c) ? 'puce on' : 'puce'} aria-pressed={x.categories.includes(c)} onClick={() => basculerCat(c)}>
            {c}
          </button>
        ))}
      </div>
      <Champ label="Autre catégorie">
      <div className="avec-bouton">
        <input value={autreCat} onChange={(e) => setAutreCat(e.target.value)} placeholder="Ex. Pneus" />
        <button
          type="button"
          className="petit-bouton neutre"
          disabled={!autreCat.trim()}
          onClick={() => {
            const c = autreCat.trim();
            setX((y) => ({ ...y, categories: y.categories.includes(c) ? y.categories : [...y.categories, c] }));
            setAutreCat('');
          }}
        >
          Ajouter
        </button>
      </div>
      </Champ>

      <Champ label="Nom du contact">
        <input value={x.contact_nom || ''} onChange={maj('contact_nom')} />
      </Champ>
      <div className="deux">
        <Champ label="WhatsApp">
          <input value={x.whatsapp || ''} onChange={maj('whatsapp')} inputMode="tel" placeholder="+86 138…" />
          {!String(x.whatsapp || '').trim() && String(x.telephone || '').trim() && (
            <button
              type="button"
              className="lien-btn"
              style={{ padding: '4px 0', fontSize: 12 }}
              onClick={() => setX((y) => ({ ...y, whatsapp: String(y.telephone).split(/\s*\/\s*/)[0].trim() }))}
            >
              Même numéro que le téléphone
            </button>
          )}
        </Champ>
        <Champ label="WeChat (ID, si tu l'as)">
          <input value={x.wechat || ''} onChange={maj('wechat')} autoCapitalize="off" autoCorrect="off" />
        </Champ>
      </div>
      <div className="deux">
        <Champ label="Téléphone">
          <input value={x.telephone || ''} onChange={maj('telephone')} inputMode="tel" />
        </Champ>
        <Champ label="E-mail">
          <input value={x.email || ''} onChange={maj('email')} inputMode="email" autoCapitalize="off" autoCorrect="off" />
        </Champ>
      </div>
      <Champ label="Site web">
        <input value={x.site_web || ''} onChange={maj('site_web')} inputMode="url" autoCapitalize="off" autoCorrect="off" />
      </Champ>
      <div className="lab">QR code WhatsApp</div>
      {x.whatsapp_qr ? (
        <div className="avec-x" style={{ justifySelf: 'start' }}>
          <Vignette chemin={x.whatsapp_qr} taille={110} alt="QR code WhatsApp" />
          <button type="button" className="retirer" aria-label="Retirer le QR WhatsApp" onClick={() => setX((y) => ({ ...y, whatsapp_qr: null, whatsapp_lien: '' }))}>
            ×
          </button>
        </div>
      ) : (
        <AjoutFichiers
          accept="image/*"
          unSeul
          libelle="Photo du QR WhatsApp"
          onFichiers={async (res) => {
            setX((y) => ({ ...y, whatsapp_qr: res[0].chemin }));
            setOps((o) => [...o, res[0].op]);
            setQrContact((q) => ({ ...q, wa: 'Lecture du QR…' }));
            const lu = await lireQr(res[0].original);
            if (lu && /wa\.me|whatsapp\.com/i.test(lu)) {
              const num = (lu.match(/wa\.me\/(\+?\d{6,})/i) || [])[1];
              setX((y) => ({ ...y, whatsapp_lien: lu, whatsapp: y.whatsapp || (num ? `+${num.replace(/^\+/, '')}` : y.whatsapp) }));
              setQrContact((q) => ({
                ...q,
                wa: num
                  ? 'QR WhatsApp lu ✓ Numéro ajouté. Le bouton WhatsApp ouvrira directement la discussion.'
                  : 'QR WhatsApp lu ✓ Le bouton WhatsApp ouvrira la discussion, mais ce QR ne contient pas le numéro : tape-le dans la case WhatsApp si tu l’as.'
              }));
            } else {
              setQrContact((q) => ({ ...q, wa: lu ? 'Ce QR n’est pas un QR WhatsApp.' : 'QR illisible : reprends la photo plus près, bien nette.' }));
            }
          }}
        />
      )}
      {qrContact.wa && <div className="aide">{qrContact.wa}</div>}
      <div className="lab">QR code WeChat</div>
      {x.wechat_qr ? (
        <div className="avec-x" style={{ justifySelf: 'start' }}>
          <Vignette chemin={x.wechat_qr} taille={110} alt="QR code WeChat" />
          <button type="button" className="retirer" aria-label="Retirer le QR code" onClick={() => setX((y) => ({ ...y, wechat_qr: null }))}>
            ×
          </button>
        </div>
      ) : (
        <AjoutFichiers
          accept="image/*"
          unSeul
          libelle="Photo ou capture du QR WeChat"
          onFichiers={async (res) => {
            setX((y) => ({ ...y, wechat_qr: res[0].chemin }));
            setOps((o) => [...o, res[0].op]);
            setQrContact((q) => ({ ...q, wc: 'Lecture du QR…' }));
            const lu = await lireQr(res[0].original);
            if (lu && /wechat\.com|weixin\.qq\.com|wxp:\/\//i.test(lu)) {
              setX((y) => ({ ...y, wechat_lien: lu }));
              setQrContact((q) => ({ ...q, wc: 'QR WeChat lu et vérifié ✓' }));
            } else {
              setQrContact((q) => ({ ...q, wc: lu ? 'Ce QR n’est pas un QR WeChat de contact.' : 'QR illisible : reprends la photo plus près, bien nette (la photo est gardée).' }));
            }
          }}
        />
      )}
      {qrContact.wc && <div className="aide">{qrContact.wc}</div>}
      <div className="aide" style={{ marginTop: -4 }}>Prends en photo le QR affiché sur son téléphone (ou fais une capture d'écran).</div>
      <Champ label="Adresse">
        <textarea value={x.adresse || ''} onChange={maj('adresse')} rows={2} />
      </Champ>
      <Champ label="Adresse en chinois (pour le taxi)">
        <textarea value={x.adresse_chinois || ''} onChange={maj('adresse_chinois')} rows={2} />
      </Champ>
      <Champ label="Ville">
        <input value={x.ville || ''} onChange={maj('ville')} placeholder="Ex. Danyang, Guangzhou, Ningbo…" list="liste-villes" />
        <datalist id="liste-villes">
          {[...new Set((d.fournisseurs || []).map((y) => y.ville).filter(Boolean))].map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      </Champ>
      <div className="avec-bouton">
        <span style={{ flex: 1, fontSize: 14 }}>{x.lat != null ? '📍 Position GPS enregistrée' : 'Pas de position GPS'}</span>
        {x.lat != null ? (
          <button type="button" className="petit-bouton neutre" onClick={() => setX((y) => ({ ...y, lat: null, lng: null }))}>
            Retirer
          </button>
        ) : (
          <button type="button" className="petit-bouton neutre" onClick={maPosition}>
            Ma position ici
          </button>
        )}
      </div>
      {gps && <div className="aide">{gps}</div>}

      <div className="lab">Note</div>
      <Etoiles valeur={x.note} onChange={(n) => setX((y) => ({ ...y, note: n }))} />

      <div className="lab">Catalogue</div>
      {x.catalogue_qr ? (
        <div className="avec-x" style={{ justifySelf: 'start' }}>
          <Vignette chemin={x.catalogue_qr} taille={110} alt="QR code du catalogue" />
          <button type="button" className="retirer" aria-label="Retirer le QR code du catalogue" onClick={() => setX((y) => ({ ...y, catalogue_qr: null }))}>
            ×
          </button>
        </div>
      ) : (
        <AjoutFichiers
          accept="image/*"
          unSeul
          libelle="Photo du QR code du catalogue"
          onFichiers={async (res) => {
            setX((y) => ({ ...y, catalogue_qr: res[0].chemin }));
            setOps((o) => [...o, res[0].op]);
            setQrMsg('Lecture du QR code…');
            const lu = await lireQr(res[0].original);
            if (lu) {
              setX((y) => ({ ...y, catalogue_lien: y.catalogue_lien || lu }));
              setQrMsg('Lien du catalogue trouvé ✓');
            } else {
              setQrMsg('Je n’arrive pas à lire ce QR code : la photo est gardée, tu pourras le scanner plus tard.');
            }
          }}
        />
      )}
      {qrMsg && <div className="aide">{qrMsg}</div>}
      <Champ label="Lien du catalogue">
        <div className="avec-bouton">
          <input value={x.catalogue_lien || ''} onChange={maj('catalogue_lien')} inputMode="url" autoCapitalize="off" autoCorrect="off" placeholder="Copie le lien dans WeChat / WhatsApp puis « Coller »" />
          <button
            type="button"
            className="petit-bouton"
            onClick={async () => {
              try {
                const t = await navigator.clipboard.readText();
                const l = premierLien(t);
                if (l) {
                  setX((y) => ({ ...y, catalogue_lien: l }));
                  setQrMsg('Lien collé ✓');
                } else setQrMsg('Aucun lien dans ce que tu as copié.');
              } catch {
                setQrMsg('Le téléphone a refusé le collage : appuie longtemps dans la case puis « Coller ».');
              }
            }}
          >
            Coller le lien
          </button>
        </div>
      </Champ>
      <div className="lab">Pages ou PDF du catalogue</div>
      {x.catalogue.length > 0 && (
        <div className="galerie-mini" style={{ flexWrap: 'wrap' }}>
          {x.catalogue.map((c) => (
            <div key={c.chemin} className="avec-x">
              {c.type === 'pdf' ? <div className="vignette pdf">PDF</div> : <Vignette chemin={c.chemin} taille={76} alt="Page du catalogue" />}
              <button type="button" className="retirer" aria-label="Retirer" onClick={() => setX((y) => ({ ...y, catalogue: y.catalogue.filter((z) => z.chemin !== c.chemin) }))}>
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      <AjoutFichiers
        accept="image/*,application/pdf"
        libelle="Ajouter des pages ou un PDF"
        onFichiers={(res) => {
          setX((y) => ({ ...y, catalogue: [...y.catalogue, ...res.map((r) => ({ chemin: r.chemin, type: r.type, nom: r.nom }))] }));
          setOps((o) => [...o, ...res.map((r) => r.op)]);
        }}
      />
    </Feuille>
  );
}
