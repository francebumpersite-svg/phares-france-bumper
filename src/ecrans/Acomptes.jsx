// Onglet Acomptes (patron et Moussa) : pour chaque commande fournisseur, les acomptes versés (date, ¥, €),
// le total payé et le reste à payer jusqu'au solde.
import { useEffect, useMemo, useState } from 'react';
import { useDonnees } from '../lib/donnees.jsx';
import { supabase } from '../lib/supabase.js';
import { changesEnCache, notreTaux, tauxEnCache } from '../lib/taux.js';
import { Champ, Feuille, Segments, Vide } from '../composants/ui.jsx';
import { refListe } from '../lib/outils.js';

// « Réf. FB-0003 · 198 phares (111 modèles) »
const nbPhares = (l) => (l?.phares || []).reduce((t, x) => t + (Number(x.qte) || 0), 0);
const texteListe = (l) => {
  if (!l) return '';
  const n = nbPhares(l);
  const m = (l.phares || []).length;
  const mot = l.categorie === 'pare_chocs' ? 'pare-choc' : 'phare';
  return `Réf. ${refListe(l.numero)} · ${n} ${mot}${n > 1 ? 's' : ''} (${m} modèle${m > 1 ? 's' : ''})`;
};

const n2 = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Math.round(Number(String(v).replace(',', '.')) * 100) / 100);
const fmt = (v, dec = 2) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v || 0);
const yuan = (v) => `${fmt(v, Number.isInteger(Math.round((v || 0) * 100) / 100) ? 0 : 2)} ¥`;
const euro = (v) => `${fmt(v)} €`;
const aujourdhui = () => new Date().toISOString().slice(0, 10);
const dateFr = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR') : '');

// 1 € = x ¥ : notre taux (dernier change noté) sinon l'officiel
function tauxEurYuan() {
  return notreTaux(changesEnCache())?.EUR?.taux || tauxEnCache()?.CNY || null;
}

function bilan(c) {
  const v = c.versements || [];
  const payeRmb = v.reduce((t, x) => t + Number(x.montant_rmb || 0), 0);
  const payeEur = v.reduce((t, x) => t + Number(x.montant_eur || 0), 0);
  const resteRmb = c.total_rmb != null ? Number(c.total_rmb) - payeRmb : null;
  const resteEur = c.total_eur != null ? Number(c.total_eur) - payeEur : null;
  // Soldée : le reste est à 0 dans la monnaie de référence (¥ si le total en ¥ est connu, sinon €)
  const reste = resteRmb != null ? resteRmb : resteEur;
  const solde = reste != null && reste <= 0.005;
  const part = c.total_rmb ? payeRmb / Number(c.total_rmb) : c.total_eur ? payeEur / Number(c.total_eur) : 0;
  return { payeRmb, payeEur, resteRmb, resteEur, solde, part: Math.max(0, Math.min(1, part)) };
}

// Deux cases ¥ / € : la case vide (ou déjà calculée) se remplit avec notre taux quand on tape dans l'autre
export function DeuxMontants({ rmb, eur, onChange, labelRmb = 'Montant en ¥', labelEur = 'Montant en €' }) {
  const taux = tauxEurYuan();
  const [auto, setAuto] = useState(null); // 'eur' ou 'rmb' : la case remplie par le calcul
  const conv = (v, versEur) => {
    const x = n2(v);
    if (x == null || !taux) return '';
    return String(Math.round((versEur ? x / taux : x * taux) * 100) / 100);
  };
  function tapeRmb(v) {
    if (eur === '' || auto === 'eur') {
      setAuto('eur');
      onChange(v, conv(v, true));
    } else onChange(v, eur);
  }
  function tapeEur(v) {
    if (rmb === '' || auto === 'rmb') {
      setAuto('rmb');
      onChange(conv(v, false), v);
    } else onChange(rmb, v);
  }
  return (
    <>
      <div className="deux">
        <Champ label={labelRmb}>
          <input inputMode="decimal" value={rmb} placeholder="0" onChange={(e) => tapeRmb(e.target.value)} onFocus={() => auto === 'rmb' && setAuto(null)} />
        </Champ>
        <Champ label={labelEur}>
          <input inputMode="decimal" value={eur} placeholder="0" onChange={(e) => tapeEur(e.target.value)} onFocus={() => auto === 'eur' && setAuto(null)} />
        </Champ>
      </div>
      {taux && (
        <div className="aide" style={{ marginTop: -4 }}>
          L’autre case se remplit avec notre taux (1 € = {fmt(taux)} ¥). Corrige-la si tu as payé un autre montant.
        </div>
      )}
    </>
  );
}

export default function Acomptes() {
  const d = useDonnees();
  const [commandes, setCommandes] = useState(null);
  const [erreur, setErreur] = useState('');
  const [vue, setVue] = useState('en_cours');
  const [ouverte, setOuverte] = useState(null);
  const [nouvelle, setNouvelle] = useState(false);
  const [choix, setChoix] = useState(null); // mode « supprimer plusieurs » : Set des commandes cochées

  async function charger() {
    const { data, error } = await supabase
      .from('commandes_fournisseur')
      .select('*, versements:versements_fournisseur(*), liste:listes_commande(id, numero, nom, cree_le, phares, categorie)')
      .order('cree_le', { ascending: false });
    if (error) return setErreur(error.message);
    setErreur('');
    setCommandes(
      (data || []).map((c) => ({ ...c, versements: [...(c.versements || [])].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.cree_le < b.cree_le ? -1 : 1)) }))
    );
  }
  useEffect(() => {
    charger();
  }, []);

  const avecBilan = useMemo(() => (commandes || []).map((c) => ({ ...c, b: bilan(c) })), [commandes]);
  const liste = avecBilan.filter((c) => (vue === 'en_cours' ? !c.b.solde : vue === 'payees' ? c.b.solde : true));
  const enCours = avecBilan.filter((c) => !c.b.solde);
  const resteRmb = enCours.reduce((t, c) => t + Math.max(0, c.b.resteRmb || 0), 0);
  const resteEur = enCours.reduce((t, c) => t + Math.max(0, c.b.resteEur || 0), 0);
  const c = ouverte && avecBilan.find((x) => x.id === ouverte);

  async function supprimerChoix() {
    const ids = [...(choix || [])];
    if (!ids.length) return;
    const nbV = avecBilan.filter((x) => choix.has(x.id)).reduce((t, x) => t + x.versements.length, 0);
    if (!window.confirm(`Supprimer définitivement ${ids.length} commande${ids.length > 1 ? 's' : ''} et ${nbV} versement${nbV > 1 ? 's' : ''} ?`)) return;
    const { error } = await supabase.from('commandes_fournisseur').delete().in('id', ids);
    if (error) return window.alert(`Suppression impossible : ${error.message}`);
    setChoix(null);
    charger();
  }

  return (
    <>
      <div className="outils">
        <Segments
          valeur={vue}
          onChange={setVue}
          options={[
            ['en_cours', `En cours (${enCours.length})`],
            ['payees', `Payées (${avecBilan.length - enCours.length})`],
            ['toutes', 'Toutes']
          ]}
        />
      </div>
      <main>
        {erreur && <div className="bandeau erreur">Chargement impossible : {erreur}</div>}
        {enCours.length > 0 && (
          <div className="bloc" style={{ marginBottom: 10 }}>
            <div className="lab">Reste à payer · {enCours.length} commande{enCours.length > 1 ? 's' : ''} en cours</div>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 22, fontWeight: 800 }}>
              <span>{yuan(resteRmb)}</span>
              <span>{euro(resteEur)}</span>
            </div>
          </div>
        )}
        <div className="liste">
          {liste.map((x) => (
            <button
              type="button"
              className="carte"
              key={x.id}
              onClick={() => {
                if (!choix) return setOuverte(x.id);
                const n = new Set(choix);
                if (n.has(x.id)) n.delete(x.id);
                else n.add(x.id);
                setChoix(n);
              }}
              style={{ textAlign: 'left', width: '100%', outline: choix?.has(x.id) ? '2px solid #c92a2a' : undefined }}
            >
              {choix && (
                <span aria-hidden style={{ fontSize: 22, alignSelf: 'center', width: 28 }}>
                  {choix.has(x.id) ? '☑️' : '⬜'}
                </span>
              )}
              <div className="corps">
                <div className="titre">{x.fournisseur_nom}</div>
                {x.titre && <div className="details">{x.titre}</div>}
                <div style={{ fontSize: 13, marginTop: 4 }}>
                  Payé <strong>{yuan(x.b.payeRmb)}</strong> · <strong>{euro(x.b.payeEur)}</strong>
                  {x.total_rmb != null || x.total_eur != null ? (
                    <>
                      {' '}
                      sur {[x.total_rmb != null ? yuan(x.total_rmb) : null, x.total_eur != null ? euro(x.total_eur) : null].filter(Boolean).join(' · ')}
                    </>
                  ) : null}
                </div>
                <Barre part={x.b.part} solde={x.b.solde} />
                <div className="pastilles">
                  {x.b.solde ? (
                    <span className="pastille p-vert">Payé ✓</span>
                  ) : (
                    <span className="pastille p-orange">
                      Reste {[x.b.resteRmb != null ? yuan(x.b.resteRmb) : null, x.b.resteEur != null ? euro(x.b.resteEur) : null].filter(Boolean).join(' · ') || '— (total à saisir)'}
                    </span>
                  )}
                  {x.liste && <span className="pastille" style={{ fontWeight: 700 }}>{texteListe(x.liste)}</span>}
                  <span className="pastille">
                    {x.versements.length} versement{x.versements.length > 1 ? 's' : ''}
                    {x.versements.length ? ` · dernier le ${dateFr(x.versements[x.versements.length - 1].date)}` : ''}
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
        {commandes && !liste.length && (
          <Vide
            titre={vue === 'payees' ? 'Aucune commande payée' : 'Aucune commande en cours'}
            texte="Crée une commande fournisseur, puis ajoute chaque acompte versé (date, ¥ et €) jusqu’au solde."
          />
        )}
        {!commandes && !erreur && <div className="aide">Chargement…</div>}
      </main>
      <div className="barre">
        <div className="barre-in">
          {choix ? (
            <div className="deux">
              <button type="button" className="btn" onClick={() => setChoix(null)}>
                Annuler
              </button>
              <button type="button" className="btn btn-rouge" onClick={supprimerChoix} disabled={!choix.size}>
                Supprimer ({choix.size})
              </button>
            </div>
          ) : (
            <div className={avecBilan.length > 0 ? 'deux' : undefined}>
              {avecBilan.length > 0 && (
                <button type="button" className="btn" onClick={() => setChoix(new Set())}>
                  Supprimer…
                </button>
              )}
              <button type="button" className="btn btn-rouge" onClick={() => setNouvelle(true)}>
                + Nouvelle commande
              </button>
            </div>
          )}
        </div>
      </div>
      {nouvelle && (
        <FicheCommande
          fournisseurs={d.fournisseurs || []}
          onFermer={() => setNouvelle(false)}
          onEnregistre={async (id) => {
            setNouvelle(false);
            await charger();
            setOuverte(id);
          }}
        />
      )}
      {c && <DetailCommande c={c} fournisseurs={d.fournisseurs || []} onFermer={() => setOuverte(null)} onChange={charger} />}
    </>
  );
}

function Barre({ part, solde }) {
  return (
    <div style={{ height: 6, borderRadius: 3, background: 'var(--gris-clair, #e6e6e6)', margin: '6px 0 2px', overflow: 'hidden' }}>
      <div style={{ width: `${Math.round(part * 100)}%`, height: '100%', background: solde ? '#2f9e44' : '#c92a2a' }} />
    </div>
  );
}

// Création / modification d'une commande fournisseur (fournisseur, titre, montant total)
export function FicheCommande({ c, initial, fournisseurs, onFermer, onEnregistre }) {
  const base = c || initial;
  const [nom, setNom] = useState(base?.fournisseur_nom || '');
  const [titre, setTitre] = useState(base?.titre || '');
  const [rmb, setRmb] = useState(base?.total_rmb != null ? String(base.total_rmb) : '');
  const [eur, setEur] = useState(base?.total_eur != null ? String(base.total_eur) : '');
  const [note, setNote] = useState(base?.note || '');
  const [listeId, setListeId] = useState(base?.liste_id || '');
  const [listes, setListes] = useState([]);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');
  useEffect(() => {
    supabase
      .from('listes_commande')
      .select('id, numero, nom, cree_le, phares, categorie')
      .is('supprimee_le', null)
      .order('numero', { ascending: false })
      .limit(200)
      .then(({ data }) => data && setListes(data));
  }, []);
  const noms = useMemo(() => [...new Set(fournisseurs.map((f) => f.nom).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')), [fournisseurs]);

  async function enregistrer() {
    if (!nom.trim()) return setErreur('Choisis ou tape le nom du fournisseur.');
    setOccupe(true);
    const f = fournisseurs.find((x) => x.nom === nom.trim());
    const ligne = { fournisseur_nom: nom.trim(), fournisseur_id: f?.id || null, titre: titre.trim() || null, total_rmb: n2(rmb), total_eur: n2(eur), note: note.trim() || null, liste_id: listeId || null };
    const res = c ? await supabase.from('commandes_fournisseur').update(ligne).eq('id', c.id).select().single() : await supabase.from('commandes_fournisseur').insert(ligne).select().single();
    setOccupe(false);
    if (res.error) return setErreur(`Enregistrement impossible : ${res.error.message}`);
    onEnregistre(res.data.id);
  }

  return (
    <Feuille
      titre={c ? 'Modifier la commande' : 'Nouvelle commande fournisseur'}
      onFermer={onFermer}
      pied={
        <button type="button" className="btn btn-rouge btn-plein" onClick={enregistrer} disabled={occupe}>
          {occupe ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      }
    >
      <Champ label="Fournisseur">
        <input list="acomptes-fournisseurs" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Tape ou choisis dans la liste" />
        <datalist id="acomptes-fournisseurs">
          {noms.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      </Champ>
      <Champ label="Commande (facultatif)">
        <input value={titre} onChange={(e) => setTitre(e.target.value)} placeholder="Ex. phares BYD décembre, conteneur n°2…" />
      </Champ>
      <Champ label="Liste envoyée (référence)">
        <select value={listeId} onChange={(e) => setListeId(e.target.value)}>
          <option value="">— Aucune —</option>
          {listes.map((l) => (
            <option key={l.id} value={l.id}>
              {texteListe(l)} · {new Date(l.cree_le).toLocaleDateString('fr-FR')}
              {l.nom ? ` · ${l.nom}` : ''}
            </option>
          ))}
        </select>
      </Champ>
      <div className="lab">Montant total de la commande</div>
      <DeuxMontants
        rmb={rmb}
        eur={eur}
        labelRmb="Total en ¥"
        labelEur="Total en €"
        onChange={(r, e) => {
          setRmb(r);
          setEur(e);
        }}
      />
      <Champ label="Note (facultatif)">
        <input value={note} onChange={(e) => setNote(e.target.value)} />
      </Champ>
      {erreur && <div className="bandeau erreur">{erreur}</div>}
    </Feuille>
  );
}

function DetailCommande({ c, fournisseurs, onFermer, onChange }) {
  const [date, setDate] = useState(aujourdhui());
  const [rmb, setRmb] = useState('');
  const [eur, setEur] = useState('');
  const [note, setNote] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');
  const [modifier, setModifier] = useState(false);
  const [edite, setEdite] = useState(null); // versement en cours de modification
  const b = c.b;

  // Bouton « Solder » : propose le reste à payer
  function solder() {
    if (b.resteRmb != null) setRmb(String(Math.max(0, Math.round(b.resteRmb * 100) / 100)));
    if (b.resteEur != null) setEur(String(Math.max(0, Math.round(b.resteEur * 100) / 100)));
    setNote((n) => n || 'Solde');
  }

  async function ajouter() {
    if (n2(rmb) == null && n2(eur) == null) return setErreur('Tape le montant en ¥ ou en €.');
    setOccupe(true);
    const { error } = await supabase.from('versements_fournisseur').insert({ commande_id: c.id, date, montant_rmb: n2(rmb), montant_eur: n2(eur), note: note.trim() || null });
    setOccupe(false);
    if (error) return setErreur(`Enregistrement impossible : ${error.message}`);
    setErreur('');
    setRmb('');
    setEur('');
    setNote('');
    setDate(aujourdhui());
    onChange();
  }
  async function retirer(v) {
    if (!window.confirm(`Supprimer le versement du ${dateFr(v.date)} ?`)) return;
    const { error } = await supabase.from('versements_fournisseur').delete().eq('id', v.id);
    if (error) return window.alert(`Suppression impossible : ${error.message}`);
    onChange();
  }
  async function supprimer() {
    if (!window.confirm(`Supprimer la commande de ${c.fournisseur_nom} et ses ${c.versements.length} versement(s) ?`)) return;
    const { error } = await supabase.from('commandes_fournisseur').delete().eq('id', c.id);
    if (error) return window.alert(`Suppression impossible : ${error.message}`);
    onFermer();
    onChange();
  }

  if (modifier)
    return (
      <FicheCommande
        c={c}
        fournisseurs={fournisseurs}
        onFermer={() => setModifier(false)}
        onEnregistre={async () => {
          setModifier(false);
          await onChange();
        }}
      />
    );

  return (
    <Feuille titre={c.fournisseur_nom} onFermer={onFermer}>
      {c.titre && <div className="details">{c.titre}</div>}
      {c.liste && (
        <div className="bandeau" style={{ margin: '8px 0', fontWeight: 700 }}>
          Liste envoyée : {texteListe(c.liste)}
        </div>
      )}
      {c.note && <div className="aide">{c.note}</div>}

      <div className="bloc" style={{ margin: '10px 0' }}>
        <div className="lab">{b.solde ? 'Payé en totalité ✓' : 'Où on en est'}</div>
        <table style={{ width: '100%', fontSize: 15, borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'right', color: 'var(--texte-2)', fontSize: 12 }}>
              <th style={{ textAlign: 'left' }} />
              <th>¥</th>
              <th>€</th>
            </tr>
          </thead>
          <tbody>
            <tr style={{ textAlign: 'right' }}>
              <td style={{ textAlign: 'left' }}>Total commande</td>
              <td>{c.total_rmb != null ? yuan(c.total_rmb) : '—'}</td>
              <td>{c.total_eur != null ? euro(c.total_eur) : '—'}</td>
            </tr>
            <tr style={{ textAlign: 'right' }}>
              <td style={{ textAlign: 'left' }}>Déjà payé</td>
              <td>{yuan(b.payeRmb)}</td>
              <td>{euro(b.payeEur)}</td>
            </tr>
            <tr style={{ textAlign: 'right', fontWeight: 800, color: b.solde ? '#2f9e44' : '#c92a2a' }}>
              <td style={{ textAlign: 'left' }}>Reste à payer</td>
              <td>{b.resteRmb != null ? yuan(Math.max(0, b.resteRmb)) : '—'}</td>
              <td>{b.resteEur != null ? euro(Math.max(0, b.resteEur)) : '—'}</td>
            </tr>
          </tbody>
        </table>
        <Barre part={b.part} solde={b.solde} />
      </div>

      <div className="lab">Versements ({c.versements.length})</div>
      {!c.versements.length && <div className="aide">Aucun acompte pour l’instant.</div>}
      <div className="liste" style={{ gap: 6 }}>
        {c.versements.map((v, i) =>
          edite?.id === v.id ? (
            <ModifierVersement key={v.id} v={v} onFini={() => setEdite(null)} onChange={onChange} />
          ) : (
            <div key={v.id} className="carte" style={{ alignItems: 'center' }}>
              <div className="corps">
                <div className="titre" style={{ fontSize: 15 }}>
                  {i + 1}. {dateFr(v.date)}
                  {v.note ? ` · ${v.note}` : ''}
                </div>
                {c.liste && <div style={{ fontSize: 12, color: 'var(--texte-2)' }}>{texteListe(c.liste)}</div>}
                <div style={{ fontSize: 15, fontWeight: 700 }}>
                  {[v.montant_rmb != null ? yuan(v.montant_rmb) : null, v.montant_eur != null ? euro(v.montant_eur) : null].filter(Boolean).join(' · ')}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn" style={{ padding: '0 12px', height: 36, fontSize: 13 }} onClick={() => setEdite(v)}>
                  Modifier
                </button>
                <button type="button" className="btn btn-danger" style={{ padding: '0 12px', height: 36, fontSize: 13 }} onClick={() => retirer(v)}>
                  Supprimer
                </button>
              </div>
            </div>
          )
        )}
      </div>

      <div className="bloc" style={{ marginTop: 12 }}>
        <div className="lab">Ajouter un acompte</div>
        <Champ label="Date">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value || aujourdhui())} />
        </Champ>
        <DeuxMontants
          rmb={rmb}
          eur={eur}
          onChange={(r, e) => {
            setRmb(r);
            setEur(e);
          }}
        />
        <Champ label="Note (facultatif)">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. virement, espèces, Moussa…" />
        </Champ>
        {erreur && <div className="bandeau erreur">{erreur}</div>}
        <div className="deux">
          {!b.solde && (b.resteRmb != null || b.resteEur != null) && (
            <button type="button" className="btn" onClick={solder}>
              Mettre le reste (solde)
            </button>
          )}
          <button type="button" className="btn btn-rouge btn-plein" onClick={ajouter} disabled={occupe}>
            {occupe ? 'Enregistrement…' : 'Ajouter le versement'}
          </button>
        </div>
      </div>

      <div className="deux" style={{ marginTop: 14 }}>
        <button type="button" className="btn" onClick={() => setModifier(true)}>
          Modifier la commande
        </button>
        <button type="button" className="btn btn-danger" onClick={supprimer}>
          Supprimer la commande
        </button>
      </div>
    </Feuille>
  );
}

// Correction d'un versement (date, montants, note) ; vider une case la supprime
function ModifierVersement({ v, onFini, onChange }) {
  const [date, setDate] = useState(v.date);
  const [rmb, setRmb] = useState(v.montant_rmb != null ? String(v.montant_rmb) : '');
  const [eur, setEur] = useState(v.montant_eur != null ? String(v.montant_eur) : '');
  const [note, setNote] = useState(v.note || '');
  const [occupe, setOccupe] = useState(false);
  async function enregistrer() {
    if (n2(rmb) == null && n2(eur) == null) return window.alert('Il faut au moins un montant (¥ ou €). Pour enlever ce versement, utilise « Supprimer ».');
    setOccupe(true);
    const { error } = await supabase.from('versements_fournisseur').update({ date, montant_rmb: n2(rmb), montant_eur: n2(eur), note: note.trim() || null }).eq('id', v.id);
    setOccupe(false);
    if (error) return window.alert(`Enregistrement impossible : ${error.message}`);
    onFini();
    onChange();
  }
  return (
    <div className="bloc">
      <Champ label="Date">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value || v.date)} />
      </Champ>
      <div className="deux">
        <Champ label="Montant en ¥">
          <input inputMode="decimal" value={rmb} onChange={(e) => setRmb(e.target.value)} placeholder="vide = pas de montant en ¥" />
        </Champ>
        <Champ label="Montant en €">
          <input inputMode="decimal" value={eur} onChange={(e) => setEur(e.target.value)} placeholder="vide = pas de montant en €" />
        </Champ>
      </div>
      <Champ label="Note">
        <input value={note} onChange={(e) => setNote(e.target.value)} />
      </Champ>
      <div className="deux">
        <button type="button" className="btn" onClick={onFini}>
          Annuler
        </button>
        <button type="button" className="btn btn-rouge" onClick={enregistrer} disabled={occupe}>
          Enregistrer
        </button>
      </div>
    </div>
  );
}
