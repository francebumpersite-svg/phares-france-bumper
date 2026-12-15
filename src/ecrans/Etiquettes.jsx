// Onglet « Étiquettes » : base des étiquettes de phares d'origine réparés.
// Sélecteur (on tape le modèle ou la référence) → l'étiquette sort → Imprimer (menu Partager : Imprimer / appli Brother).
// Création depuis une photo de l'ancienne étiquette (lecture des codes carrés + lecture des textes par Claude),
// puis éditeur au millimètre (déplacer au doigt, flèches, tailles).
import { useEffect, useMemo, useRef, useState } from 'react';
import { srcPhoto, useDonnees } from '../lib/donnees.jsx';
import { appelFonction, supabase, urlPhoto } from '../lib/supabase.js';
import { COTES, libelleCote, uid } from '../lib/outils.js';
import { Champ, Icone, Interrupteur, Segments, Vide } from '../composants/ui.jsx';
import DessinEtiquette, { svgImpression } from '../composants/DessinEtiquette.jsx';
import {
  FORMATS_BARRES,
  LIBELLES_ELEMENT,
  MARQUES_ETIQUETTE,
  arrondi,
  avertissements,
  boiteElement,
  canvasEnBase64,
  canvasEnBlob,
  detecterEtiquette,
  chargerImage,
  correspond,
  elementsDepuisLecture,
  imagesPourImpression,
  lireCodesCarres,
  logoNet,
  mettreAEchelle,
  taillesConnues,
  NIVEAUX_GRAS,
  niveauGras,
  nomFichier,
  nouvelElement,
  nouvelleEtiquette,
  partagerFichier,
  pdfEtiquette,
  imageTsc,
  lireRouleauTsc,
  garderRouleauTsc,
  lireRemplir,
  garderRemplir,
  echelleRemplir,
  redresser,
  orienterEtiquette,
  quartDeTour,
  texteProche,
  svgEnCanvas,
  tourner
} from '../lib/etiquettes.js';

const MARCHES = { europe: 'Europe', conduite_droite: 'Conduite à droite (UK…)', usa: 'USA' };
const urlGoogle = (ref, images = false) => `https://www.google.com/search?q=${encodeURIComponent(`${ref} phare`)}${images ? '&tbm=isch' : ''}`;

// Côté en grand : gauche = côté conducteur, droit = côté passager (voiture française)
function GrandCote({ cote }) {
  if (cote !== 'gauche' && cote !== 'droit') return <div className="etq-cote inconnu">Côté non indiqué</div>;
  return (
    <div className={`etq-cote ${cote}`}>
      <span className="etq-cote-fleche" aria-hidden="true">
        {cote === 'gauche' ? '◀' : '▶'}
      </span>
      <span>
        <strong>PHARE {cote === 'gauche' ? 'GAUCHE' : 'DROIT'}</strong>
        <small>{cote === 'gauche' ? 'côté conducteur' : 'côté passager'}</small>
      </span>
    </div>
  );
}

function AlerteMarche({ marche, indices }) {
  if (!marche || marche === 'europe') return null;
  return (
    <div className="bandeau erreur etq-marche">
      <strong>⚠️ {marche === 'usa' ? 'Phare américain (USA)' : 'Phare conduite à droite'} : ne se vend pas en Europe.</strong>
      {indices && <div>Indices sur l’étiquette : {indices}</div>}
    </div>
  );
}

// Une seule référence avec un seul bouton ; les autres numéros lus restent cachés (on peut les déplier)
function BoutonsGoogle({ refs }) {
  const [autres, setAutres] = useState(false);
  const vus = new Set();
  const liste = [];
  for (const r of refs || []) {
    const t = String(r || '').trim();
    const cle = t.replace(/[\s.\-/]/g, '').toUpperCase();
    if (!t || vus.has(cle)) continue;
    vus.add(cle);
    liste.push(t);
  }
  if (!liste.length) return null;
  const ligne = (r) => (
    <div key={r} className="etq-google-ligne">
      <span className="etq-ref">{r}</span>
      <a className="btn" href={urlGoogle(r)} target="_blank" rel="noreferrer">
        🔎 Vérifier sur Google
      </a>
    </div>
  );
  return (
    <div className="etq-google">
      {ligne(liste[0])}
      {liste.length > 1 && (
        <>
          <button type="button" className="lien-btn" style={{ justifySelf: 'start', padding: 0 }} onClick={() => setAutres((v) => !v)}>
            {autres ? 'Cacher les autres numéros' : `Autres numéros lus sur l’étiquette (${liste.length - 1})`}
          </button>
          {autres && liste.slice(1).map(ligne)}
        </>
      )}
    </div>
  );
}

const titreEtiquette = (e) => [e.marque, e.modele].filter(Boolean).join(' ') || 'Étiquette';
const nombreOuNull = (v) => {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};

export default function Etiquettes() {
  const d = useDonnees();
  const role = d.profil?.role;
  const peutModifier = role === 'admin' || role === 'vendeur';
  const etiquettes = d.etiquettes || [];
  const [vue, setVue] = useState({ type: 'liste' });

  const enregistrer = async (et, ops) => {
    const l = await d.enregistrerEtiquette(et, ops);
    setVue({ type: 'fiche', id: l.id });
  };

  if (vue.type === 'creation')
    return <Creation onAnnuler={() => setVue({ type: 'liste' })} onPret={(et, ops) => setVue({ type: 'edition', et, ops })} onOuvrir={(id) => setVue({ type: 'fiche', id })} />;
  if (vue.type === 'edition')
    return <Editeur initial={vue.et} opsDepart={vue.ops || []} onAnnuler={() => setVue(vue.et.id ? { type: 'fiche', id: vue.et.id } : { type: 'liste' })} onEnregistrer={enregistrer} />;
  if (vue.type === 'fiche') {
    const et = etiquettes.find((e) => e.id === vue.id);
    if (et)
      return (
        <Fiche
          et={et}
          peutModifier={peutModifier}
          peutSupprimer={role === 'admin'}
          onRetour={() => setVue({ type: 'liste' })}
          onModifier={() => setVue({ type: 'edition', et })}
          onDupliquer={() => {
            const { id: _id, created_at: _c, cree_par: _p, updated_at: _u, ...copie } = et;
            setVue({ type: 'edition', et: { ...copie, elements: (et.elements || []).map((x) => ({ ...x, id: uid() })), note: copie.note || '' } });
          }}
          onSupprimer={async () => {
            if (!window.confirm('Supprimer cette étiquette pour toute l’équipe ?')) return;
            await d.supprimerEtiquette(et.id);
            setVue({ type: 'liste' });
          }}
        />
      );
  }
  return <Liste etiquettes={etiquettes} peutModifier={peutModifier} onOuvrir={(id) => setVue({ type: 'fiche', id })} onNouvelle={() => setVue({ type: 'creation' })} />;
}

// ------------------------------------------------------------------ Sélecteur
function Liste({ etiquettes, peutModifier, onOuvrir, onNouvelle }) {
  const [q, setQ] = useState('');
  const [marque, setMarque] = useState('');
  const marques = useMemo(() => [...new Set(etiquettes.map((e) => e.marque).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')), [etiquettes]);
  const liste = useMemo(
    () =>
      etiquettes
        .filter((e) => (!marque || e.marque === marque) && correspond(e, q))
        .sort((a, b) => `${a.marque} ${a.modele} ${a.cote}`.localeCompare(`${b.marque} ${b.modele} ${b.cote}`, 'fr')),
    [etiquettes, q, marque]
  );
  return (
    <>
      <div className="outils">
        <label className="recherche">
          <Icone.loupe />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Modèle ou référence (ex. Classe A, A117 906…)" aria-label="Chercher une étiquette" />
        </label>
        {marques.length > 1 && (
          <div className="puces" role="group" aria-label="Marques">
            <button type="button" className={marque ? 'puce' : 'puce on'} onClick={() => setMarque('')}>
              Toutes
            </button>
            {marques.map((m) => (
              <button key={m} type="button" className={marque === m ? 'puce on' : 'puce'} onClick={() => setMarque(marque === m ? '' : m)}>
                {m}
              </button>
            ))}
          </div>
        )}
        {peutModifier && (
          <button type="button" className="btn btn-rouge btn-plein" onClick={onNouvelle}>
            + Nouvelle étiquette
          </button>
        )}
      </div>
      <main>
        {!liste.length ? (
          etiquettes.length ? (
            <Vide titre="Aucune étiquette trouvée" texte="Essaie avec une partie du modèle ou de la référence." />
          ) : (
            <Vide titre="Pas encore d’étiquette" texte="Crée la première à partir d’une photo de l’ancienne étiquette." />
          )
        ) : (
          <div className="liste">
            {liste.map((e) => (
              <button key={e.id} type="button" className="carte etq-carte" onClick={() => onOuvrir(e.id)}>
                <div className="etq-mini">
                  <DessinEtiquette et={e} />
                </div>
                <div className="corps">
                  <div className="titre">{titreEtiquette(e)}</div>
                  <div className="details">
                    {[e.annees, e.cote ? libelleCote(e.cote) : null, e.type_eclairage].filter(Boolean).join(' · ')}
                  </div>
                  {e.ref && <div className="etq-ref">{e.ref}</div>}
                  {e.marche && e.marche !== 'europe' && <div className="etq-pastille-marche">⚠️ {e.marche === 'usa' ? 'USA' : 'Conduite à droite'}</div>}
                </div>
              </button>
            ))}
          </div>
        )}
      </main>
    </>
  );
}

// ------------------------------------------------------------------ Fiche + impression
function Fiche({ et, peutModifier, peutSupprimer, onRetour, onModifier, onDupliquer, onSupprimer }) {
  const [copies, setCopies] = useState(1);
  const [pret, setPret] = useState(null); // { pdf, png }
  const [etat, setEtat] = useState('');
  const [grande, setGrande] = useState(false);
  const [forcer, setForcer] = useState(false);
  const [rouleau, setRouleau] = useState(() => lireRouleauTsc()); // taille du rouleau dans la TSC (mm)
  const [remplir, setRemplir] = useState(() => lireRemplir()); // agrandir l'étiquette pour remplir le rouleau
  const [lienTsc, setLienTsc] = useState(''); // lien de l'image à ouvrir dans TSC Mobile Utility → Web Print
  const [copie, setCopie] = useState(false);
  const horsEurope = et.marche && et.marche !== 'europe';
  const alertes = useMemo(() => avertissements(et), [et]);
  const W = Number(et.largeur_mm);
  const H = Number(et.hauteur_mm);

  // Le PDF est préparé à l'avance : le bouton Imprimer ouvre tout de suite le menu Partager (obligatoire sur iPhone)
  useEffect(() => {
    let fini = false;
    setPret(null);
    setEtat('Préparation de l’étiquette…');
    (async () => {
      try {
        const images = await imagesPourImpression(et);
        const svg = await svgImpression(et, images);
        // Agrandie : dessin en plus haute définition pour rester net une fois agrandi
        const k = remplir ? echelleRemplir(W, H, rouleau) : 1;
        const canvas = await svgEnCanvas(svg, W, H, Math.round(600 * Math.min(2, Math.max(1, k))));
        setLienTsc('');
        const [pdf, png, jpg] = await Promise.all([
          pdfEtiquette(canvas, W, H, copies, remplir ? rouleau : null),
          canvasEnBlob(canvas),
          imageTsc(canvas, W, H, rouleau, 600, remplir)
        ]);
        if (!fini) {
          setPret({ pdf, png, jpg });
          setEtat('');
        }
      } catch (e) {
        if (!fini) setEtat(`Impossible de préparer l’étiquette : ${e.message || e}`);
      }
    })();
    return () => {
      fini = true;
    };
  }, [et, copies, W, H, rouleau, remplir]);

  const base = nomFichier(et) || 'Etiquette';
  return (
    <main className="etq">
      <button type="button" className="lien-btn" onClick={onRetour}>
        ‹ Toutes les étiquettes
      </button>
      <div className="etq-tete">
        <h2 className="etq-titre">{titreEtiquette(et)}</h2>
        <div className="details">{[et.annees, et.cote ? libelleCote(et.cote) : null, et.type_eclairage].filter(Boolean).join(' · ')}</div>
        {et.ref && <div className="etq-ref grand">{et.ref}</div>}
      </div>
      <GrandCote cote={et.cote} />
      <AlerteMarche marche={et.marche} indices={et.infos?.indices_marche} />

      <button type="button" className="etq-apercu" onClick={() => setGrande(true)} aria-label="Agrandir l’étiquette">
        <DessinEtiquette et={et} />
      </button>
      <div className="aide" style={{ textAlign: 'center' }}>
        Taille : {W} × {H} mm
      </div>

      {alertes.length > 0 && (
        <div className="bandeau attention">
          {alertes.map((a) => (
            <div key={a}>⚠️ {a}</div>
          ))}
        </div>
      )}

      <div className="bloc">
        <div className="etq-qte">
          <span className="lab">Nombre d’étiquettes</span>
          <div className="etq-pas">
            <button type="button" className="btn" onClick={() => setCopies((c) => Math.max(1, c - 1))} aria-label="Une de moins">
              −
            </button>
            <strong aria-live="polite">{copies}</strong>
            <button type="button" className="btn" onClick={() => setCopies((c) => Math.min(50, c + 1))} aria-label="Une de plus">
              +
            </button>
          </div>
        </div>
        <div className="lab">Vérifier que c’est le bon phare</div>
        <BoutonsGoogle refs={[et.ref, ...(et.infos?.refs || [])]} />
        {horsEurope && (
          <div className="etq-ligne">
            <span>J’ai vérifié, imprimer quand même</span>
            <Interrupteur actif={forcer} onChange={setForcer} label="Imprimer quand même" />
          </div>
        )}
        <button
          type="button"
          className="btn btn-plein"
          disabled={!pret || (horsEurope && !forcer)}
          onClick={() => partagerFichier(pret.jpg, `${base}.jpg`, 'image/jpeg')}
        >
          📤 Partager l’image de l’étiquette
        </button>
        <button
          type="button"
          className="btn btn-plein etq-imprimer"
          style={{ marginTop: 8 }}
          disabled={!pret || (horsEurope && !forcer)}
          onClick={() => partagerFichier(pret.pdf, `${base}.pdf`, 'application/pdf')}
        >
          🖨️ {!pret ? 'Préparation…' : horsEurope && !forcer ? 'Imprimer (vérifie d’abord)' : 'Autre imprimante (AirPrint / PDF)'}
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, flexWrap: 'wrap', fontSize: 14 }}>
          <span>Rouleau dans la TSC :</span>
          <input
            inputMode="decimal"
            aria-label="Largeur du rouleau en mm"
            style={{ width: 64 }}
            value={rouleau.l}
            onChange={(e) => {
              const r = { ...rouleau, l: e.target.value.replace(',', '.') };
              setRouleau(r);
              if (Number(r.l) > 0 && Number(r.h) > 0) garderRouleauTsc(r);
            }}
          />
          <span>×</span>
          <input
            inputMode="decimal"
            aria-label="Hauteur du rouleau en mm"
            style={{ width: 64 }}
            value={rouleau.h}
            onChange={(e) => {
              const r = { ...rouleau, h: e.target.value.replace(',', '.') };
              setRouleau(r);
              if (Number(r.l) > 0 && Number(r.h) > 0) garderRouleauTsc(r);
            }}
          />
          <span>mm</span>
        </div>
        <div className="etq-ligne">
          <span>Agrandir pour remplir l’étiquette du rouleau</span>
          <Interrupteur
            actif={remplir}
            onChange={(v) => {
              setRemplir(v);
              garderRemplir(v);
            }}
            label="Agrandir pour remplir l’étiquette du rouleau"
          />
        </div>
        {remplir && W > 0 && H > 0 && Number(rouleau.l) > 0 && Number(rouleau.h) > 0 && (
          <div className="aide">
            L’étiquette ({W} × {H} mm) sera imprimée à {Math.round(echelleRemplir(W, H, rouleau) * 100)} % au centre du rouleau de {rouleau.l} × {rouleau.h} mm (textes, codes et logos dans les mêmes proportions). Le PDF fait alors {rouleau.l} × {rouleau.h} mm.
          </div>
        )}
        {!remplir && W > 0 && H > 0 && (Number(rouleau.l) < W || Number(rouleau.h) < H) && (
          <div className="aide" style={{ color: '#c92a2a' }}>
            L’étiquette fait {W} × {H} mm : elle sera réduite à {Math.round(Math.min(Number(rouleau.l) / W, Number(rouleau.h) / H) * 100)} % pour tenir sur le rouleau de {rouleau.l} × {rouleau.h} mm. Pour la taille réelle, il faut un rouleau d’au moins {W} × {H} mm.
          </div>
        )}
        <div className="bloc" style={{ marginTop: 10, padding: 10 }}>
          <div className="lab" style={{ marginTop: 0 }}>Imprimante TSC (Bluetooth)</div>
          {!lienTsc ? (
            <button
              type="button"
              className="btn btn-rouge btn-plein"
              disabled={!pret || (horsEurope && !forcer)}
              onClick={async () => {
                setEtat('Préparation du lien…');
                const chemin = `impression-tsc/${new Date().toISOString().slice(0, 7)}/${uid()}.jpg`;
                const { error } = await supabase.storage.from('photos').upload(chemin, pret.jpg, { contentType: 'image/jpeg' });
                setEtat('');
                if (error) return window.alert(`Lien impossible : ${error.message}`);
                setCopie(false);
                setLienTsc(urlPhoto(chemin));
              }}
            >
              🔗 1. Préparer le lien pour la TSC
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-rouge btn-plein"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(lienTsc);
                  setCopie(true);
                } catch {
                  window.prompt('Copie ce lien :', lienTsc);
                }
              }}
            >
              {copie ? '✅ Lien copié' : '📋 2. Copier le lien'}
            </button>
          )}
          <div className="aide" style={{ marginBottom: 0 }}>
            3. Ouvre <strong>TSC Mobile Utility</strong> (imprimante connectée) → <strong>Print</strong> → <strong>Web Print</strong>.
            <br />
            4. Colle le lien dans la barre d’adresse et valide : l’étiquette s’affiche.
            <br />
            5. Appuie sur ✓ en bas à gauche, puis sur l’imprimante. Coche « Auto Resize », 300dpi.
          </div>
        </div>
        <div className="aide">
          <strong>Ne pas utiliser « TSC Web Print » du menu Partager</strong> : il imprime une capture d’écran noire.
          <br />
          <strong>Autre imprimante</strong> : « Imprimer » puis choisis l’imprimante (AirPrint) ou son appli.
        </div>
        <button type="button" className="lien-btn" disabled={!pret} onClick={() => partagerFichier(pret.png, `${base}.png`, 'image/png')}>
          Envoyer en image grande qualité (PNG)
        </button>
        {etat && <div className="aide">{etat}</div>}
      </div>

      {et.note && (
        <div className="bloc">
          <div className="lab">Note</div>
          <div>{et.note}</div>
        </div>
      )}

      {et.photo_origine && (
        <div className="bloc">
          <div className="lab">Photo de l’ancienne étiquette</div>
          <img className="etq-photo" src={srcPhoto(et.photo_origine)} alt="Ancienne étiquette" loading="lazy" />
        </div>
      )}

      {peutModifier && (
        <div className="etq-actions">
          <button type="button" className="btn btn-noir" onClick={onModifier}>
            Modifier
          </button>
          <button type="button" className="btn" onClick={onDupliquer}>
            Copier pour un autre phare
          </button>
          {peutSupprimer && (
            <button type="button" className="btn btn-danger" onClick={onSupprimer}>
              Supprimer
            </button>
          )}
        </div>
      )}

      {grande && (
        <div className="etq-plein" onClick={() => setGrande(false)} role="dialog" aria-label="Étiquette en grand">
          <DessinEtiquette et={et} />
          <div className="aide" style={{ color: '#ddd' }}>
            Touche pour fermer
          </div>
        </div>
      )}
    </main>
  );
}

// ------------------------------------------------------------------ Photo : appareil photo ou photothèque
function ChoixPhoto({ onFichier, grand }) {
  const camera = useRef(null);
  const galerie = useRef(null);
  const recu = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) onFichier(f);
  };
  return (
    <div className={grand ? 'etq-choix-photo grand' : 'etq-choix-photo'}>
      <button type="button" className="bouton-photo" onClick={() => camera.current?.click()}>
        <Icone.photo />
        <span>Prendre une photo</span>
      </button>
      <button type="button" className="bouton-photo" onClick={() => galerie.current?.click()}>
        <span aria-hidden="true" style={{ fontSize: 22 }}>
          🖼️
        </span>
        <span>Choisir dans mes photos</span>
      </button>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={recu} />
      <input ref={galerie} type="file" accept="image/*" hidden onChange={recu} />
    </div>
  );
}

// ------------------------------------------------------------------ Infos du phare
function InfosPhare({ et, set }) {
  const autre = et.marque && !MARQUES_ETIQUETTE.includes(et.marque);
  return (
    <>
      <Champ label="Marque">
        <select value={autre ? '__autre' : et.marque || ''} onChange={(e) => set({ marque: e.target.value === '__autre' ? ' ' : e.target.value })}>
          <option value="">Choisir…</option>
          {MARQUES_ETIQUETTE.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
          <option value="__autre">Autre marque…</option>
        </select>
      </Champ>
      {autre && (
        <Champ label="Nom de la marque">
          <input value={et.marque.trim()} onChange={(e) => set({ marque: e.target.value || ' ' })} />
        </Champ>
      )}
      <div className="deux">
        <Champ label="Modèle">
          <input value={et.modele || ''} onChange={(e) => set({ modele: e.target.value })} placeholder="ex. Classe A W176" />
        </Champ>
        <Champ label="Années">
          <input value={et.annees || ''} onChange={(e) => set({ annees: e.target.value })} placeholder="ex. 2015-2018" />
        </Champ>
      </div>
      <Champ label="Côté">
        <Segments valeur={et.cote || ''} onChange={(v) => set({ cote: v || null })} options={[['', '—'], ...Object.entries(COTES).filter(([k]) => k !== 'paire')]} petit />
      </Champ>
      <Champ label="Marché du phare">
        <Segments valeur={et.marche || 'europe'} onChange={(v) => set({ marche: v })} options={Object.entries(MARCHES).map(([k, v]) => [k, k === 'conduite_droite' ? 'Conduite à droite' : v])} petit />
      </Champ>
      <div className="deux">
        <Champ label="Éclairage">
          <input value={et.type_eclairage || ''} onChange={(e) => set({ type_eclairage: e.target.value })} placeholder="LED, xénon…" />
        </Champ>
        <Champ label="Référence du phare">
          <input value={et.ref || ''} onChange={(e) => set({ ref: e.target.value })} placeholder="ex. A117 906 99 00" autoCapitalize="characters" />
        </Champ>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ Création
function Creation({ onAnnuler, onPret, onOuvrir }) {
  const d = useDonnees();
  const [et, setEt] = useState(nouvelleEtiquette());
  const [etape, setEtape] = useState('source'); // source | infos | recadrage | taille | lecture | verif
  const [fichier, setFichier] = useState(null);
  const [rogne, setRogne] = useState(null); // { canvas, chemin, op }
  const [largeur, setLargeur] = useState('');
  const [hauteur, setHauteur] = useState('');
  const [unite, setUnite] = useState('cm'); // le mètre ruban de l'atelier est en cm
  const enMm = (v) => {
    const n = nombreOuNull(v);
    return n ? n * (unite === 'cm' ? 10 : 1) : null;
  };
  const depuisMm = (mm) => String(arrondi(unite === 'cm' ? mm / 10 : mm, unite === 'cm' ? 0.05 : 0.5)).replace('.', ',');
  const [message, setMessage] = useState('');
  const [modele, setModele] = useState('');
  const [verif, setVerif] = useState(null); // { et, ops, refs }
  const set = (c) => setEt((x) => ({ ...x, ...c }));
  const etiquettesMarque = (d.etiquettes || []).filter((e) => !et.marque || e.marque === et.marque);

  async function garderRogne(canvas) {
    const r = await d.preparerBlob(await canvasEnBlob(canvas, 'image/jpeg', 0.88), 'jpg', 'image/jpeg');
    setRogne({ canvas, chemin: r.chemin, op: r.op });
    // Pas de taille inventée : la personne mesure. Si la largeur est déjà tapée, on recalcule la hauteur.
    const W = enMm(largeur);
    if (W) setHauteur(depuisMm((W * canvas.height) / canvas.width));
  }

  async function lire() {
    // Taille provisoire de 100 mm de large : la vraie taille est choisie après la lecture, puis tout est mis à l'échelle
    const W = 100;
    const H = Math.round(((100 * rogne.canvas.height) / rogne.canvas.width) * 100) / 100;
    setEtape('lecture');
    setMessage('Lecture des codes…');
    const ops = [rogne.op];
    const codes = await lireCodesCarres(rogne.canvas);
    let analyse = null;
    let info = '';
    if (navigator.onLine) {
      setMessage(`${codes.length} code${codes.length > 1 ? 's' : ''} lu${codes.length > 1 ? 's' : ''}. Lecture des textes…`);
      try {
        const r = await appelFonction('etiquette-photo', { image: await canvasEnBase64(rogne.canvas) });
        analyse = r.resultat;
      } catch (e) {
        const m = String(e?.message || e);
        info = m.includes('CLE_MANQUANTE')
          ? 'La lecture automatique des textes n’est pas activée (clé Claude à ajouter dans les réglages du serveur). Ajoute les textes à la main.'
          : `Textes non lus (${m}). Ajoute-les à la main, en suivant la photo en transparence.`;
      }
    } else {
      info = 'Pas de réseau : seuls les codes ont été lus. Ajoute les textes à la main, en suivant la photo en transparence.';
    }
    const elements = elementsDepuisLecture({ analyse, codes, W, H });
    // Logos : découpés dans la photo et passés en noir et blanc
    for (const el of elements) {
      if (el.type !== 'image' || !el.aDecouper) continue;
      try {
        const b = el.aDecouper;
        const c = rogne.canvas;
        const morceau = document.createElement('canvas');
        morceau.width = Math.max(1, Math.round(b.l * c.width));
        morceau.height = Math.max(1, Math.round(b.h * c.height));
        morceau.getContext('2d').drawImage(c, b.x * c.width, b.y * c.height, morceau.width, morceau.height, 0, 0, morceau.width, morceau.height);
        const nb = logoNet(morceau).canvas;
        const r = await d.preparerBlob(await canvasEnBlob(nb), 'png', 'image/png');
        el.chemin = r.chemin;
        ops.push(r.op);
      } catch {
        /* logo laissé vide : à refaire dans l'éditeur */
      }
      delete el.aDecouper;
    }
    const ajout = {};
    const alertesInfos = [];
    const norm = (x) => String(x || '').replace(/[\s.\-/]/g, '').toUpperCase();
    const marqueLue = analyse?.marque ? MARQUES_ETIQUETTE.find((x) => norm(x) === norm(String(analyse.marque).replace(/-?benz/i, ''))) || String(analyse.marque) : null;
    const refs = [...new Set([et.ref, analyse?.reference, ...(Array.isArray(analyse?.references) ? analyse.references : [])].map((r) => String(r || '').trim()).filter(Boolean))];
    // 1. La référence est-elle déjà dans la base de phares ? (le plus fiable)
    const refsN = refs.map(norm).filter((r) => r.length >= 5);
    const base = (d.phares || []).find((p) => p.ref_oe && refsN.includes(norm(p.ref_oe)));
    const source = { marque: null, modele: null };
    const choisi = { marque: et.marque?.trim(), modele: et.modele?.trim() };
    const dejaAlerte = new Set();
    const garde = (champ, valeur, origine) => {
      if (!valeur || ajout[champ] || dejaAlerte.has(champ)) return;
      if (choisi[champ] && norm(choisi[champ]) !== norm(valeur) && !norm(valeur).includes(norm(choisi[champ])) && !norm(choisi[champ]).includes(norm(valeur))) {
        dejaAlerte.add(champ);
        alertesInfos.push(
          champ === 'marque'
            ? `Tu as choisi ${choisi.marque}, mais l’étiquette est une ${valeur}${origine === 'base' ? ' (d’après ta base de phares)' : ''}.`
            : `Tu as choisi le modèle « ${choisi.modele} », mais ${origine === 'base' ? 'ta base de phares indique' : 'l’étiquette semble être'} « ${valeur} » : à vérifier.`
        );
        return; // on garde ce que tu as choisi, l'alerte te prévient
      }
      if (!et[champ]?.trim()) {
        ajout[champ] = valeur;
        if (champ in source) source[champ] = origine;
      }
    };
    if (base) {
      garde('marque', base.marque, 'base');
      garde('modele', base.modele, 'base');
      if (!et.annees?.trim() && base.annees) ajout.annees = base.annees;
      if (!et.type_eclairage?.trim() && base.type_eclairage) ajout.type_eclairage = base.type_eclairage;
      if (!et.ref?.trim() && base.ref_oe) ajout.ref = base.ref_oe;
    }
    // 2. Sinon, ce qui est lu ou déduit de l'étiquette
    garde('marque', marqueLue, 'etiquette');
    garde('modele', analyse?.modele ? String(analyse.modele) : null, 'proposition');
    if (!et.annees?.trim() && !ajout.annees && analyse?.annees) ajout.annees = String(analyse.annees);
    if (!et.type_eclairage?.trim() && !ajout.type_eclairage && analyse?.eclairage) ajout.type_eclairage = String(analyse.eclairage);
    if (!et.ref?.trim() && !ajout.ref && analyse?.reference) ajout.ref = String(analyse.reference);
    if (analyse?.cote && ['gauche', 'droit'].includes(analyse.cote)) {
      if (et.cote && et.cote !== analyse.cote) alertesInfos.push(`Tu as choisi le côté ${et.cote}, mais l’étiquette indique ${analyse.cote}.`);
      else if (!et.cote) ajout.cote = analyse.cote;
    }
    if (['europe', 'conduite_droite', 'usa'].includes(analyse?.marche)) ajout.marche = analyse.marche;
    const refPrincipale = ajout.ref || et.ref;
    ajout.infos = {
      ...(et.infos || {}),
      refs: refs.filter((r) => norm(r) !== norm(refPrincipale)),
      indices_marche: analyse?.indices_marche || null,
      marche_inconnu: analyse?.marche === 'inconnu',
      source_modele: source.modele || (base ? 'base' : null),
      phare_base: base?.id || null
    };
    const textes = elements.filter((x) => x.type === 'texte').length;
    const nbCodes = elements.filter((x) => (x.type === 'datamatrix' || x.type === 'codebarre') && x.contenu).length;
    const aRemplir = elements.filter((x) => (x.type === 'datamatrix' || x.type === 'codebarre') && !x.contenu).length;
    // Étiquette déjà faite pour cette référence ?
    const existante = (d.etiquettes || []).find((e) => [e.ref, ...(e.infos?.refs || [])].some((r) => r && norm(r).length >= 5 && refsN.includes(norm(r))));
    // Taille proposée : celle de l'étiquette existante, sinon une taille déjà utilisée pour cette marque avec la même forme
    const marqueFinale = ajout.marque || et.marque;
    const proches = taillesConnues(d.etiquettes, marqueFinale, H / W);
    const prop = existante
      ? { W: Number(existante.largeur_mm), H: Number(existante.hauteur_mm), source: 'existante' }
      : proches[0]?.memeForme
        ? { W: proches[0].W, H: proches[0].H, source: 'marque' }
        : null;
    if (prop) {
      setLargeur(depuisMm(prop.W));
      setHauteur(depuisMm(prop.H));
    } else {
      setLargeur('');
      setHauteur('');
    }
    setVerif({
      refs,
      ops,
      existante,
      tailleSource: prop?.source || null,
      W0: W,
      H0: H,
      alertes: alertesInfos,
      base: !!base,
      et: {
        ...et,
        ...ajout,
        largeur_mm: W,
        hauteur_mm: H,
        elements,
        photo_origine: rogne.chemin,
        _info:
          info ||
          `${textes} texte${textes > 1 ? 's' : ''} et ${nbCodes} code${nbCodes > 1 ? 's' : ''} lus${aRemplir ? `, ${aRemplir} code${aRemplir > 1 ? 's' : ''} à remplir (photo de près)` : ''}. Vérifie avec la photo d’origine en dessous, puis enlève-la pour voir le rendu imprimé.`
      }
    });
    setEtape('verif');
  }

  if (etape === 'recadrage' && fichier)
    return (
      <Recadreur
        source={fichier}
        titre="Recadre l’étiquette"
        auto
        aide="Place les 4 points sur les 4 coins de l’étiquette."
        onAnnuler={() => setEtape('source')}
        onValider={async (brut) => {
          // Remise à l'endroit : d'abord avec les codes-barres (dans le téléphone), sinon on demande à Claude
          let { canvas, tour } = await orienterEtiquette(brut);
          if (!tour && navigator.onLine) {
            try {
              const r = await appelFonction('etiquette-photo', { mode: 'orientation', image: await canvasEnBase64(brut, 800) });
              if ([90, 180, 270].includes(r.rotation)) {
                tour = r.rotation;
                canvas = quartDeTour(brut, tour);
              }
            } catch {
              /* pas grave : on peut tourner à la main */
            }
          }
          await garderRogne(canvas);
          setMessage(tour ? 'Photo remise à l’endroit toute seule. Si elle est encore mal tournée, utilise les flèches.' : '');
          setEtape('taille');
        }}
      />
    );

  return (
    <main className="etq">
      <button type="button" className="lien-btn" onClick={onAnnuler}>
        ‹ Annuler
      </button>
      <h2 className="etq-titre">Nouvelle étiquette</h2>

      {etape === 'infos' && (
        <div className="bloc">
          <h4>Infos du phare (facultatif)</h4>
          <div className="aide">Tout se remplit tout seul avec la photo. Ce que tu mets ici sert à vérifier : si l’étiquette ne correspond pas, tu auras une alerte.</div>
          <InfosPhare et={et} set={set} />
          <button type="button" className="btn btn-rouge btn-plein" onClick={() => setEtape('source')}>
            Continuer vers la photo
          </button>
        </div>
      )}

      {etape === 'source' && (
        <div className="bloc">
          <h4>1. Photo de l’ancienne étiquette</h4>
          <div className="aide">
            La marque, le modèle, les années, le côté, l’éclairage et la référence se remplissent tout seuls.
            {[et.marque, et.modele].some((x) => x?.trim()) && <strong> Tu as choisi : {[et.marque, et.modele].filter((x) => x?.trim()).join(' ')}.</strong>}
          </div>
          <ChoixPhoto
            grand
            onFichier={(f) => {
              setFichier(f);
              setEtape('recadrage');
            }}
          />
          <div className="aide">Les codes carrés et les textes sont lus automatiquement.</div>
          {etiquettesMarque.length > 0 && (
            <>
              <Champ label="Ou copier une étiquette existante" aide="Pratique pour le côté opposé ou une autre version du même phare.">
                <select value={modele} onChange={(e) => setModele(e.target.value)}>
                  <option value="">Choisir…</option>
                  {etiquettesMarque.map((x) => (
                    <option key={x.id} value={x.id}>
                      {[x.marque, x.modele, x.cote ? libelleCote(x.cote) : null, x.ref].filter(Boolean).join(' · ')}
                    </option>
                  ))}
                </select>
              </Champ>
              <button
                type="button"
                className="btn"
                disabled={!modele}
                onClick={() => {
                  const src = etiquettesMarque.find((x) => x.id === modele);
                  onPret(
                    {
                      ...et,
                      largeur_mm: src.largeur_mm,
                      hauteur_mm: src.hauteur_mm,
                      photo_origine: src.photo_origine,
                      elements: (src.elements || []).map((x) => ({ ...x, id: uid() })),
                      _info: 'Copie faite : change la référence, le côté et les codes carrés qui diffèrent.'
                    },
                    []
                  );
                }}
              >
                Copier cette étiquette
              </button>
            </>
          )}
          <button type="button" className="lien-btn" onClick={() => onPret({ ...et, _info: 'Étiquette vide : règle la taille puis ajoute les éléments.' }, [])}>
            Partir d’une étiquette vide
          </button>
          <button type="button" className="lien-btn" onClick={() => setEtape('infos')}>
            Indiquer la marque ou le modèle à la main (facultatif)
          </button>
        </div>
      )}

      {etape === 'taille' && rogne && (
        <div className="bloc">
          <h4>2. Photo de l’étiquette</h4>
          <img className="etq-photo" src={srcPhoto(rogne.chemin)} alt="Étiquette recadrée" />
          <div className="etq-qte">
            <span className="lab">Étiquette mal tournée ?</span>
            <div className="etq-pas">
              <button type="button" className="btn" onClick={() => garderRogne(quartDeTour(rogne.canvas, 270))} aria-label="Tourner d’un quart de tour à gauche">
                ↺
              </button>
              <button type="button" className="btn" onClick={() => garderRogne(quartDeTour(rogne.canvas, 90))} aria-label="Tourner d’un quart de tour à droite">
                ↻
              </button>
            </div>
          </div>
          {message && <div className="bandeau attention">{message}</div>}
          <button type="button" className="btn btn-rouge btn-plein" onClick={lire}>
            Lire l’étiquette
          </button>
          <button type="button" className="lien-btn" onClick={() => setEtape('recadrage')}>
            ‹ Recadrer à nouveau
          </button>
        </div>
      )}

      {etape === 'verif' && verif && (
        <div className="bloc">
          <h4>3. Est-ce le bon phare ?</h4>
          {verif.existante && (
            <div className="bandeau ok etq-marche">
              <strong>✓ Cette étiquette existe déjà</strong> ({[verif.existante.marque, verif.existante.modele, verif.existante.cote ? libelleCote(verif.existante.cote) : null].filter(Boolean).join(' · ')}). Pas besoin de la refaire ni de mesurer.
              <div style={{ marginTop: 8 }}>
                <button type="button" className="btn btn-noir" onClick={() => onOuvrir(verif.existante.id)}>
                  Ouvrir et imprimer celle-là
                </button>
              </div>
            </div>
          )}
          {verif.alertes?.length > 0 && (
            <div className="bandeau erreur etq-marche">
              {verif.alertes.map((a) => (
                <div key={a}>⚠️ {a}</div>
              ))}
            </div>
          )}
          <AlerteMarche marche={verif.et.marche} indices={verif.et.infos?.indices_marche} />
          {verif.et.infos?.marche_inconnu && (!verif.et.marche || verif.et.marche === 'europe') && (
            <div className="bandeau attention">
              ⚠️ Marché à vérifier : pas de marque d’homologation européenne (E dans un cercle) lue sur l’étiquette.
              {verif.et.infos?.indices_marche ? ` ${verif.et.infos.indices_marche}.` : ''}
            </div>
          )}
          <GrandCote cote={verif.et.cote} />
          <div className={verif.base ? 'bandeau ok' : 'bandeau attention'}>
            {verif.base
              ? '✓ Référence trouvée dans ta base de phares : marque, modèle et années repris de ta base.'
              : verif.et.modele
                ? 'Modèle et années proposés d’après l’étiquette : vérifie avec Google avant d’imprimer.'
                : 'Modèle non trouvé : vérifie avec Google et remplis-le si tu veux.'}
          </div>
          <div className="lab">Vérifier sur Google</div>
          <BoutonsGoogle refs={[verif.et.ref, ...verif.refs]} />
          {!verif.refs.length && !verif.et.ref && <div className="aide">Aucune référence lue : tape-la à la main ci-dessous.</div>}
          <InfosPhare et={verif.et} set={(c) => setVerif((x) => ({ ...x, et: { ...x.et, ...c } }))} />

          <h4 style={{ marginTop: 8 }}>Taille de l’étiquette</h4>
          {verif.tailleSource === 'existante' && <div className="bandeau ok">Taille reprise de l’étiquette déjà enregistrée pour cette référence.</div>}
          {verif.tailleSource === 'marque' && <div className="bandeau ok">Taille reprise d’une étiquette {verif.et.marque} de même forme : vérifie juste qu’elle est bonne.</div>}
          {!verif.tailleSource && (
            <div className="bandeau attention">
              Première étiquette de cette forme : <strong>mesure la largeur une seule fois</strong> avec le mètre. Ensuite l’appli la retiendra.
            </div>
          )}
          {(() => {
            const tailles = taillesConnues(d.etiquettes, verif.et.marque, verif.H0 / verif.W0).slice(0, 6);
            if (!tailles.length) return null;
            return (
              <div className="etq-symboles" role="group" aria-label="Tailles déjà utilisées">
                {tailles.map((t) => (
                  <button
                    key={`${t.W}x${t.H}`}
                    type="button"
                    className={t.memeForme ? 'puce on' : 'puce'}
                    onClick={() => {
                      setLargeur(depuisMm(t.W));
                      setHauteur(depuisMm(t.H));
                    }}
                    title={t.memeForme ? 'Même forme que cette étiquette' : 'Autre forme'}
                  >
                    {depuisMm(t.W)} × {depuisMm(t.H)} {unite}
                  </button>
                ))}
              </div>
            );
          })()}
          <Segments
            valeur={unite}
            onChange={(u) => {
              const W = enMm(largeur);
              const H = enMm(hauteur);
              setUnite(u);
              const conv = (mm) => String(arrondi(u === 'cm' ? mm / 10 : mm, u === 'cm' ? 0.05 : 0.5)).replace('.', ',');
              if (W) setLargeur(conv(W));
              if (H) setHauteur(conv(H));
            }}
            options={[
              ['cm', 'En cm'],
              ['mm', 'En mm']
            ]}
            petit
          />
          <div className="deux">
            <Champ label={`Largeur (${unite})`}>
              <input
                inputMode="decimal"
                value={largeur}
                placeholder={unite === 'cm' ? 'ex. 6' : 'ex. 60'}
                onChange={(e) => {
                  setLargeur(e.target.value);
                  const W = enMm(e.target.value);
                  if (W) setHauteur(depuisMm((W * verif.H0) / verif.W0));
                }}
              />
            </Champ>
            <Champ label={`Hauteur (${unite})`}>
              <input inputMode="decimal" value={hauteur} placeholder="calculée" onChange={(e) => setHauteur(e.target.value)} />
            </Champ>
          </div>
          {enMm(largeur) && enMm(hauteur) && (
            <div className="aide">
              Soit {String(arrondi(enMm(largeur), 0.5)).replace('.', ',')} × {String(arrondi(enMm(hauteur), 0.5)).replace('.', ',')} mm
            </div>
          )}
          {message && <div className="bandeau attention">{message}</div>}
          <button
            type="button"
            className="btn btn-rouge btn-plein"
            disabled={!verif.et.marque?.trim() || !enMm(largeur) || !enMm(hauteur)}
            onClick={() => {
              const Wr = enMm(largeur);
              const Hr = enMm(hauteur);
              if (Wr < 10 || Wr > 300 || Hr < 5 || Hr > 300) return setMessage(`Taille bizarre (${arrondi(Wr)} × ${arrondi(Hr)} mm) : vérifie l’unité (cm ou mm).`);
              const k = Wr / verif.W0;
              onPret({ ...verif.et, largeur_mm: arrondi(Wr, 0.1), hauteur_mm: arrondi(Hr, 0.1), elements: mettreAEchelle(verif.et.elements, k) }, verif.ops);
            }}
          >
            C’est le bon phare, continuer
          </button>
          {!verif.et.marque?.trim() && <div className="aide">Choisis la marque pour continuer.</div>}
          {verif.et.marque?.trim() && (!enMm(largeur) || !enMm(hauteur)) && <div className="aide">Indique la taille de l’étiquette pour continuer.</div>}
          <button
            type="button"
            className="btn btn-plein etq-annuler"
            onClick={() => window.confirm('Ce n’est pas le bon phare ? L’étiquette ne sera pas créée.') && onAnnuler()}
          >
            ✕ Pas le bon phare / modèle : annuler
          </button>
        </div>
      )}

      {etape === 'lecture' && (
        <div className="bloc" aria-live="polite">
          <h4>Lecture en cours</h4>
          <div className="etq-attente">{message || 'Lecture…'}</div>
        </div>
      )}
    </main>
  );
}

// ------------------------------------------------------------------ Recadrage : 4 coins libres (photo de biais)
const COINS_DEPART = [
  { x: 0.1, y: 0.3 },
  { x: 0.9, y: 0.3 },
  { x: 0.9, y: 0.7 },
  { x: 0.1, y: 0.7 }
];

function Recadreur({ source, titre, aide, onValider, onAnnuler, valider = 'Valider', auto = false }) {
  const [img, setImg] = useState(null);
  const [quart, setQuart] = useState(0);
  const [apercu, setApercu] = useState(null); // { url, l, h }
  const [coins, setCoins] = useState(COINS_DEPART);
  const [actif, setActif] = useState(null);
  const [detection, setDetection] = useState(null); // 'ok' | 'rate' | null
  const apercuCanvas = useRef(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');
  const zone = useRef(null);
  const glisse = useRef(null);

  useEffect(() => {
    let url = null;
    const src = typeof source === 'string' ? source : (url = URL.createObjectURL(source));
    chargerImage(src)
      .then(setImg)
      .catch(() => setErreur('Photo illisible.'));
    return () => url && URL.revokeObjectURL(url);
  }, [source]);

  useEffect(() => {
    if (!img) return;
    const c = tourner(img, quart, 1100);
    apercuCanvas.current = c;
    setApercu({ url: c.toDataURL('image/jpeg', 0.85), l: c.width, h: c.height });
    setCoins(COINS_DEPART);
    if (auto) cadrageAuto(c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, quart]);

  function cadrageAuto(c = apercuCanvas.current) {
    if (!c) return;
    let trouve = null;
    try {
      trouve = detecterEtiquette(c);
    } catch {
      trouve = null;
    }
    if (trouve) setCoins(trouve);
    setDetection(trouve ? 'ok' : 'rate');
  }

  function debut(e, i) {
    e.preventDefault();
    e.stopPropagation();
    zone.current?.setPointerCapture?.(e.pointerId);
    glisse.current = { i, x: e.clientX, y: e.clientY, depart: coins[i] };
    setActif(i);
  }
  function bouge(e) {
    const g = glisse.current;
    if (!g || !zone.current) return;
    const z = zone.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, g.depart.x + (e.clientX - g.x) / z.width));
    const y = Math.max(0, Math.min(1, g.depart.y + (e.clientY - g.y) / z.height));
    setDetection(null);
    setCoins((cs) => cs.map((c, j) => (j === g.i ? { x, y } : c)));
  }
  const lacher = () => {
    glisse.current = null;
    setActif(null);
  };

  const pts = coins.map((c) => `${c.x * 100},${c.y * 100}`).join(' ');
  const loupe = actif != null && apercu ? coins[actif] : null;

  return (
    <main className="etq">
      <button type="button" className="lien-btn" onClick={onAnnuler}>
        ‹ Retour
      </button>
      <h2 className="etq-titre">{titre}</h2>
      {aide && <div className="aide">{aide}</div>}
      {erreur && <div className="bandeau erreur">{erreur}</div>}
      {detection === 'ok' && <div className="bandeau ok">Étiquette trouvée toute seule ✓ Vérifie les 4 coins (corrige un point si besoin), puis valide.</div>}
      {detection === 'rate' && <div className="bandeau attention">Je n’ai pas trouvé l’étiquette toute seule : place les 4 points à la main sur ses coins.</div>}
      {!apercu ? (
        <div className="etq-attente">Ouverture de la photo…</div>
      ) : (
        <div className="recadre" ref={zone} onPointerMove={bouge} onPointerUp={lacher} onPointerCancel={lacher}>
          <img src={apercu.url} alt="Photo à recadrer" draggable={false} />
          <svg className="recadre-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d={`M0 0H100V100H0Z M${pts.split(' ').join(' L')} Z`} fill="rgba(0,0,0,0.55)" fillRule="evenodd" />
            <polygon points={pts} fill="none" stroke="#fff" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
          </svg>
          {coins.map((c, i) => (
            <span
              key={i}
              className={actif === i ? 'recadre-coin libre actif' : 'recadre-coin libre'}
              style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}
              onPointerDown={(e) => debut(e, i)}
              role="slider"
              aria-label={['Coin haut gauche', 'Coin haut droit', 'Coin bas droit', 'Coin bas gauche'][i]}
            />
          ))}
          {loupe && (
            <div
              className={loupe.x < 0.5 ? 'recadre-loupe droite' : 'recadre-loupe'}
              style={{
                backgroundImage: `url(${apercu.url})`,
                backgroundSize: `${(zone.current?.clientWidth || 300) * 3}px ${(zone.current?.clientHeight || 300) * 3}px`,
                backgroundPosition: `${57 - loupe.x * (zone.current?.clientWidth || 300) * 3}px ${57 - loupe.y * (zone.current?.clientHeight || 300) * 3}px`
              }}
            >
              <span className="recadre-mire" />
            </div>
          )}
        </div>
      )}
      <div className="bloc">
        <div className="aide">
          Pose chaque point rouge sur un coin de l’étiquette, <strong>même si elle est de travers ou prise de biais</strong> : elle sera remise droite et à plat. Une loupe s’affiche pendant que tu bouges un point.
        </div>
        <div className="etq-qte">
          <span className="lab">Photo à l’envers ?</span>
          <div className="etq-pas">
            <button type="button" className="btn" onClick={() => setQuart((a) => (a + 270) % 360)} aria-label="Tourner d’un quart de tour à gauche">
              ↺
            </button>
            <button type="button" className="btn" onClick={() => setQuart((a) => (a + 90) % 360)} aria-label="Tourner d’un quart de tour à droite">
              ↻
            </button>
          </div>
        </div>
        <div className="etq-actions">
          {auto && (
            <button type="button" className="btn" onClick={() => cadrageAuto()}>
              ✨ Cadrage automatique
            </button>
          )}
          <button
            type="button"
            className="btn"
            onClick={() => {
              setCoins(COINS_DEPART);
              setDetection(null);
            }}
          >
            Points au départ
          </button>
        </div>
        <button
          type="button"
          className="btn btn-rouge btn-plein"
          disabled={!img || occupe}
          onClick={async () => {
            setOccupe(true);
            try {
              await new Promise((ok) => setTimeout(ok, 30));
              await onValider(redresser(tourner(img, quart, 2600), coins));
            } catch (e) {
              setErreur(String(e?.message || e));
            } finally {
              setOccupe(false);
            }
          }}
        >
          {occupe ? 'Un instant…' : valider}
        </button>
      </div>
    </main>
  );
}

// ------------------------------------------------------------------ Réglage du logo (noir et blanc)
function ReglageLogo({ canvas, onValider, onAnnuler }) {
  const depart = useMemo(() => logoNet(canvas, null, true), [canvas]);
  const [seuil, setSeuil] = useState(depart.seuil);
  const [lisser, setLisser] = useState(true);
  const [res, setRes] = useState(depart.canvas);
  const [occupe, setOccupe] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setRes(logoNet(canvas, seuil, lisser).canvas), 80);
    return () => clearTimeout(t);
  }, [canvas, seuil, lisser]);
  const url = useMemo(() => res.toDataURL('image/png'), [res]);
  return (
    <main className="etq">
      <button type="button" className="lien-btn" onClick={onAnnuler}>
        ‹ Recadrer à nouveau
      </button>
      <h2 className="etq-titre">Règle le logo</h2>
      <div className="etq-logo-apercu">
        <img src={url} alt="Logo en noir et blanc" />
      </div>
      <div className="bloc">
        <div className="etq-champ-pas">
          <span className="lab">Plus clair ↔ plus foncé</span>
          <input type="range" min={30} max={230} step={1} value={seuil} onChange={(e) => setSeuil(Number(e.target.value))} aria-label="Plus clair ou plus foncé" className="etq-curseur" />
          <small className="aide">Si des traits disparaissent, va vers « plus foncé ». Si le logo fait des taches, va vers « plus clair ».</small>
        </div>
        <div className="etq-ligne">
          <span>Contours lisses</span>
          <Interrupteur actif={lisser} onChange={setLisser} label="Contours lisses" />
        </div>
        <button type="button" className="lien-btn" onClick={() => setSeuil(depart.seuil)}>
          Réglage automatique
        </button>
        <button
          type="button"
          className="btn btn-rouge btn-plein"
          disabled={occupe}
          onClick={async () => {
            setOccupe(true);
            try {
              await onValider(res);
            } finally {
              setOccupe(false);
            }
          }}
        >
          {occupe ? 'Un instant…' : 'Utiliser ce logo'}
        </button>
      </div>
    </main>
  );
}

// ------------------------------------------------------------------ Éditeur
function Pas({ label, valeur, pas = 0.5, min = 0.5, max = 500, onChange, unite = 'mm' }) {
  const v = Number(valeur) || 0;
  return (
    <div className="etq-champ-pas">
      <span className="lab">{label}</span>
      <div className="etq-pas">
        <button type="button" className="btn" onClick={() => onChange(arrondi(Math.max(min, v - pas)))} aria-label={`${label} : moins`}>
          −
        </button>
        <input
          inputMode="decimal"
          value={Number.isFinite(v) ? String(arrondi(v)).replace('.', ',') : ''}
          onChange={(e) => {
            const n = Number(e.target.value.replace(',', '.'));
            if (Number.isFinite(n)) onChange(n);
          }}
          aria-label={label}
        />
        <button type="button" className="btn" onClick={() => onChange(arrondi(Math.min(max, v + pas)))} aria-label={`${label} : plus`}>
          +
        </button>
      </div>
      <small className="aide">{unite}</small>
    </div>
  );
}

function Editeur({ initial, opsDepart, onAnnuler, onEnregistrer }) {
  const d = useDonnees();
  const { _info, ...depart } = initial;
  const [et, setEt] = useState(depart);
  const [ops, setOps] = useState(opsDepart);
  const [sel, setSel] = useState(null);
  const [calque, setCalque] = useState(!!depart.photo_origine);
  const [opacite, setOpacite] = useState(0.3);
  const [info, setInfo] = useState(_info || '');
  const [decoupe, setDecoupe] = useState(null); // { elId, source, canvas }
  const [erreur, setErreur] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [adapter, setAdapter] = useState(true);

  // Nouvelle taille : avec « adapter », on garde les proportions et on met tout le contenu à l'échelle
  function changerTaille(champ, v) {
    if (!(v > 0)) return;
    setEt((x) => {
      if (!adapter) return { ...x, [champ]: v };
      const ancien = Number(x[champ]) || v;
      const k = v / ancien;
      if (!Number.isFinite(k) || k <= 0 || k === 1) return { ...x, [champ]: v };
      const e = (n) => (n == null ? n : arrondi(Number(n) * k, 0.001));
      return {
        ...x,
        largeur_mm: arrondi((Number(x.largeur_mm) || 0) * k, 0.01),
        hauteur_mm: arrondi((Number(x.hauteur_mm) || 0) * k, 0.01),
        elements: (x.elements || []).map((el) => ({ ...el, x: e(el.x), y: e(el.y), l: e(el.l), h: e(el.h), t: e(el.t), d: e(el.d), r: e(el.r), ep: e(el.ep) }))
      };
    });
  }
  const svg = useRef(null);
  const zoneRef = useRef(null);
  const glisse = useRef(null);

  const set = (c) => setEt((x) => ({ ...x, ...c }));
  const el = (et.elements || []).find((x) => x.id === sel);
  const majEl = (id, c) => setEt((x) => ({ ...x, elements: x.elements.map((y) => (y.id === id ? { ...y, ...c } : y)) }));
  const W = Number(et.largeur_mm) || 90;
  const H = Number(et.hauteur_mm) || 25;
  const alertes = useMemo(() => avertissements(et), [et]);

  function pointMm(e) {
    const s = svg.current;
    const p = s.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    return p.matrixTransform(s.getScreenCTM().inverse());
  }
  function surElement(e, x) {
    e.preventDefault();
    setSel(x.id);
    svg.current?.setPointerCapture?.(e.pointerId);
    const p = pointMm(e);
    glisse.current = { id: x.id, dx: p.x - x.x, dy: p.y - x.y, bouge: false };
  }
  // Appui sur le fond : déplace la vue quand on a zoomé, sinon désélectionne
  function surFond(e) {
    svg.current?.setPointerCapture?.(e.pointerId);
    const z = zoneRef.current;
    glisse.current = { vue: true, x: e.clientX, y: e.clientY, sl: z?.scrollLeft || 0, st: z?.scrollTop || 0, bouge: false };
  }
  function bouge(e) {
    const g = glisse.current;
    if (!g) return;
    if (g.vue) {
      if (Math.abs(e.clientX - g.x) + Math.abs(e.clientY - g.y) > 6) g.bouge = true;
      if (zoneRef.current) {
        zoneRef.current.scrollLeft = g.sl - (e.clientX - g.x);
        zoneRef.current.scrollTop = g.st - (e.clientY - g.y);
      }
      return;
    }
    const p = pointMm(e);
    g.bouge = true;
    majEl(g.id, { x: arrondi(p.x - g.dx, 0.1), y: arrondi(p.y - g.dy, 0.1) });
  }
  const fin = () => {
    const g = glisse.current;
    if (g?.vue && !g.bouge) setSel(null);
    glisse.current = null;
  };

  function ajouter(type) {
    const n = nouvelElement(type, et);
    setEt((x) => ({ ...x, elements: [...(x.elements || []), n] }));
    setSel(n.id);
    if (type === 'image') setDecoupe({ elId: n.id, source: et.photo_origine ? srcPhoto(et.photo_origine) : null });
  }

  async function enregistrer() {
    if (!et.marque?.trim()) return setErreur('Choisis la marque.');
    if (!(W > 0 && H > 0)) return setErreur('Mets la taille de l’étiquette.');
    setOccupe(true);
    try {
      const propre = { ...et, marque: et.marque.trim(), largeur_mm: W, hauteur_mm: H, elements: (et.elements || []).map(({ aDecouper: _a, ...x }) => x) };
      await onEnregistrer(propre, ops);
    } finally {
      setOccupe(false);
    }
  }

  if (decoupe?.canvas) {
    return (
      <ReglageLogo
        canvas={decoupe.canvas}
        onAnnuler={() => setDecoupe((x) => ({ ...x, canvas: null }))}
        onValider={async (nb) => {
          const r = await d.preparerBlob(await canvasEnBlob(nb), 'png', 'image/png');
          setOps((o) => [...o, r.op]);
          setEt((x) => ({
            ...x,
            elements: x.elements.map((y) => (y.id === decoupe.elId ? { ...y, chemin: r.chemin, h: arrondi((y.l * nb.height) / nb.width) } : y))
          }));
          setDecoupe(null);
        }}
      />
    );
  }

  if (decoupe) {
    const choisirPhoto = !decoupe.source;
    if (choisirPhoto)
      return (
        <main className="etq">
          <button type="button" className="lien-btn" onClick={() => setDecoupe(null)}>
            ‹ Retour
          </button>
          <h2 className="etq-titre">Image du logo</h2>
          <ChoixPhoto grand onFichier={(f) => setDecoupe((x) => ({ ...x, source: f }))} />
        </main>
      );
    return (
      <Recadreur
        source={decoupe.source}
        titre="Découpe le logo"
        aide="Place les 4 points autour du logo. Ensuite tu règles le noir et blanc."
        valider="Continuer"
        onAnnuler={() => setDecoupe(null)}
        onValider={async (canvas) => setDecoupe((x) => ({ ...x, canvas }))}
      />
    );
  }

  return (
    <main className="etq">
      <button type="button" className="lien-btn" onClick={() => window.confirm('Quitter sans enregistrer ?') && onAnnuler()}>
        ‹ Annuler
      </button>
      <h2 className="etq-titre">{et.id ? 'Modifier l’étiquette' : 'Nouvelle étiquette'}</h2>
      {info && (
        <div className="bandeau ok" onClick={() => setInfo('')}>
          {info}
        </div>
      )}

      <div className="etq-zone" ref={zoneRef} onPointerMove={bouge} onPointerUp={fin} onPointerCancel={fin}>
        <div className="etq-zone-int" style={{ width: `${zoom * 100}%` }}>
        <DessinEtiquette
          ref={svg}
          et={et}
          className="etq-edition"
          calque={calque && et.photo_origine ? srcPhoto(et.photo_origine) : null}
          opaciteCalque={opacite}
          selection={sel}
          onFond={surFond}
          onElementDown={surElement}
        />
        </div>
      </div>
      <div className="etq-zoom" role="group" aria-label="Zoom">
        {[1, 2, 3].map((z) => (
          <button key={z} type="button" className={zoom === z ? 'puce on' : 'puce'} onClick={() => setZoom(z)}>
            {z === 1 ? 'Taille écran' : `Zoom ×${z}`}
          </button>
        ))}
      </div>
      <div className="aide" style={{ textAlign: 'center' }}>
        Touche un élément pour le choisir, fais-le glisser pour le déplacer.{zoom > 1 ? ' Glisse sur le fond pour te déplacer.' : ''} Taille : {W} × {H} mm
      </div>

      {et.photo_origine && (
        <div className="etq-ligne">
          <span>
            Photo d’origine en dessous <small className="aide">(jamais imprimée)</small>
          </span>
          <Interrupteur actif={calque} onChange={setCalque} label="Photo d’origine en dessous" />
          {calque && <input type="range" min={0.1} max={0.6} step={0.05} value={opacite} onChange={(e) => setOpacite(Number(e.target.value))} aria-label="Transparence de la photo" className="etq-curseur" />}
          {calque && (
            <div className="aide" style={{ width: '100%' }}>
              Le dessin noir est ce qui sera imprimé. Enlève la photo pour voir le rendu final.
            </div>
          )}
        </div>
      )}

      <div className="etq-ajouts" role="group" aria-label="Ajouter un élément">
        <button type="button" className="puce" onClick={() => ajouter('texte')}>
          + Texte
        </button>
        <button type="button" className="puce" onClick={() => ajouter('datamatrix')}>
          + Code carré
        </button>
        <button type="button" className="puce" onClick={() => ajouter('codebarre')}>
          + Code-barres
        </button>
        <button type="button" className="puce" onClick={() => ajouter('image')}>
          + Logo
        </button>
        <button type="button" className="puce" onClick={() => ajouter('emark')}>
          + Homologation Ⓔ
        </button>
        <button type="button" className="puce" onClick={() => ajouter('cadre')}>
          + Cadre
        </button>
      </div>

      {el ? (
        <div className="bloc etq-panneau">
          <h4>
            {LIBELLES_ELEMENT[el.type]}
            <button type="button" className="lien-btn" style={{ marginLeft: 'auto', padding: 0 }} onClick={() => setSel(null)}>
              Fermer
            </button>
          </h4>

          {el.type === 'texte' && (
            <>
              <Champ label="Texte">
                <input value={el.texte} onChange={(e) => majEl(el.id, { texte: e.target.value })} />
              </Champ>
              <div className="etq-symboles">
                {['←', '→', '↑', '↓', '°', '±', '×'].map((s) => (
                  <button key={s} type="button" className="puce" onClick={() => majEl(el.id, { texte: `${el.texte}${s}` })}>
                    {s}
                  </button>
                ))}
              </div>
              <Pas label="Taille du texte" valeur={el.t} pas={0.2} min={0.8} max={20} onChange={(v) => majEl(el.id, { t: v })} />
              <div className="etq-champ-pas">
                <span className="lab">
                  Gras : <strong style={{ color: 'var(--noir)' }}>{NIVEAUX_GRAS[niveauGras(el)]}</strong>
                </span>
                <input
                  type="range"
                  min={0}
                  max={NIVEAUX_GRAS.length - 1}
                  step={1}
                  value={niveauGras(el)}
                  onChange={(e) => majEl(el.id, { graisse: Number(e.target.value), gras: undefined })}
                  aria-label="Épaisseur du gras"
                  className="etq-curseur"
                />
                <small className="aide">La taille des lettres ne change pas, seule l’épaisseur du trait change.</small>
              </div>
              <div className="etq-ligne">
                <span>Barré</span>
                <Interrupteur actif={!!el.barre} onChange={(v) => majEl(el.id, { barre: v })} label="Barré" />
              </div>
            </>
          )}

          {el.type === 'datamatrix' && (
            <>
              <Champ label="Contenu du code" aide={el.contenu ? 'Le code est recréé à l’identique à partir de ce contenu.' : 'Vide : lis le code sur une photo, ou tape son contenu.'}>
                <textarea value={el.contenu} onChange={(e) => majEl(el.id, { contenu: e.target.value })} style={{ minHeight: 60, fontFamily: 'var(--mono)' }} />
              </Champ>
              <div className="lab">Lire ce code sur une photo</div>
              <ChoixPhoto
                onFichier={async (f) => {
                  const i = await chargerImage(URL.createObjectURL(f));
                  const codes = (await lireCodesCarres(tourner(i, 0, 2400))).filter((c) => c.type === 'datamatrix');
                  if (!codes.length) return setInfo('Aucun code carré lisible sur cette photo. Prends-le de plus près, bien net et sans reflet.');
                  majEl(el.id, { contenu: codes[0].texte });
                  setInfo(codes.length > 1 ? `${codes.length} codes trouvés : le premier a été mis. Change-le si ce n’est pas le bon.` : 'Code lu ✓');
                }}
              />
              <Pas label="Largeur du code" valeur={el.l} pas={0.5} min={2} max={60} onChange={(v) => majEl(el.id, { l: v })} />
              <div className="etq-ligne">
                <span>Code rectangulaire</span>
                <Interrupteur actif={!!el.rect} onChange={(v) => majEl(el.id, { rect: v })} label="Code rectangulaire" />
              </div>
            </>
          )}

          {el.type === 'codebarre' && (
            <>
              <Champ label="Contenu du code-barres" aide={el.contenu ? 'Le code-barres est recréé à l’identique à partir de ce contenu.' : 'Vide : lis le code-barres sur une photo, ou tape les chiffres écrits dessous.'}>
                <input value={el.contenu} onChange={(e) => majEl(el.id, { contenu: e.target.value, devine: false })} style={{ fontFamily: 'var(--mono)' }} />
              </Champ>
              {texteProche(et.elements, el) && texteProche(et.elements, el) !== el.contenu && (
                <button type="button" className="btn" onClick={() => majEl(el.id, { contenu: texteProche(et.elements, el), devine: true })}>
                  Prendre le texte écrit à côté : {texteProche(et.elements, el)}
                </button>
              )}
              <Champ label="Format">
                <select value={el.format || 'Code128'} onChange={(e) => majEl(el.id, { format: e.target.value })}>
                  {Object.entries(FORMATS_BARRES).map(([k, f]) => (
                    <option key={k} value={k}>
                      {f.nom}
                    </option>
                  ))}
                </select>
              </Champ>
              <div className="lab">Lire ce code-barres sur une photo</div>
              <ChoixPhoto
                onFichier={async (f) => {
                  const i = await chargerImage(URL.createObjectURL(f));
                  const codes = (await lireCodesCarres(tourner(i, 0, 2400))).filter((c) => c.type === 'codebarre');
                  if (!codes.length) return setInfo('Aucun code-barres lisible sur cette photo. Prends-le de plus près, bien à plat et sans reflet.');
                  majEl(el.id, { contenu: codes[0].texte, format: codes[0].format, devine: false });
                  setInfo(codes.length > 1 ? `${codes.length} codes-barres trouvés : le premier a été mis. Change-le si ce n’est pas le bon.` : 'Code-barres lu ✓');
                }}
              />
              <div className="deux">
                <Pas label="Largeur" valeur={el.l} pas={0.5} min={5} max={300} onChange={(v) => majEl(el.id, { l: v })} />
                <Pas label="Hauteur" valeur={el.h} pas={0.5} min={1} max={100} onChange={(v) => majEl(el.id, { h: v })} />
              </div>
            </>
          )}

          {el.type === 'emark' && (
            <>
              <Champ label="Chiffre du pays (à côté du E)" aide="ex. 9 = Espagne, 1 = Allemagne, 2 = France">
                <input inputMode="numeric" value={el.num} onChange={(e) => majEl(el.id, { num: e.target.value.replace(/[^\dA-Za-z]/g, '').slice(0, 3) })} />
              </Champ>
              <Pas label="Diamètre" valeur={el.d} pas={0.5} min={2} max={30} onChange={(v) => majEl(el.id, { d: v })} />
            </>
          )}

          {el.type === 'image' && (
            <>
              <div className="etq-actions">
                {et.photo_origine && (
                  <button type="button" className="btn" onClick={() => setDecoupe({ elId: el.id, source: srcPhoto(et.photo_origine) })}>
                    Découper dans la photo de l’étiquette
                  </button>
                )}
                <button type="button" className="btn" onClick={() => setDecoupe({ elId: el.id, source: null })}>
                  Nouvelle photo du logo
                </button>
              </div>
              <div className="deux">
                <Pas
                  label="Largeur"
                  valeur={el.l}
                  min={1}
                  max={100}
                  onChange={(v) => majEl(el.id, { l: v, h: el.l > 0 ? arrondi((el.h * v) / el.l) : el.h })}
                />
                <Pas
                  label="Hauteur"
                  valeur={el.h}
                  min={1}
                  max={100}
                  onChange={(v) => majEl(el.id, { h: v, l: el.h > 0 ? arrondi((el.l * v) / el.h) : el.l })}
                />
              </div>
            </>
          )}

          {el.type === 'cadre' && (
            <div className="deux">
              <Pas label="Largeur" valeur={el.l} min={1} max={500} onChange={(v) => majEl(el.id, { l: v })} />
              <Pas label="Hauteur" valeur={el.h} min={1} max={500} onChange={(v) => majEl(el.id, { h: v })} />
              <Pas label="Arrondi des coins" valeur={el.r} pas={0.5} min={0} max={20} onChange={(v) => majEl(el.id, { r: v })} />
              <Pas label="Épaisseur" valeur={el.ep} pas={0.1} min={0.1} max={3} onChange={(v) => majEl(el.id, { ep: v })} />
            </div>
          )}

          <div className="lab">Position</div>
          <div className="etq-fleches">
            <span />
            <button type="button" className="btn" onClick={() => majEl(el.id, { y: arrondi(el.y - 0.2) })} aria-label="Monter">
              ▲
            </button>
            <span />
            <button type="button" className="btn" onClick={() => majEl(el.id, { x: arrondi(el.x - 0.2) })} aria-label="À gauche">
              ◀
            </button>
            <span className="aide" style={{ textAlign: 'center' }}>
              0,2 mm
            </span>
            <button type="button" className="btn" onClick={() => majEl(el.id, { x: arrondi(el.x + 0.2) })} aria-label="À droite">
              ▶
            </button>
            <span />
            <button type="button" className="btn" onClick={() => majEl(el.id, { y: arrondi(el.y + 0.2) })} aria-label="Descendre">
              ▼
            </button>
            <span />
          </div>
          <div className="deux">
            <Pas label="Depuis la gauche" valeur={el.x} pas={0.5} min={-50} max={500} onChange={(v) => majEl(el.id, { x: v })} />
            <Pas label="Depuis le haut" valeur={el.y} pas={0.5} min={-50} max={500} onChange={(v) => majEl(el.id, { y: v })} />
          </div>
          <div className="etq-actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                const b = boiteElement(el);
                const n = { ...el, id: uid(), y: arrondi(el.y + Math.min(b.h + 0.5, 4)) };
                setEt((x) => ({ ...x, elements: [...x.elements, n] }));
                setSel(n.id);
              }}
            >
              Dupliquer
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                setEt((x) => ({ ...x, elements: x.elements.filter((y) => y.id !== el.id) }));
                setSel(null);
              }}
            >
              Retirer
            </button>
          </div>
        </div>
      ) : (
        <div className="liste etq-elements">
          {(et.elements || []).map((x) => (
            <button key={x.id} type="button" className="carte" onClick={() => setSel(x.id)}>
              <div className="corps">
                <div className="lab">{LIBELLES_ELEMENT[x.type]}</div>
                <div className="val" style={{ fontWeight: 500 }}>
                  {x.type === 'texte'
                    ? x.texte || '—'
                    : x.type === 'datamatrix' || x.type === 'codebarre'
                      ? x.contenu
                        ? x.contenu.slice(0, 40)
                        : '⚠️ contenu à remplir'
                      : x.type === 'emark'
                        ? `E${x.num || '?'}`
                        : x.type === 'image'
                          ? x.chemin
                            ? 'Image prête'
                            : '⚠️ image à découper'
                          : `${x.l} × ${x.h} mm`}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      <div className="bloc">
        <h4>Taille de l’étiquette</h4>
        <div className="etq-ligne">
          <span>Adapter tout le contenu (garder les proportions)</span>
          <Interrupteur actif={adapter} onChange={setAdapter} label="Adapter le contenu à la taille" />
        </div>
        <div className="deux">
          <Pas label="Largeur" valeur={et.largeur_mm} pas={0.5} min={5} max={300} onChange={(v) => changerTaille('largeur_mm', v)} />
          <Pas label="Hauteur" valeur={et.hauteur_mm} pas={0.5} min={5} max={300} onChange={(v) => changerTaille('hauteur_mm', v)} />
        </div>
        <div className="aide">
          {adapter ? 'Changer la largeur change aussi la hauteur, et tous les textes, codes et logos sont agrandis ou réduits avec.' : 'Seul le cadre de l’étiquette change : les éléments restent à leur place.'}
        </div>
        <div className="aide">Rouleau Brother DK-22211 : 29 mm de large. Pour une étiquette plus haute, prends le rouleau de 62 mm (DK-22212).</div>
      </div>

      <div className="bloc">
        <h4>Le phare</h4>
        <InfosPhare et={et} set={set} />
        <Champ label="Note (pour l’équipe)">
          <input value={et.note || ''} onChange={(e) => set({ note: e.target.value })} placeholder="ex. même étiquette pour la version sans AFS" />
        </Champ>
      </div>

      {alertes.length > 0 && (
        <div className="bandeau attention">
          {alertes.map((a) => (
            <div key={a}>⚠️ {a}</div>
          ))}
        </div>
      )}
      {erreur && <div className="bandeau erreur">{erreur}</div>}
      <div className="etq-pied">
        <button type="button" className="btn btn-rouge btn-plein" onClick={enregistrer} disabled={occupe}>
          {occupe ? 'Enregistrement…' : 'Enregistrer l’étiquette'}
        </button>
      </div>
    </main>
  );
}
