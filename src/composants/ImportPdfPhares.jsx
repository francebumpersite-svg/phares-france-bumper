// Commande phare › Importer un PDF « fiches phares » France Bumper :
// chaque phare du PDF devient un phare de la base (avec ses vraies photos) et va directement dans Commande phare.
import { useEffect, useRef, useState } from 'react';
import { useDonnees } from '../lib/donnees.jsx';
import { supabase } from '../lib/supabase.js';
import { libelleCote, normaliser, uid } from '../lib/outils.js';
import { Feuille, Icone, Vignette } from './ui.jsx';

const mois = () => new Date().toISOString().slice(0, 7);
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Envoi d'une photo avec 3 nouvelles tentatives (réseau instable, erreurs 5xx)
// (nouveau nom à chaque essai : un envoi coupé a pu arriver quand même)
async function envoyer(blob) {
  let derniere;
  for (let essai = 0; essai < 4; essai++) {
    const chemin = `phares/${mois()}/${uid()}.jpg`;
    const { error } = await supabase.storage.from('photos').upload(chemin, blob, { contentType: 'image/jpeg' });
    if (!error) return chemin;
    derniere = error;
    await pause(2000 * (essai + 1));
  }
  throw derniere;
}
const cleRef = (r) => normaliser(String(r || '').split('/')[0]).replace(/[^a-z0-9]/g, '');

export default function ImportPdfPhares({ onFermer }) {
  const d = useDonnees();
  const ref = useRef(null);
  const [phares, setPhares] = useState(null);
  const [choix, setChoix] = useState(new Set());
  const [occupe, setOccupe] = useState('');
  const [erreur, setErreur] = useState('');
  const [apercus, setApercus] = useState([]);

  // Phare déjà dans la base (même référence) : on le met juste dans Commande phare, sans doublon
  const existant = (p) => {
    const cles = [p.ref, p.ref_catalogue].map(cleRef).filter((c) => c.length >= 6);
    // seulement les phares visibles dans Commande phare (Base Chine ou Base 2)
    return d.phares.find(
      (x) => (x.base2 || x.chine !== false) && String(x.ref_oe || '').split(/\s*\/\s*/).some((r) => cles.includes(cleRef(r))) && (!x.cote || x.cote === p.cote)
    );
  };

  useEffect(() => () => apercus.forEach((u) => u && URL.revokeObjectURL(u)), [apercus]);

  async function lire(f) {
    setErreur('');
    try {
      const { lireFichesPdf } = await import('../lib/pdfFiches.js');
      const l = await lireFichesPdf(f, setOccupe);
      if (!l.length) setErreur('Aucune fiche phare trouvée dans ce PDF.');
      setPhares(l);
      setApercus(l.map((p) => (p.images[0] ? URL.createObjectURL(p.images[0]) : null)));
      setChoix(new Set(l.map((p, i) => (existant(p)?.en_commande ? null : i)).filter((i) => i != null)));
    } catch (e) {
      setErreur(`Lecture impossible : ${e.message || e}`);
    } finally {
      setOccupe('');
    }
  }

  async function ajouter() {
    setErreur('');
    let n = 0;
    try {
      const liste = phares.filter((_, i) => choix.has(i));
      for (const p of liste) {
        n++;
        const deja = existant(p);
        if (deja && deja.photos?.length) {
          setOccupe(`Phare ${n}/${liste.length}…`);
          await d.majPhares([deja.id], { en_commande: true, quantite: deja.en_commande ? deja.quantite ?? 0 : 0 });
          continue;
        }
        const photos = [];
        let k = 0;
        for (const b of p.images) {
          setOccupe(`Phare ${n}/${liste.length} · photo ${++k}/${p.images.length}…`);
          photos.push(await envoyer(b));
        }
        const refs = [...new Set([p.ref_catalogue, p.ref].filter(Boolean))];
        if (deja) {
          await d.majPhares([deja.id], { en_commande: true, quantite: deja.en_commande ? deja.quantite ?? 0 : 0, photos });
          continue;
        }
        await d.enregistrerPhare({
          marque: p.marque,
          modele: p.modele,
          annees: p.annees ? p.annees.charAt(0).toUpperCase() + p.annees.slice(1) : null,
          cote: p.cote,
          position: 'avant',
          type_eclairage: p.type_eclairage || null,
          ref_oe: refs.join(' / ') || null,
          note: (p.notes || []).join('\n') || null,
          photos,
          chine: true,
          en_commande: true,
          // ajouté à la liste sans quantité : le patron met la quantité lui-même
          quantite: 0
        });
      }
      onFermer();
    } catch (e) {
      setErreur(`Erreur : ${e.message || e}${n > 1 ? ` (${n - 1} phare(s) déjà ajouté(s))` : ''}`);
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
            <button type="button" className="btn btn-rouge btn-plein" onClick={ajouter} disabled={!!occupe || !choix.size}>
              {occupe || `➕ Mettre ${choix.size} phare${choix.size > 1 ? 's' : ''} dans Commande phare (qté 0)`}
            </button>
          )}
        </>
      }
    >
      <div className="aide" style={{ marginTop: 0 }}>
        Choisis un PDF « fiches phares » France Bumper : chaque phare est ajouté dans la base et dans Commande phare (quantité 0), avec ses photos, le modèle, les années, le côté, l’éclairage et
        les références. Un phare déjà dans la base n’est pas recréé.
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
            const deja = existant(p);
            return (
              <div key={i} className={on ? 'carte sel' : 'carte'}>
                <button
                  type="button"
                  className={on ? 'case on' : 'case'}
                  aria-pressed={on}
                  aria-label={`Choisir ${p.modele} ${p.cote}`}
                  onClick={() =>
                    setChoix((s) => {
                      const c = new Set(s);
                      c.has(i) ? c.delete(i) : c.add(i);
                      return c;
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
                  <div className="details">{[p.annees, libelleCote(p.cote), p.type_eclairage].filter(Boolean).join(' · ')}</div>
                  <div className="ref">{[p.ref_catalogue, p.ref].filter(Boolean).join(' / ')}</div>
                  <div className="pastilles">
                    <span className="pastille">
                      {p.images.length} photo{p.images.length > 1 ? 's' : ''}
                    </span>
                    {deja && <span className="pastille p-orange">{deja.en_commande ? 'Déjà dans Commande phare' : 'Déjà dans la base'}</span>}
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
