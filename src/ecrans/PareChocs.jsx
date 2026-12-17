// Onglet « Commande pare-chocs » : on cherche les pare-chocs du site (lecture seule de Shopify),
// on les met dans la liste avec finition, options, période, livré nu ou avec calandre, quantité et prix,
// puis on envoie la liste au fournisseur (texte ou PDF, sans photo), avec une référence FB-xxxx.
import { useEffect, useMemo, useState } from 'react';
import { useDonnees } from '../lib/donnees.jsx';
import { appelFonction, supabase } from '../lib/supabase.js';
import { refListe } from '../lib/outils.js';
import {
  OPTIONS,
  datesAnnee,
  memeMarque,
  parMarque,
  cleMarque,
  nbMarque,
  titreMarque,
  finitionsDe,
  trierParPosition,
  lireTitre,
  ligneTexte,
  libPosition,
  pdfListe,
  texteListe,
  texteLivre,
  texteOptions,
  textePeriode,
  textePrix,
  totaux,
  yuan,
  euro
} from '../lib/pareChocs.js';
import { Champ, Feuille, Interrupteur, Segments, Vide } from '../composants/ui.jsx';
import { DeuxMontants, FicheCommande } from './Acomptes.jsx';
import { envoyerPret } from './Base.jsx';
import Corbeille from '../composants/Corbeille.jsx';

const n2 = (v) => (v === '' || v == null || Number.isNaN(Number(String(v).replace(',', '.'))) ? null : Math.round(Number(String(v).replace(',', '.')) * 100) / 100);
const PUCE = {
  height: 'auto',
  minHeight: 36,
  padding: '6px 12px',
  whiteSpace: 'normal'
};
const dateListe = (l) =>
  new Date(l.cree_le).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

export default function PareChocs() {
  const d = useDonnees();
  const patron = d.profil?.role === 'admin' && !!d.profil?.est_patron;
  const [lignes, setLignes] = useState(null);
  const [erreur, setErreur] = useState('');
  const [q, setQ] = useState('');
  const [resultats, setResultats] = useState(null);
  const [cherche, setCherche] = useState(false);
  const [pos, setPos] = useState(''); // '' = tous, 'avant', 'arriere'
  const [edite, setEdite] = useState(null); // ligne ouverte (ou {} pour une nouvelle à la main)
  const [avecPrix, setAvecPrix] = useState(false);
  const [etat, setEtat] = useState('');
  const [pret, setPret] = useState(null);
  const [historique, setHistorique] = useState(false);
  const [listes, setListes] = useState([]);
  const [stats, setStats] = useState({}); // indicateurs par fiche du site : rupture totale, best-seller
  const [seulRuptures, setSeulRuptures] = useState(false);
  const [marqueVue, setMarqueVue] = useState(''); // '' = toutes les marques, sinon ex. 'audi'
  const [choix, setChoix] = useState(null); // null = pas en mode sélection ; sinon Set des lignes cochées

  // Indicateurs (stock du modèle, best-sellers) : recalculés côté serveur au plus toutes les 6 h
  async function chargerStats(ids) {
    const liste = [...new Set(ids.filter(Boolean))];
    if (!liste.length) return;
    const { data } = await supabase.from('pare_chocs_stats').select('*').in('produit_id', liste);
    if (data) setStats((s) => ({ ...s, ...Object.fromEntries(data.map((x) => [x.produit_id, x])) }));
  }

  async function charger() {
    const { data, error } = await supabase.from('pare_chocs_commande').select('*').order('cree_le');
    if (error) return setErreur(error.message);
    setErreur('');
    setLignes(data || []);
    chargerStats((data || []).map((l) => l.shopify_id));
  }
  async function chargerListes() {
    const { data } = await supabase.from('listes_commande').select('*').eq('categorie', 'pare_chocs').order('cree_le', { ascending: false }).limit(200);
    setListes(data || []);
  }
  useEffect(() => {
    charger();
    chargerListes();
    // Calcul des indicateurs en plusieurs petits appels (au plus toutes les 6 h), puis on recharge
    (async () => {
      try {
        for (let i = 0; i < 25; i++) {
          const r = await appelFonction('stats-pare-chocs', {});
          if (!r?.suite) {
            if (!r?.deja) charger();
            break;
          }
        }
      } catch {
        /* indicateurs indisponibles : l'onglet marche quand même */
      }
    })();
  }, []);

  async function chercher(e, position = pos) {
    e?.preventDefault();
    if (!q.trim()) return;
    setCherche(true);
    try {
      const r = await appelFonction('recherche-pare-chocs', { q, position });
      setResultats(r.produits || []);
      chargerStats((r.produits || []).map((p) => p.id));
    } catch (err) {
      setResultats([]);
      window.alert(`Recherche impossible : ${err.message}`);
    }
    setCherche(false);
  }

  async function ajouterDuSite(p) {
    const info = lireTitre(p.titre, p.marque, p.type);
    // Mois/année et réf. constructeur repris des champs « année » et « référence constructeur » du site quand ils sont remplis
    const dates = datesAnnee(p.annee);
    if (dates) Object.assign(info, dates);
    if (p.ref_oe && !info.ref) info.ref = p.ref_oe.trim();
    const { data, error } = await supabase
      .from('pare_chocs_commande')
      .insert({
        ...info,
        position: p.position || info.position,
        shopify_id: p.id,
        titre_site: p.titre,
        stock_site: p.stock,
        quantite: 1
      })
      .select()
      .single();
    if (error) return window.alert(`Ajout impossible : ${error.message}`);
    setLignes((l) => [...(l || []), data]);
    setEdite(data);
  }

  async function quantite(l, delta) {
    const nq = Math.max(1, (l.quantite || 1) + delta);
    setLignes((ls) => ls.map((x) => (x.id === l.id ? { ...x, quantite: nq } : x)));
    await supabase.from('pare_chocs_commande').update({ quantite: nq }).eq('id', l.id);
  }

  async function retirer(l) {
    if (!window.confirm(`Retirer « ${[l.marque, l.modele].join(' ')} » de la liste ?`)) return;
    const { error } = await supabase.from('pare_chocs_commande').delete().eq('id', l.id);
    if (error) return window.alert(`Suppression impossible : ${error.message}`);
    setLignes((ls) => ls.filter((x) => x.id !== l.id));
  }

  async function vider() {
    const a = (lignes || []).filter((l) => !marqueSel || memeMarque(l, marqueSel.cle));
    if (
      !a.length ||
      !window.confirm(
        `Vider la liste${suffixe} (${a.length} modèle${a.length > 1 ? 's' : ''}) ? Les listes déjà envoyées restent dans l’historique.`
      )
    )
      return;
    const { error } = await supabase
      .from('pare_chocs_commande')
      .delete()
      .in(
        'id',
        a.map((x) => x.id)
      );
    if (error) return window.alert(`Impossible : ${error.message}`);
    const ids = new Set(a.map((x) => x.id));
    setLignes((ls) => ls.filter((x) => !ids.has(x.id)));
    setMarqueVue('');
  }

  // Préparer : enregistrer la liste (numéro FB-xxxx) puis fabriquer le texte ou le PDF
  // marque = null : toute la liste ; sinon seulement cette marque (ex. « audi »), pour un fournisseur à part
  async function preparer(pdf, marque = null) {
    const envoi = (lignes || []).filter((l) => !marque || memeMarque(l, marque.cle));
    if (!envoi.length) return;
    setEtat('Enregistrement…');
    const copie = envoi.map((l) => ({ ...l, qte: l.quantite }));
    const { data: liste, error } = await supabase
      .from('listes_commande')
      .insert({
        type: pdf ? 'pdf' : 'liste',
        avec_ref: true,
        phares: copie,
        categorie: 'pare_chocs',
        nom: marque ? marque.nom : null
      })
      .select()
      .single();
    if (error) window.alert(`La liste n'a pas pu être enregistrée dans l'historique : ${error.message}`);
    const ref = refListe(liste?.numero);
    try {
      setEtat(pdf ? 'Création du PDF…' : 'Préparation…');
      const p = pdf
        ? {
            fichiers: [await pdfListe(envoi, { prix: avecPrix, ref, marque: marque?.nom })],
            texte: null,
            pdf: true
          }
        : {
            fichiers: [],
            texte: texteListe(envoi, { prix: avecPrix, ref, marque: marque?.nom }),
            pdf: false
          };
      p.titre = pdf ? p.fichiers[0].name : `Commande pare-chocs${marque ? ` ${marque.nom}` : ''}`;
      p.marque = marque?.nom || '';
      setPret({ ...p, idListe: liste?.id, ref, nb: envoi.length });
      if (liste) setListes((ls) => [liste, ...ls]);
    } catch (e) {
      window.alert(`Préparation impossible : ${e.message || e}`);
      if (liste) await supabase.from('listes_commande').delete().eq('id', liste.id);
    }
    setEtat('');
  }

  const marques = useMemo(() => parMarque(lignes || []), [lignes]);
  const marqueSel = marques.find((m) => m.cle === marqueVue) || null;
  const vues = useMemo(() => (lignes || []).filter((l) => !marqueSel || memeMarque(l, marqueSel.cle)), [lignes, marqueSel]);
  const t = useMemo(() => totaux(vues), [vues]);
  const suffixe = marqueSel ? ` ${marqueSel.nom}` : '';

  async function supprimerChoix() {
    const ids = [...(choix || [])];
    if (!ids.length) return;
    if (!window.confirm(`Supprimer ${ids.length} pare-choc${ids.length > 1 ? 's' : ''} de la liste ?`)) return;
    const { error } = await supabase.from('pare_chocs_commande').delete().in('id', ids);
    if (error) return window.alert(`Suppression impossible : ${error.message}`);
    setLignes((ls) => ls.filter((x) => !choix.has(x.id)));
    setChoix(null);
  }
  const cocher = (id) =>
    setChoix((c) => {
      const n = new Set(c);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <>
      <div className="outils">
        <form onSubmit={chercher} className="recherche" style={{ display: 'flex', gap: 8 }}>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Chercher sur le site : clio 5 avant, a4 b9…"
            aria-label="Chercher un pare-choc du site"
            style={{ flex: 1 }}
          />
          <button type="submit" className="btn btn-noir" style={{ height: 40 }} disabled={cherche}>
            {cherche ? '…' : 'Chercher'}
          </button>
        </form>
        <div style={{ marginTop: 8 }}>
          <Segments
            valeur={pos}
            onChange={(v) => {
              setPos(v);
              if (q.trim()) chercher(null, v);
            }}
            options={[
              ['', 'Avant et arrière'],
              ['avant', 'Avant'],
              ['arriere', 'Arrière']
            ]}
          />
        </div>
      </div>
      <main>
        {erreur && <div className="bandeau erreur">Chargement impossible : {erreur}</div>}

        {resultats && (
          <div className="bloc" style={{ marginBottom: 12 }}>
            <div className="lab" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>
                {resultats.length} pare-choc{resultats.length > 1 ? 's' : ''} trouvé{resultats.length > 1 ? 's' : ''} sur le site
              </span>
              <button type="button" className="lien-btn" style={{ padding: 0 }} onClick={() => setResultats(null)}>
                Fermer
              </button>
            </div>
            {!resultats.length && <div className="aide">Rien trouvé. Essaie avec moins de mots (ex. « clio 5 »).</div>}
            {resultats.length > 0 && (
              <div className="ligne-r" style={{ margin: '0 0 8px' }}>
                <span>
                  Voir seulement les ruptures
                  <small>{resultats.filter((p) => (stats[p.id]?.stock ?? p.stock) <= 0).length} en rupture dans cette recherche</small>
                </span>
                <Interrupteur actif={seulRuptures} label="Voir seulement les ruptures" onChange={setSeulRuptures} />
              </div>
            )}
            <div className="liste" style={{ gap: 6 }}>
              {resultats
                .filter((p) => !seulRuptures || (stats[p.id]?.stock ?? p.stock) <= 0)
                .map((p) => {
                  const deja = (lignes || []).some((l) => l.shopify_id === p.id);
                  return (
                    <div key={p.id} className="carte" style={{ alignItems: 'center' }}>
                      <div className="corps">
                        <div style={{ fontSize: 14, fontWeight: 600 }}>{p.titre}</div>
                        <div
                          style={{
                            fontSize: 12,
                            color: 'var(--texte-2)',
                            display: 'flex',
                            gap: 6,
                            alignItems: 'center',
                            marginTop: 2
                          }}
                        >
                          <span
                            className="pastille"
                            style={{
                              background: p.position === 'arriere' ? '#333' : '#c92a2a',
                              color: '#fff',
                              fontWeight: 700
                            }}
                          >
                            {p.position === 'arriere' ? 'ARRIÈRE' : 'AVANT'}
                          </span>
                          Stock site : {p.stock ?? '—'}
                        </div>
                        <Indicateurs stock={p.stock} stat={stats[p.id]} />
                      </div>
                      <button type="button" className={deja ? 'btn' : 'btn btn-rouge'} style={{ height: 36, padding: '0 12px', fontSize: 13 }} onClick={() => ajouterDuSite(p)}>
                        {deja ? '+ Encore' : '+ Ajouter'}
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        <div className="deux" style={{ marginBottom: 10 }}>
          <button type="button" className="btn" onClick={() => setEdite({})}>
            + Ajouter à la main
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              chargerListes();
              setHistorique(true);
            }}
          >
            🗂️ Listes envoyées ({listes.filter((x) => !x.supprimee_le).length})
          </button>
        </div>

        {lignes && lignes.length > 0 && (
          <>
            {marques.length > 0 && (
              <div className="puces" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
                <button
                  type="button"
                  className={!marqueSel ? 'puce on' : 'puce'}
                  style={{ height: 'auto', minHeight: 38, padding: '6px 14px' }}
                  onClick={() => {
                    setMarqueVue('');
                    setChoix(null);
                  }}
                >
                  Toutes ({(lignes || []).reduce((s, x) => s + (Number(x.quantite) || 0), 0)})
                </button>
                {marques.map((m) => (
                  <button
                    key={m.cle}
                    type="button"
                    className={marqueSel?.cle === m.cle ? 'puce on' : 'puce'}
                    style={{ height: 'auto', minHeight: 38, padding: '6px 14px', fontWeight: 800 }}
                    onClick={() => {
                      setMarqueVue(m.cle);
                      setChoix(null);
                    }}
                  >
                    {m.nom} ({m.total})
                  </button>
                ))}
              </div>
            )}
            <div className="bloc" style={{ marginBottom: 10 }}>
              <div className="lab">
                {marqueSel ? `${marqueSel.nom} : ` : ''}
                {t.nb} pare-choc{t.nb > 1 ? 's' : ''} à commander · {vues.length} modèle{vues.length > 1 ? 's' : ''}
                {marqueSel ? ` (${marqueSel.avant} avant · ${marqueSel.arriere} arrière)` : ''}
              </div>
              {t.sansRmb < vues.length || t.sansEur < vues.length ? (
                <div
                  style={{
                    display: 'flex',
                    gap: 16,
                    flexWrap: 'wrap',
                    fontSize: 20,
                    fontWeight: 800
                  }}
                >
                  <span>{yuan(t.rmb)}</span>
                  <span>{euro(t.eur)}</span>
                </div>
              ) : (
                <div className="aide" style={{ margin: 0 }}>
                  Pas encore de prix : ajoute-les dans chaque pare-choc (Modifier) pour voir le total.
                </div>
              )}
              {(t.sansRmb > 0 || t.sansEur > 0) && (t.sansRmb < vues.length || t.sansEur < vues.length) && (
                <div className="aide" style={{ margin: '4px 0 0' }}>
                  Lignes sans prix pas comptées : {Math.max(t.sansRmb, t.sansEur)}.
                </div>
              )}
              <div className="ligne-r" style={{ marginTop: 8 }}>
                <span>
                  Mettre les prix dans la liste envoyée
                  <small>{avecPrix ? 'Le fournisseur verra les prix et le total' : 'Sans prix (conseillé pour une demande de prix)'}</small>
                </span>
                <Interrupteur actif={avecPrix} label="Mettre les prix dans la liste envoyée" onChange={setAvecPrix} />
              </div>
            </div>
            <div className="deux" style={{ marginBottom: 10 }}>
              <button type="button" className="btn" onClick={() => preparer(false, marqueSel)} disabled={!!etat}>
                {etat || `Envoyer la liste${suffixe}`}
              </button>
              <button type="button" className="btn btn-noir" onClick={() => preparer(true, marqueSel)} disabled={!!etat}>
                {etat || `PDF${suffixe}`}
              </button>
            </div>
            {!marqueSel && marques.length > 1 && (
              <div className="bloc" style={{ marginBottom: 10 }}>
                <div className="lab">Par marque (pour envoyer à des fournisseurs différents)</div>
                {marques.map((m) => (
                  <div key={m.cle} style={{ padding: '8px 0', borderTop: '1px solid var(--bord, #eee)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                      <strong style={{ fontSize: 16 }}>{m.nom}</strong>
                      <span style={{ fontSize: 16, fontWeight: 800 }}>Qté {m.total}</span>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--texte-2)', margin: '2px 0 6px' }}>
                      {m.avant} avant · {m.arriere} arrière · {m.modeles} modèle{m.modeles > 1 ? 's' : ''}
                    </div>
                    <div className="deux">
                      <button type="button" className="btn" style={{ height: 38, fontSize: 13 }} onClick={() => preparer(false, m)} disabled={!!etat}>
                        Envoyer {m.nom}
                      </button>
                      <button type="button" className="btn btn-noir" style={{ height: 38, fontSize: 13 }} onClick={() => preparer(true, m)} disabled={!!etat}>
                        PDF {m.nom}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {vues.length > 0 && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            {!choix ? (
              <button type="button" className="btn" style={{ height: 38, fontSize: 13 }} onClick={() => setChoix(new Set())}>
                ☑️ Sélectionner pour supprimer
              </button>
            ) : (
              <>
                <button type="button" className="btn" style={{ height: 38, fontSize: 13 }} onClick={() => setChoix(choix.size === vues.length ? new Set() : new Set(vues.map((x) => x.id)))}>
                  {choix.size === vues.length ? 'Tout décocher' : `Tout cocher${suffixe}`}
                </button>
                <button type="button" className="btn btn-danger" style={{ height: 38, fontSize: 13 }} disabled={!choix.size} onClick={supprimerChoix}>
                  Supprimer ({choix.size})
                </button>
                <button type="button" className="btn" style={{ height: 38, fontSize: 13 }} onClick={() => setChoix(null)}>
                  Annuler
                </button>
              </>
            )}
          </div>
        )}
        <div className="liste">
          {trierParPosition(vues).map((l, i, tri) => (
            <div key={l.id} style={{ display: 'contents' }}>
              {(i === 0 || (tri[i - 1].position === 'arriere') !== (l.position === 'arriere')) && (
                <div
                  style={{
                    background: l.position === 'arriere' ? '#333' : '#c92a2a',
                    color: '#fff',
                    fontWeight: 800,
                    padding: '6px 12px',
                    borderRadius: 8,
                    marginTop: i ? 8 : 0
                  }}
                >
                  PARE-CHOCS {l.position === 'arriere' ? 'ARRIÈRE' : 'AVANT'} (
                  {tri.filter((x) => (x.position === 'arriere') === (l.position === 'arriere')).reduce((t, x) => t + (Number(x.quantite) || 0), 0)})
                </div>
              )}
              {(i === 0 || cleMarque(tri[i - 1]) !== cleMarque(l)) && (
                <div style={{ fontWeight: 800, fontSize: 15, padding: '4px 2px', marginTop: 6, borderBottom: '2px solid var(--texte, #111)' }}>
                  {titreMarque(l)} ({nbMarque(tri, l)})
                </div>
              )}
              <div className="carte" style={{ display: 'block', outline: choix?.has(l.id) ? '3px solid #e03131' : 'none' }}>
                {choix && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, marginBottom: 6 }}>
                    <input type="checkbox" checked={choix.has(l.id)} onChange={() => cocher(l.id)} style={{ width: 22, height: 22 }} />
                    {choix.has(l.id) ? 'Coché pour suppression' : 'Cocher'}
                  </label>
                )}
                <button
                  type="button"
                  onClick={() => (choix ? cocher(l.id) : setEdite(l))}
                  style={{
                    all: 'unset',
                    cursor: 'pointer',
                    display: 'block',
                    width: '100%'
                  }}
                >
                  <div className="titre">
                    {i + 1}. {[l.marque, l.modele].filter(Boolean).join(' ') || 'Pare-choc'} — {libPosition(l.position)}
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      color: 'var(--texte-2)',
                      marginTop: 3
                    }}
                  >
                    {[textePeriode(l), l.finition || 'Standard'].filter(Boolean).join(' · ')}
                  </div>
                  <div className="pastilles">
                    <span className="pastille">{texteOptions(l)}</span>
                    <span className="pastille">{texteLivre(l)}</span>
                    {l.ref && <span className="pastille">Réf. {l.ref}</span>}
                    {textePrix(l) && <span className="pastille">{textePrix(l)}</span>}
                    {(stats[l.shopify_id]?.stock ?? l.stock_site) != null && <span className="pastille">Stock site : {stats[l.shopify_id]?.stock ?? l.stock_site}</span>}
                  </div>
                  {l.shopify_id && <Indicateurs stock={stats[l.shopify_id]?.stock ?? l.stock_site} stat={stats[l.shopify_id]} />}
                </button>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    marginTop: 8
                  }}
                >
                  <button type="button" className="btn" style={{ height: 36, width: 40, padding: 0 }} onClick={() => quantite(l, -1)} aria-label="Moins un">
                    −
                  </button>
                  <strong style={{ minWidth: 56, textAlign: 'center' }}>Qté {l.quantite}</strong>
                  <button type="button" className="btn" style={{ height: 36, width: 40, padding: 0 }} onClick={() => quantite(l, 1)} aria-label="Plus un">
                    +
                  </button>
                  <span style={{ flex: 1 }} />
                  <button type="button" className="btn" style={{ height: 36, padding: '0 12px', fontSize: 13 }} onClick={() => setEdite(l)}>
                    Modifier
                  </button>
                  <button type="button" className="btn btn-danger" style={{ height: 36, padding: '0 12px', fontSize: 13 }} onClick={() => retirer(l)}>
                    Retirer
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
        {lignes && !lignes.length && <Vide titre="Liste vide" texte="Cherche un pare-choc du site en haut (ex. « clio 5 avant »), ou ajoute-le à la main." />}
        {vues.length > 0 && !choix && (
          <button type="button" className="btn btn-plein" style={{ marginTop: 14 }} onClick={vider}>
            Vider la liste{suffixe}
          </button>
        )}
      </main>

      {edite && (
        <FicheLigne
          l={edite}
          onFermer={() => setEdite(null)}
          onEnregistre={(x, nouvelle) => {
            setLignes((ls) => (nouvelle ? [...(ls || []), x] : ls.map((y) => (y.id === x.id ? x : y))));
            setEdite(null);
          }}
        />
      )}

      {pret && (
        <Feuille
          titre={`${pret.pdf ? 'PDF prêt' : 'Liste prête'}${pret.marque ? ` ${pret.marque}` : ''}${pret.ref ? ` · Réf. ${pret.ref}` : ''}`}
          onFermer={async () => {
            if (pret.idListe) {
              await supabase.from('listes_commande').delete().eq('id', pret.idListe);
              setListes((ls) => ls.filter((x) => x.id !== pret.idListe));
            }
            setPret(null);
          }}
          pied={
            <button
              type="button"
              className="btn btn-rouge btn-plein"
              onClick={async () => {
                if (await envoyerPret(pret)) setPret(null);
              }}
            >
              Envoyer (WhatsApp, WeChat…)
            </button>
          }
        >
          <div className="aide" style={{ marginTop: 0 }}>
            {pret.nb} modèle{pret.nb > 1 ? 's' : ''}, {avecPrix ? 'avec les prix' : 'sans prix'}, sans photo. Appuie sur « Envoyer » pour choisir WhatsApp, WeChat ou une autre appli. La liste est
            gardée dans « Listes envoyées ».
          </div>
          {pret.texte && (
            <pre
              style={{
                whiteSpace: 'pre-wrap',
                fontSize: 12,
                background: 'var(--fond, #f5f5f5)',
                padding: 10,
                borderRadius: 8
              }}
            >
              {pret.texte}
            </pre>
          )}
        </Feuille>
      )}

      {historique && (
        <ListesPareChocs
          listes={listes}
          patron={patron}
          d={d}
          onChange={setListes}
          onFermer={() => setHistorique(false)}
          onRemettre={async (items) => {
            const champs = [
              'shopify_id',
              'titre_site',
              'stock_site',
              'marque',
              'modele',
              'position',
              'debut',
              'fin',
              'finition',
              'options',
              'option_autre',
              'livre',
              'quantite',
              'ref',
              'prix_rmb',
              'prix_eur',
              'note'
            ];
            const rows = items.map((x) => Object.fromEntries(champs.map((c) => [c, c === 'quantite' ? x.qte || x.quantite || 1 : (x[c] ?? null)])));
            for (const r of rows) {
              r.options = r.options || [];
              r.marque = r.marque || '';
              r.modele = r.modele || '';
              r.position = r.position || 'avant';
              r.livre = r.livre || 'nu';
            }
            const { error } = await supabase.from('pare_chocs_commande').insert(rows);
            if (error) return window.alert(`Impossible : ${error.message}`);
            setHistorique(false);
            charger();
          }}
        />
      )}
    </>
  );
}

// Fiche d'une ligne : marque, modèle, avant/arrière, période, finition, options, livré, quantité, réf, prix
function FicheLigne({ l, onFermer, onEnregistre }) {
  const nouvelle = !l.id;
  const [x, setX] = useState(() => ({
    marque: '',
    modele: '',
    position: 'avant',
    debut: '',
    fin: '',
    finition: 'Standard',
    options: [],
    option_autre: '',
    livre: 'nu',
    quantite: 1,
    ref: '',
    note: '',
    ...l
  }));
  const [rmb, setRmb] = useState(l.prix_rmb != null ? String(l.prix_rmb) : '');
  const [eur, setEur] = useState(l.prix_eur != null ? String(l.prix_eur) : '');
  const [autreFinition, setAutreFinition] = useState('');
  const [occupe, setOccupe] = useState(false);
  const maj = (k) => (e) => setX((y) => ({ ...y, [k]: e.target.value }));
  const finitions = finitionsDe(x.marque);
  const finitionListe = finitions.includes(x.finition || 'Standard');
  const basculer = (o) =>
    setX((y) => ({
      ...y,
      options: y.options.includes(o) ? y.options.filter((z) => z !== o) : [...y.options, o]
    }));
  const moisAnnee = (v) =>
    v
      .replace(/[^\d/]/g, '')
      .replace(/^(\d{2})(\d)/, '$1/$2')
      .slice(0, 7);

  async function enregistrer() {
    if (!x.marque.trim() && !x.modele.trim()) return window.alert('Tape au moins la marque et le modèle.');
    setOccupe(true);
    const ligne = {
      marque: x.marque.trim(),
      modele: x.modele.trim(),
      position: x.position,
      debut: x.debut?.trim() || null,
      fin: x.fin?.trim() || null,
      finition: (finitionListe ? x.finition : autreFinition.trim() || x.finition) || 'Standard',
      options: x.options,
      option_autre: x.option_autre?.trim() || null,
      livre: x.livre,
      quantite: Math.max(1, parseInt(x.quantite, 10) || 1),
      ref: x.ref?.trim() || null,
      prix_rmb: n2(rmb),
      prix_eur: n2(eur),
      note: x.note?.trim() || null
    };
    const res = nouvelle ? await supabase.from('pare_chocs_commande').insert(ligne).select().single() : await supabase.from('pare_chocs_commande').update(ligne).eq('id', l.id).select().single();
    setOccupe(false);
    if (res.error) return window.alert(`Enregistrement impossible : ${res.error.message}`);
    onEnregistre(res.data, nouvelle);
  }

  return (
    <Feuille
      titre={nouvelle ? 'Ajouter un pare-choc' : 'Pare-choc'}
      onFermer={onFermer}
      pied={
        <button type="button" className="btn btn-rouge btn-plein" onClick={enregistrer} disabled={occupe}>
          {occupe ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      }
    >
      {l.titre_site && (
        <div className="aide" style={{ marginTop: 0 }}>
          Sur le site : {l.titre_site}
        </div>
      )}
      <div className="deux">
        <Champ label="Marque">
          <input value={x.marque} onChange={maj('marque')} placeholder="Ex. Audi" />
        </Champ>
        <Champ label="Modèle et phase">
          <input value={x.modele} onChange={maj('modele')} placeholder="Ex. A4 B9 Phase 2" />
        </Champ>
      </div>
      <Segments
        valeur={x.position}
        onChange={(v) => setX((y) => ({ ...y, position: v }))}
        options={[
          ['avant', 'Avant'],
          ['arriere', 'Arrière']
        ]}
      />
      <div className="deux" style={{ marginTop: 10 }}>
        <Champ label="Du (mois/année)">
          <input value={x.debut || ''} onChange={(e) => setX((y) => ({ ...y, debut: moisAnnee(e.target.value) }))} inputMode="numeric" placeholder="05/2019" />
        </Champ>
        <Champ label="Au (vide = à partir de)">
          <input value={x.fin || ''} onChange={(e) => setX((y) => ({ ...y, fin: moisAnnee(e.target.value) }))} inputMode="numeric" placeholder="12/2023" />
        </Champ>
      </div>

      <div className="lab">Finition du modèle</div>
      <div className="puces" style={{ flexWrap: 'wrap' }}>
        {finitions.map((f) => (
          <button key={f} type="button" className={x.finition === f ? 'puce on' : 'puce'} style={PUCE} onClick={() => setX((y) => ({ ...y, finition: f }))}>
            {f}
          </button>
        ))}
        <button type="button" className={!finitionListe ? 'puce on' : 'puce'} style={PUCE} onClick={() => setX((y) => ({ ...y, finition: autreFinition || 'Autre' }))}>
          Autre
          {!finitionListe && x.finition !== 'Autre' ? ` : ${x.finition}` : ''}
        </button>
      </div>
      {!finitionListe && (
        <Champ label="Autre finition">
          <input
            value={autreFinition || (x.finition !== 'Autre' ? x.finition : '')}
            onChange={(e) => {
              setAutreFinition(e.target.value);
              setX((y) => ({ ...y, finition: e.target.value || 'Autre' }));
            }}
            placeholder="Ex. Black Edition"
          />
        </Champ>
      )}

      <div className="lab">Options</div>
      <div className="puces" style={{ flexWrap: 'wrap' }}>
        {OPTIONS.map(([k, lib]) => (
          <button key={k} type="button" className={x.options.includes(k) ? 'puce on' : 'puce'} style={PUCE} aria-pressed={x.options.includes(k)} onClick={() => basculer(k)}>
            {x.options.includes(k) ? '✓ ' : ''}
            {lib}
          </button>
        ))}
      </div>
      <Champ label="Autre option (facultatif)">
        <input value={x.option_autre || ''} onChange={maj('option_autre')} placeholder="Ex. caméra, crochet de remorquage…" />
      </Champ>

      <div className="lab">Livré</div>
      <Segments
        valeur={x.livre}
        onChange={(v) => setX((y) => ({ ...y, livre: v }))}
        options={[
          ['nu', 'Nu'],
          ['calandre', 'Avec calandre et grilles']
        ]}
      />

      <div className="deux" style={{ marginTop: 10 }}>
        <Champ label="Quantité">
          <input
            inputMode="numeric"
            value={x.quantite}
            onChange={(e) =>
              setX((y) => ({
                ...y,
                quantite: e.target.value.replace(/\D/g, '')
              }))
            }
          />
        </Champ>
        <Champ label="Réf. (facultatif)">
          <input value={x.ref || ''} onChange={maj('ref')} placeholder="Si tu l’as" />
        </Champ>
      </div>

      <div className="lab">Prix à la pièce</div>
      <DeuxMontants
        rmb={rmb}
        eur={eur}
        labelRmb="Prix en ¥"
        labelEur="Prix en €"
        onChange={(r, e) => {
          setRmb(r);
          setEur(e);
        }}
      />
      <Champ label="Note (facultatif)">
        <input value={x.note || ''} onChange={maj('note')} />
      </Champ>
      <div className="aide">
        Dans la liste :{' '}
        {ligneTexte(
          {
            ...x,
            finition: finitionListe ? x.finition : autreFinition || x.finition,
            quantite: x.quantite || 1,
            prix_rmb: n2(rmb),
            prix_eur: n2(eur)
          },
          { prix: true }
        )}
      </div>
    </Feuille>
  );
}

// Historique des listes de pare-chocs envoyées
function ListesPareChocs({ listes: toutes, patron, d, onChange, onFermer, onRemettre }) {
  const [ouverte, setOuverte] = useState(null);
  // Corbeille : les listes supprimées sont gardées et peuvent être remises
  const listes = toutes.filter((x) => !x.supprimee_le);
  const corbeille = toutes.filter((x) => x.supprimee_le).sort((a, b) => b.supprimee_le.localeCompare(a.supprimee_le));
  const [voirCorbeille, setVoirCorbeille] = useState(false);
  const nomEquipe = Object.fromEntries((d.equipe || []).map((e) => [e.id, e.nom]));
  const [creer, setCreer] = useState(false);
  const [acomptes, setAcomptes] = useState(null);
  const l = ouverte && listes.find((x) => x.id === ouverte);
  useEffect(() => {
    setAcomptes(null);
    if (!patron || !ouverte) return;
    supabase
      .from('commandes_fournisseur')
      .select('id, fournisseur_nom')
      .eq('liste_id', ouverte)
      .then(({ data }) => setAcomptes(data || []));
  }, [patron, ouverte]);

  const nb = (x) => (x.phares || []).reduce((t, y) => t + (Number(y.qte || y.quantite) || 0), 0);

  if (l && creer) {
    const t = totaux(
      (l.phares || []).map((y) => ({
        ...y,
        quantite: y.qte || y.quantite || 1
      }))
    );
    return (
      <FicheCommande
        initial={{
          liste_id: l.id,
          titre: `Commande pare-chocs Réf. ${refListe(l.numero)}`,
          total_rmb: t.rmb || null,
          total_eur: t.eur || null
        }}
        fournisseurs={d.fournisseurs || []}
        onFermer={() => setCreer(false)}
        onEnregistre={() => {
          setCreer(false);
          onFermer();
          window.dispatchEvent(new CustomEvent('ouvrir-onglet', { detail: 'acomptes' }));
        }}
      />
    );
  }

  if (l) {
    const items = trierParPosition(l.phares || []);
    return (
      <Feuille
        titre={`Réf. ${refListe(l.numero)}`}
        onFermer={() => setOuverte(null)}
        pied={
          <button type="button" className="btn btn-rouge btn-plein" onClick={() => onRemettre(items)}>
            Remettre ces pare-chocs dans la liste
          </button>
        }
      >
        <div className="details">
          {l.type === 'pdf' ? 'PDF' : 'Liste'} envoyée le {dateListe(l)} · {nb(l)} pare-choc{nb(l) > 1 ? 's' : ''} ({items.length} modèle
          {items.length > 1 ? 's' : ''})
        </div>
        {patron && acomptes && (
          <div className="bloc" style={{ margin: '8px 0' }}>
            {acomptes.length ? (
              <>
                <div className="aide" style={{ marginTop: 0 }}>
                  Acompte déjà créé : {acomptes.map((a) => a.fournisseur_nom).join(', ')}
                </div>
                <button type="button" className="btn btn-plein" onClick={() => window.dispatchEvent(new CustomEvent('ouvrir-onglet', { detail: 'acomptes' }))}>
                  Voir dans l’onglet Acomptes
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-noir btn-plein" onClick={() => setCreer(true)}>
                💰 Créer l’acompte pour cette liste
              </button>
            )}
          </div>
        )}
        <div className="liste" style={{ gap: 6 }}>
          {items.map((y, i) => (
            <div key={i} className="carte">
              <div className="corps" style={{ fontSize: 14 }}>
                {i + 1}. {ligneTexte({ ...y, quantite: y.qte || y.quantite }, { prix: true })}
              </div>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-danger btn-plein"
          style={{ marginTop: 12 }}
          onClick={async () => {
            if (!window.confirm('Mettre cette liste à la corbeille ? Tu pourras la remettre si c’est une erreur.')) return;
            const maj = { supprimee_le: new Date().toISOString(), supprimee_par: d.profil?.id || null };
            const { error } = await supabase.from('listes_commande').update(maj).eq('id', l.id);
            if (error) return window.alert(`Suppression impossible : ${error.message}`);
            onChange(toutes.map((x) => (x.id === l.id ? { ...x, ...maj } : x)));
            setOuverte(null);
          }}
        >
          🗑️ Supprimer cette liste (corbeille)
        </button>
      </Feuille>
    );
  }

  if (voirCorbeille) {
    return (
      <Corbeille
        items={corbeille}
        titre={(x) => `Réf. ${refListe(x.numero)}${x.nom ? ` · ${x.nom}` : ''}`}
        details={(x) => `${x.type === 'pdf' ? 'PDF' : 'Liste'} · ${dateListe(x)} · ${nb(x)} pare-choc${nb(x) > 1 ? 's' : ''}`}
        nomPar={(id) => nomEquipe[id]}
        onRemettre={async (x) => {
          const { error } = await supabase.from('listes_commande').update({ supprimee_le: null, supprimee_par: null }).eq('id', x.id);
          if (error) return window.alert(`Impossible de remettre la liste : ${error.message}`);
          onChange(toutes.map((y) => (y.id === x.id ? { ...y, supprimee_le: null, supprimee_par: null } : y)));
        }}
        onEffacer={
          patron
            ? async (x) => {
                if (!window.confirm(`Effacer pour de bon la liste Réf. ${refListe(x.numero)} ? Elle ne pourra plus être remise.`)) return;
                const { error } = await supabase.from('listes_commande').delete().eq('id', x.id);
                if (error) return window.alert(`Effacement impossible : ${error.message}`);
                onChange(toutes.filter((y) => y.id !== x.id));
              }
            : null
        }
        onFermer={() => setVoirCorbeille(false)}
      />
    );
  }

  return (
    <Feuille titre="Listes de pare-chocs envoyées" onFermer={onFermer}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', margin: '0 0 8px' }}>
        <button type="button" className="btn" style={{ height: 38, fontSize: 13 }} onClick={() => setVoirCorbeille(true)}>
          🗑️ Corbeille ({corbeille.length})
        </button>
      </div>
      {!listes.length && <Vide titre="Aucune liste envoyée" texte="La prochaine liste de pare-chocs envoyée apparaîtra ici avec sa référence." />}
      <div className="liste">
        {listes.map((x) => (
          <button type="button" className="carte" key={x.id} onClick={() => setOuverte(x.id)} style={{ textAlign: 'left', width: '100%' }}>
            <div className="corps">
              <div className="titre">
                Réf. {refListe(x.numero)}
                {x.nom ? ` · ${x.nom}` : ''}
              </div>
              <div style={{ fontSize: 13, color: 'var(--texte-2)', marginTop: 3 }}>
                {x.type === 'pdf' ? 'PDF' : 'Liste'} · {dateListe(x)} · {nb(x)} pare-choc{nb(x) > 1 ? 's' : ''} ({(x.phares || []).length} modèle{(x.phares || []).length > 1 ? 's' : ''})
              </div>
            </div>
          </button>
        ))}
      </div>
    </Feuille>
  );
}

// Pastilles bien visibles : rupture (gros point rouge), URGENT (plus aucun stock sur ce modèle), best-seller (étoile)
function Indicateurs({ stock, stat }) {
  const rupture = stock != null && stock <= 0;
  const totale = !!stat && stat.stock_groupe <= 0;
  if (!rupture && !totale && !stat?.best) return null;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
      {totale ? (
        <span
          style={{
            background: '#e03131',
            color: '#fff',
            fontWeight: 900,
            fontSize: 13,
            padding: '5px 10px',
            borderRadius: 8,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            boxShadow: '0 0 0 3px #ffc9c9'
          }}
        >
          🚨 URGENT · plus aucun en stock sur ce modèle
        </span>
      ) : (
        rupture && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: 13, color: '#c92a2a' }}>
            <span style={{ width: 16, height: 16, borderRadius: '50%', background: '#e03131', display: 'inline-block', boxShadow: '0 0 0 3px #ffe3e3' }} />
            Rupture
          </span>
        )
      )}
      {stat?.best && (
        <span style={{ background: '#fcc419', color: '#3b2f00', fontWeight: 800, fontSize: 13, padding: '5px 10px', borderRadius: 8 }}>
          ⭐ Best-seller{stat.ventes_groupe ? ` · ${stat.ventes_groupe} vendus en ligne` : ''}
        </span>
      )}
    </div>
  );
}
