// Onglet « Commande 2 » : seulement les phares vraiment commandés (ceux des listes envoyées au fournisseur),
// avec le sélecteur (marque, modèle, année, côté, recherche) et une case « contrôlé » à cocher phare par phare.
import { useEffect, useMemo, useState } from 'react';
import { useDonnees } from '../lib/donnees.jsx';
import { supabase } from '../lib/supabase.js';
import { dateCourte } from '../lib/outils.js';
import { BarreFiltres, Interrupteur, Vide, useFiltres } from '../composants/ui.jsx';
import FichePhare, { CartePhare } from './FichePhare.jsx';

const CACHE = 'commande2-listes';

export default function Commande2() {
  const d = useDonnees();
  const [listes, setListes] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(CACHE) || 'null');
    } catch {
      return null;
    }
  });
  const [erreur, setErreur] = useState('');
  const [choix, setChoix] = useState('toutes'); // 'toutes' ou id d'une liste
  const [cacher, setCacher] = useState(false);
  const [fiche, setFiche] = useState(null);

  async function charger() {
    const { data, error } = await supabase.from('listes_commande').select('*').eq('categorie', 'phares').is('supprimee_le', null).order('cree_le', { ascending: false }).limit(200);
    if (error) return setErreur(navigator.onLine ? `Listes non chargées : ${error.message}` : 'Hors connexion : dernière version gardée sur le téléphone.');
    setErreur('');
    setListes(data || []);
    try {
      localStorage.setItem(CACHE, JSON.stringify(data || []));
    } catch {
      /* rien */
    }
  }
  useEffect(() => {
    charger();
  }, []);

  const listesChoisies = useMemo(() => (listes || []).filter((l) => choix === 'toutes' || l.id === choix), [listes, choix]);

  // Phares commandés (une seule ligne par phare, quantités additionnées), avec la fiche à jour quand elle existe
  const commandes = useMemo(() => {
    const parId = new Map();
    for (const l of listesChoisies) {
      const ctrl = new Set(l.controles || []);
      for (const c of l.phares || []) {
        if (!c?.id) continue;
        const vivant = d.phares.find((p) => p.id === c.id);
        const base = vivant || { ...c, photos: c.photo ? [c.photo] : [], photos_fiche: [] };
        const x = parId.get(c.id) || { ...base, _qte: 0, _listes: [], _controleDans: 0 };
        x._qte += Number(c.qte) || 1;
        x._listes.push(l);
        if (ctrl.has(c.id)) x._controleDans += 1;
        parId.set(c.id, x);
      }
    }
    return [...parId.values()]
      .map((x) => ({ ...x, _controle: x._controleDans === x._listes.length }))
      .sort((a, b) => `${a.marque} ${a.modele} ${a.cote}`.localeCompare(`${b.marque} ${b.modele} ${b.cote}`, 'fr'));
  }, [listesChoisies, d.phares]);

  const filtre = useFiltres(commandes);
  const visibles = cacher ? filtre.filtres.filter((p) => !p._controle) : filtre.filtres;
  const controles = new Set(commandes.filter((p) => p._controle).map((p) => p.id));
  const faits = filtre.filtres.filter((p) => p._controle).length;
  const peutCocher = ['admin', 'chine'].includes(d.profil?.role);

  async function basculer(id) {
    const p = commandes.find((x) => x.id === id);
    if (!p || !peutCocher) return;
    const nouveau = !p._controle;
    const modifs = p._listes.map((l) => {
      const s = new Set(l.controles || []);
      nouveau ? s.add(id) : s.delete(id);
      return { id: l.id, controles: [...s] };
    });
    // Affichage tout de suite, envoi ensuite
    setListes((ls) => (ls || []).map((l) => modifs.find((m) => m.id === l.id) ? { ...l, controles: modifs.find((m) => m.id === l.id).controles } : l));
    for (const m of modifs) {
      const { error } = await supabase.from('listes_commande').update({ controles: m.controles }).eq('id', m.id);
      if (error) {
        setErreur(`Pas enregistré (${error.message}). Vérifie la connexion puis réessaie.`);
        charger();
        return;
      }
    }
  }

  const nomListe = (l) => `Réf. FB-${String(l.numero || '').padStart(4, '0')} · ${dateCourte(l.cree_le)} · ${(l.phares || []).length} phare${(l.phares || []).length > 1 ? 's' : ''}`;

  return (
    <>
      <div style={{ padding: '10px 16px 0', display: 'grid', gap: 8 }}>
        <select value={choix} onChange={(e) => setChoix(e.target.value)} aria-label="Liste envoyée">
          <option value="toutes">Toutes les listes envoyées ({(listes || []).length})</option>
          {(listes || []).map((l) => (
            <option key={l.id} value={l.id}>
              {nomListe(l)}
              {(l.controles || []).length >= (l.phares || []).length && (l.phares || []).length ? ' ✓' : ''}
            </option>
          ))}
        </select>
      </div>
      <BarreFiltres {...filtre} />
      <main>
        {erreur && <div className="bandeau attention">{erreur}</div>}
        <h2 className="groupe">
          <span>
            {faits} / {filtre.filtres.length} contrôlé{faits > 1 ? 's' : ''}
          </span>
          <span className="etq-ligne" style={{ fontSize: 13 }}>
            Masquer les contrôlés
            <Interrupteur actif={cacher} onChange={setCacher} label="Masquer les phares contrôlés" />
          </span>
        </h2>
        {filtre.filtres.length > 0 && (
          <div className="commande2-barre" aria-hidden="true">
            <div style={{ width: `${Math.round((faits / filtre.filtres.length) * 100)}%` }} />
          </div>
        )}
        <div className="liste">
          {visibles.map((p) => (
            <CartePhare
              key={p.id}
              phare={p}
              onOuvrir={(x) => (d.phares.some((y) => y.id === x.id) ? setFiche(x) : null)}
              selection={controles}
              onSelection={peutCocher ? basculer : null}
              extra={
                <div className="commande2-info">
                  <strong>× {p._qte}</strong>
                  {p._controle ? <span className="commande2-ok">✓ contrôlé</span> : <span className="commande2-afaire">à contrôler</span>}
                </div>
              }
            />
          ))}
        </div>
        {!visibles.length && (
          <Vide
            titre={
              listes === null
                ? 'Chargement…'
                : !commandes.length
                  ? 'Aucun phare commandé'
                  : cacher && filtre.filtres.length
                    ? 'Tout est contrôlé ✓'
                    : 'Aucun phare avec ces filtres'
            }
            texte={!commandes.length && listes !== null ? 'Les phares apparaissent ici dès qu’une liste est envoyée au fournisseur depuis « Commande phare ».' : ''}
          />
        )}
        {peutCocher && commandes.length > 0 && <div className="aide" style={{ textAlign: 'center', marginTop: 8 }}>Touche la case à gauche d’un phare pour le marquer « contrôlé ».</div>}
      </main>
      {fiche && <FichePhare phare={fiche} onFermer={() => setFiche(null)} />}
    </>
  );
}
