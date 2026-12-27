// Onglet Transport : fiches des transporteurs (tarifs, coefficient, arrondi, frais) et calculateur d'expédition
// (caisses, marchandises complémentaires, poids facturable, réserve de poids, coût total, coût moyen par phare,
// comparaison des transporteurs). Les calculs sont dans lib/transportCalc.js.
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { Champ, Feuille, Segments, Vide } from '../composants/ui.jsx';
import { refListe, uid } from '../lib/outils.js';
import {
  ARRONDIS,
  CALCULS_POIDS,
  CATEGORIES_MARCHANDISES,
  FACTURATIONS,
  MODES_TRANSPORT,
  PAR_FRAIS,
  TRANCHES_SUR,
  calculerExpedition,
  comparerMarchandises,
  configDe,
  nombre,
  texteTranche
} from '../lib/transportCalc.js';

const fmt = (v, dec = 2) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v || 0);
const fmtAuto = (v, max = 2) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: max }).format(v || 0);
const yuan = (v) => (v == null ? '—' : `${fmt(v)} ¥`);
const euro = (v) => (v == null ? '—' : `${fmt(v)} €`);
const enDevise = (v, devise) => (devise === 'EUR' ? euro(v) : yuan(v));
const kg = (v) => `${fmtAuto(v, 3)} kg`;
const m3 = (v) => `${fmt(v, 3)} m³`;
const txt = (v) => (v == null ? '' : String(v));
const aujourdhui = () => new Date().toISOString().slice(0, 10);
const dateFr = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR') : '');
const nul = (v) => {
  const x = nombre(v);
  return x == null ? null : Math.round(x * 10000) / 10000;
};

export const STATUTS_EXPEDITION = {
  simulation: 'Simulation',
  preparation: 'En préparation',
  enleve: 'Enlevé',
  en_route: 'En route',
  arrive: 'Arrivé'
};

// ───────────────────────── Transporteurs ─────────────────────────

export function etatTarifs(tr) {
  const grille = tr.grille || [];
  if (tr.facturation === 'forfait') return nombre(tr.forfait) == null ? 'manquant' : tr.validite && tr.validite < aujourdhui() ? 'expire' : 'ok';
  if (!grille.length) return 'vide';
  if (tr.validite && tr.validite < aujourdhui()) return 'expire';
  return grille.some((t) => nombre(t.prix) == null) ? 'incomplet' : 'ok';
}
const PASTILLE_TARIFS = {
  ok: ['p-vert', 'Tarifs à jour'],
  incomplet: ['p-orange', 'Tarifs incomplets'],
  vide: ['p-orange', 'Pas de grille de tarifs'],
  manquant: ['p-orange', 'Forfait à renseigner'],
  expire: ['p-rouge', 'Tarifs expirés']
};

export function ListeTransporteurs({ transporteurs, onChange }) {
  const [ouvert, setOuvert] = useState(null); // id, ou 'nouveau'
  const tr = ouvert && ouvert !== 'nouveau' ? transporteurs.find((x) => x.id === ouvert) : null;
  return (
    <>
      <div className="aide" style={{ marginTop: 0 }}>
        Chaque transporteur a sa fiche : tarifs par tranche, coefficient volumétrique, arrondi, frais. Le calculateur les reprend tout seul.
      </div>
      <div className="liste">
        {transporteurs.map((x) => {
          const [cls, lab] = PASTILLE_TARIFS[etatTarifs(x)];
          return (
            <button type="button" className="carte" key={x.id} onClick={() => setOuvert(x.id)} style={{ textAlign: 'left', width: '100%' }}>
              <div className="corps">
                <div className="titre">{x.nom}</div>
                <div className="details">
                  {[MODES_TRANSPORT[x.mode], x.delai ? `délai ${x.delai}` : null, x.destinations].filter(Boolean).join(' · ') || 'Fiche à compléter'}
                </div>
                <div style={{ fontSize: 13, marginTop: 4 }}>
                  {FACTURATIONS[x.facturation || 'max']}
                  {x.facturation !== 'reel' && x.facturation !== 'cbm' && x.facturation !== 'forfait' ? ` · coef. ${fmtAuto(nombre(x.coef_vol) || 6000)}` : ''} · {x.devise === 'EUR' ? '€' : '¥'}
                </div>
                <div className="pastilles">
                  <span className={`pastille ${cls}`}>{lab}</span>
                  {(x.grille || []).length > 0 && <span className="pastille">{x.grille.length} tranche{x.grille.length > 1 ? 's' : ''}</span>}
                  {x.validite && <span className="pastille">Valables jusqu’au {dateFr(x.validite)}</span>}
                </div>
              </div>
            </button>
          );
        })}
      </div>
      {!transporteurs.length && <Vide titre="Aucun transporteur" texte="Ajoute ton premier transporteur avec sa grille de tarifs." />}
      <button type="button" className="btn btn-rouge btn-plein" style={{ marginTop: 10 }} onClick={() => setOuvert('nouveau')}>
        + Nouveau transporteur
      </button>
      {ouvert && (
        <FicheTransporteur
          tr={tr}
          onFermer={() => setOuvert(null)}
          onEnregistre={async () => {
            setOuvert(null);
            await onChange();
          }}
        />
      )}
    </>
  );
}

const trancheVide = () => ({ id: uid(), min: '', max: '', prix: '', a_confirmer: false });
const fraisVide = () => ({ id: uid(), libelle: '', montant: '', par: 'expedition' });

function FicheTransporteur({ tr, onFermer, onEnregistre }) {
  const [f, setF] = useState(() => ({
    nom: tr?.nom || '',
    coordonnees: tr?.coordonnees || '',
    telephone: tr?.telephone || '',
    rib: tr?.rib || '',
    destinations: tr?.destinations || '',
    mode: tr?.mode || '',
    delai: tr?.delai || '',
    devise: tr?.devise || 'CNY',
    facturation: tr?.facturation || 'max',
    coef_vol: txt(tr?.coef_vol ?? 6000),
    arrondi: tr?.arrondi || 'kg_sup',
    calcul_poids: tr?.calcul_poids || 'caisse',
    tranche_sur: tr?.tranche_sur || 'expedition',
    minimum: txt(tr?.minimum),
    frais_fixes: txt(tr?.frais_fixes),
    forfait: txt(tr?.forfait),
    validite: tr?.validite || '',
    note: tr?.note || ''
  }));
  const [grille, setGrille] = useState(() => (tr?.grille?.length ? tr.grille.map((t) => ({ ...trancheVide(), ...t, min: txt(t.min), max: txt(t.max), prix: txt(t.prix) })) : []));
  const [annexes, setAnnexes] = useState(() => (tr?.frais_annexes || []).map((x) => ({ ...fraisVide(), ...x, montant: txt(x.montant) })));
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');
  const maj = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const cbm = f.facturation === 'cbm';
  const unite = cbm ? 'm³' : 'kg';
  const monnaie = f.devise === 'EUR' ? '€' : '¥';

  async function enregistrer() {
    if (!f.nom.trim()) return setErreur('Tape le nom du transporteur.');
    const lignes = grille.filter((t) => t.min !== '' || t.max !== '' || t.prix !== '').map((t) => ({ min: nul(t.min) ?? 0, max: nul(t.max), prix: nul(t.prix), a_confirmer: !!t.a_confirmer }));
    lignes.sort((a, b) => a.min - b.min);
    for (let i = 0; i < lignes.length; i++) {
      const t = lignes[i];
      if (t.max != null && t.max <= t.min) return setErreur(`Tranche ${i + 1} : le « jusqu’à » doit être plus grand que le « à partir de ».`);
      const s = lignes[i + 1];
      if (s && t.max != null && s.min < t.max) return setErreur(`Les tranches ${i + 1} et ${i + 2} se chevauchent.`);
    }
    const ligne = {
      nom: f.nom.trim(),
      coordonnees: f.coordonnees.trim() || null,
      telephone: f.telephone.trim() || null,
      rib: f.rib.trim() || null,
      destinations: f.destinations.trim() || null,
      mode: f.mode || null,
      delai: f.delai.trim() || null,
      devise: f.devise,
      facturation: f.facturation,
      coef_vol: nul(f.coef_vol) || 6000,
      arrondi: f.arrondi,
      calcul_poids: f.calcul_poids,
      tranche_sur: f.tranche_sur,
      grille: lignes,
      minimum: nul(f.minimum),
      frais_fixes: nul(f.frais_fixes),
      frais_annexes: annexes.filter((x) => x.libelle.trim() || x.montant !== '').map((x) => ({ libelle: x.libelle.trim() || 'Frais', montant: nul(x.montant), par: x.par || 'expedition' })),
      forfait: nul(f.forfait),
      validite: f.validite || null,
      note: f.note.trim() || null,
      modifie_le: new Date().toISOString()
    };
    setOccupe(true);
    const res = tr ? await supabase.from('transporteurs').update(ligne).eq('id', tr.id) : await supabase.from('transporteurs').insert(ligne);
    setOccupe(false);
    if (res.error) return setErreur(`Enregistrement impossible : ${res.error.message}`);
    onEnregistre();
  }
  async function supprimer() {
    if (!window.confirm(`Supprimer le transporteur « ${tr.nom} » ? Les expéditions déjà enregistrées gardent leurs tarifs.`)) return;
    const { error } = await supabase.from('transporteurs').delete().eq('id', tr.id);
    if (error) return window.alert(`Suppression impossible : ${error.message}`);
    onEnregistre();
  }
  const majTranche = (id, champs) => setGrille((l) => l.map((t) => (t.id === id ? { ...t, ...champs } : t)));
  const majFrais = (id, champs) => setAnnexes((l) => l.map((t) => (t.id === id ? { ...t, ...champs } : t)));

  return (
    <Feuille
      titre={tr ? `Transporteur · ${tr.nom}` : 'Nouveau transporteur'}
      onFermer={onFermer}
      pied={
        <button type="button" className="btn btn-rouge btn-plein" onClick={enregistrer} disabled={occupe}>
          {occupe ? 'Enregistrement…' : 'Enregistrer le transporteur'}
        </button>
      }
    >
      <Champ label="Nom du transporteur">
        <input value={f.nom} onChange={maj('nom')} placeholder="Ex. Langji" />
      </Champ>
      <Champ label="Coordonnées (adresse, contact, WeChat…)">
        <textarea rows={2} value={f.coordonnees} onChange={maj('coordonnees')} />
      </Champ>
      <div className="deux">
        <Champ label="Téléphone">
          <input inputMode="tel" value={f.telephone} onChange={maj('telephone')} />
        </Champ>
        <Champ label="Délai de livraison estimé">
          <input value={f.delai} onChange={maj('delai')} placeholder="Ex. 25 à 35 jours" />
        </Champ>
      </div>
      <Champ label="RIB / IBAN (facultatif)">
        <textarea rows={2} value={f.rib} onChange={maj('rib')} />
      </Champ>
      <Champ label="Pays et destinations desservis">
        <input value={f.destinations} onChange={maj('destinations')} placeholder="Ex. Chine → France (Taverny)" />
      </Champ>
      <div className="deux">
        <Champ label="Mode de transport">
          <select value={f.mode} onChange={maj('mode')}>
            <option value="">—</option>
            {Object.entries(MODES_TRANSPORT).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Champ>
        <Champ label="Monnaie de facturation">
          <select value={f.devise} onChange={maj('devise')}>
            <option value="CNY">Yuan (¥ RMB)</option>
            <option value="EUR">Euro (€)</option>
          </select>
        </Champ>
      </div>

      <div className="lab">Comment il facture</div>
      <Champ label="Mode de facturation">
        <select value={f.facturation} onChange={maj('facturation')}>
          {Object.entries(FACTURATIONS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </Champ>
      {(f.facturation === 'max' || f.facturation === 'volumetrique') && (
        <Champ label="Coefficient volumétrique" aide="Poids volumétrique = L × l × h (cm) ÷ coefficient. Souvent 6000 ou 5000.">
          <input inputMode="decimal" value={f.coef_vol} onChange={maj('coef_vol')} placeholder="6000" />
        </Champ>
      )}
      {f.facturation !== 'forfait' && (
        <>
          <div className="deux">
            <Champ label={cbm ? 'Arrondi du volume' : 'Arrondi du poids facturable'}>
              <select value={f.arrondi} onChange={maj('arrondi')}>
                {cbm ? (
                  <>
                    <option value="kg_sup">Au 0,01 m³ supérieur</option>
                    <option value="aucun">Pas d’arrondi</option>
                  </>
                ) : (
                  Object.entries(ARRONDIS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))
                )}
              </select>
            </Champ>
            <Champ label={cbm ? 'Volume calculé' : 'Poids facturable calculé'}>
              <select value={f.calcul_poids} onChange={maj('calcul_poids')}>
                {Object.entries(CALCULS_POIDS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Champ>
          </div>
          <Champ label="La tranche de tarif se choisit selon…">
            <select value={f.tranche_sur} onChange={maj('tranche_sur')}>
              {Object.entries(TRANCHES_SUR).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Champ>

          <div className="lab">
            Grille de tarifs (prix par {unite}, en {monnaie})
          </div>
          <div className="aide" style={{ marginTop: 0 }}>
            Laisse le prix vide si tu ne le connais pas : l’appli ne l’invente jamais et te prévient.
          </div>
          {grille.map((t, i) => (
            <div className="bloc" key={t.id} style={{ padding: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
                <Champ label={`À partir de (${unite})`}>
                  <input inputMode="decimal" value={t.min} onChange={(e) => majTranche(t.id, { min: e.target.value })} placeholder={i === 0 ? '0' : ''} />
                </Champ>
                <Champ label={`Jusqu’à (${unite}, exclu)`}>
                  <input inputMode="decimal" value={t.max} onChange={(e) => majTranche(t.id, { max: e.target.value })} placeholder="et plus" />
                </Champ>
                <Champ label={`Prix ${monnaie}/${unite}`}>
                  <input inputMode="decimal" value={t.prix} onChange={(e) => majTranche(t.id, { prix: e.target.value })} placeholder="à renseigner" />
                </Champ>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 14 }}>
                  <input type="checkbox" checked={!!t.a_confirmer} onChange={(e) => majTranche(t.id, { a_confirmer: e.target.checked })} /> Sous réserve de confirmation
                </label>
                <button type="button" className="btn btn-danger" style={{ padding: '0 10px', height: 32, fontSize: 13 }} onClick={() => setGrille((l) => l.filter((x) => x.id !== t.id))}>
                  Retirer
                </button>
              </div>
            </div>
          ))}
          <div className="deux">
            <button type="button" className="btn" onClick={() => setGrille((l) => [...l, { ...trancheVide(), min: l.length ? txt(l[l.length - 1].max) : '0' }])}>
              + Ajouter une tranche
            </button>
            {!grille.length && !cbm && (
              <button
                type="button"
                className="btn"
                onClick={() =>
                  setGrille(
                    [
                      [0, 500],
                      [500, 1000],
                      [1000, 1500],
                      [1500, 2000],
                      [2000, '']
                    ].map(([a, b]) => ({ ...trancheVide(), min: String(a), max: String(b) }))
                  )
                }
              >
                Tranches 500 / 1000 / 1500 / 2000 kg
              </button>
            )}
          </div>
          <Champ label={`Minimum de facturation (${monnaie}, facultatif)`}>
            <input inputMode="decimal" value={f.minimum} onChange={maj('minimum')} />
          </Champ>
        </>
      )}
      {f.facturation === 'forfait' && (
        <Champ label={`Prix du forfait (${monnaie})`}>
          <input inputMode="decimal" value={f.forfait} onChange={maj('forfait')} placeholder="à renseigner" />
        </Champ>
      )}

      <div className="lab">Frais</div>
      <Champ label={`Frais fixes par expédition (${monnaie}, facultatif)`}>
        <input inputMode="decimal" value={f.frais_fixes} onChange={maj('frais_fixes')} />
      </Champ>
      {annexes.map((x) => (
        <div className="bloc" key={x.id} style={{ padding: 10 }}>
          <Champ label="Frais annexe">
            <input value={x.libelle} onChange={(e) => majFrais(x.id, { libelle: e.target.value })} placeholder="Ex. dédouanement, livraison, assurance…" />
          </Champ>
          <div className="deux">
            <Champ label={`Montant (${monnaie})`}>
              <input inputMode="decimal" value={x.montant} onChange={(e) => majFrais(x.id, { montant: e.target.value })} />
            </Champ>
            <Champ label="Compté">
              <select value={x.par} onChange={(e) => majFrais(x.id, { par: e.target.value })}>
                {Object.entries(PAR_FRAIS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Champ>
          </div>
          <button type="button" className="btn btn-danger" style={{ padding: '0 10px', height: 32, fontSize: 13 }} onClick={() => setAnnexes((l) => l.filter((y) => y.id !== x.id))}>
            Retirer ce frais
          </button>
        </div>
      ))}
      <button type="button" className="btn" onClick={() => setAnnexes((l) => [...l, fraisVide()])}>
        + Ajouter un frais annexe
      </button>
      <div className="aide" style={{ marginTop: 0 }}>
        Mets ici seulement les frais du transporteur. Les droits de douane et taxes d’importation ne sont pas des frais de transport.
      </div>

      <Champ label="Tarifs valables jusqu’au (facultatif)">
        <input type="date" value={f.validite} onChange={maj('validite')} />
      </Champ>
      <Champ label="Note (facultatif)">
        <input value={f.note} onChange={maj('note')} />
      </Champ>
      {erreur && <div className="bandeau erreur">{erreur}</div>}
      {tr && (
        <button type="button" className="btn btn-danger" onClick={supprimer}>
          Supprimer ce transporteur
        </button>
      )}
    </Feuille>
  );
}

// ───────────────────────── Calculateur / expédition ─────────────────────────

const marchVide = () => ({ id: uid(), cat: 'feux_arriere', des: '', ref: '', qte: '1', poids: '', poids_type: 'unite', prix: '' });
const caisseVide = (n) => ({ id: uid(), numero: String(n), nb: '1', l: '', la: '', h: '', poids: '', poids_inclus: true, phares: '', marchandises: [] });
const versTexte = (c) => ({
  ...c,
  numero: txt(c.numero),
  nb: txt(c.nb ?? 1),
  l: txt(c.l),
  la: txt(c.la),
  h: txt(c.h),
  poids: txt(c.poids),
  phares: txt(c.phares),
  poids_inclus: c.poids_inclus !== false,
  marchandises: c.marchandises?.length
    ? c.marchandises.map((m) => ({ ...marchVide(), ...m, qte: txt(m.qte), poids: txt(m.poids), prix: txt(m.prix) }))
    : [
        // ancien transport : pare-chocs et autres articles deviennent des marchandises en plus
        ...(nombre(c.pare_chocs) ? [{ ...marchVide(), cat: 'autre', des: 'Pare-chocs', qte: txt(c.pare_chocs) }] : []),
        ...(nombre(c.autres) ? [{ ...marchVide(), cat: 'autre', des: c.desc || 'Autres articles', qte: txt(c.autres) }] : [])
      ]
});

// t : expédition à modifier (ou null). copie : expédition à dupliquer. transporteurs : fiches.
export function Calculateur({ t, copie, transporteurs, tauxDefaut, onEnregistre, onAnnuler }) {
  const src = t || copie || null;
  const [numero, setNumero] = useState(t?.numero || (copie ? '' : ''));
  const [titre, setTitre] = useState(src?.titre ? (copie ? `${src.titre} (copie)` : src.titre) : '');
  const [listeId, setListeId] = useState(src?.liste_id || '');
  const [trId, setTrId] = useState(src?.transporteur_id || '');
  const [date, setDate] = useState(t?.date_enlevement || aujourdhui());
  const [depart, setDepart] = useState(src?.lieu_enlevement || '');
  const [destination, setDestination] = useState(src?.destination || '');
  const [mode, setMode] = useState(src?.mode || '');
  const [taux, setTaux] = useState(txt(t?.taux ?? tauxDefaut ?? ''));
  const [statut, setStatut] = useState(t?.statut || 'simulation');
  const [suivi, setSuivi] = useState(t?.numero_suivi || '');
  const [note, setNote] = useState(src?.note || '');
  const [cumul, setCumul] = useState(txt(src?.cumul));
  // Tarif de simulation : seulement si la grille n'a pas de prix pour la tranche (ancien transport : son prix au kg)
  const [simu, setSimu] = useState(txt(src?.tarif_simulation ?? (src && !src.config ? src.prix_kg_rmb : null)));
  const [fraisSupp, setFraisSupp] = useState(() => (src?.frais_supp || []).map((x) => ({ id: uid(), libelle: x.libelle || '', montant: txt(x.montant) })));
  const [aff, setAff] = useState(() => ({ mode: src?.affectation?.mode || 'aucune', valeur: txt(src?.affectation?.valeur) }));
  const [caisses, setCaisses] = useState(() => (src?.colis?.length ? src.colis.map((c, i) => versTexte({ ...caisseVide(i + 1), ...c, id: copie ? uid() : c.id || uid() })) : [caisseVide(1)]));
  const [ouverte, setOuverte] = useState(() => new Set(src?.colis?.length ? [] : [caisses[0]?.id]));
  // Tarifs gardés avec l'expédition : ceux enregistrés, sinon ceux du transporteur choisi
  const [config, setConfig] = useState(() => (t?.config ? t.config : null));
  const [listes, setListes] = useState([]);
  const [voirComparaison, setVoirComparaison] = useState(false);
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

  const tr = transporteurs.find((x) => x.id === trId) || null;
  const cfg = config || (tr ? configDe(tr) : null);
  const tarifsGardes = !!config && t?.transporteur_id === trId;
  function choisirTransporteur(id) {
    setTrId(id);
    setConfig(null); // on prend les tarifs actuels du nouveau transporteur
    const x = transporteurs.find((y) => y.id === id);
    if (x?.mode) setMode(x.mode);
  }
  const opts = {
    taux: nombre(taux),
    cumul: nombre(cumul),
    tarifSimulation: nombre(simu),
    date,
    fraisSupp: fraisSupp.map((x) => ({ libelle: x.libelle, montant: x.montant })),
    affectation: aff
  };
  const r = useMemo(() => (cfg ? calculerExpedition(caisses, cfg, opts) : null), [caisses, cfg, taux, cumul, date, fraisSupp, aff, simu]);
  const cmp = useMemo(() => (cfg ? comparerMarchandises(caisses, cfg, opts) : null), [caisses, cfg, taux, cumul, date, fraisSupp, simu]);
  const unite = r?.unite || 'kg';

  const majCaisse = (id, champs) => setCaisses((l) => l.map((c) => (c.id === id ? { ...c, ...champs } : c)));
  const majMarch = (cid, mid, champs) => setCaisses((l) => l.map((c) => (c.id === cid ? { ...c, marchandises: c.marchandises.map((m) => (m.id === mid ? { ...m, ...champs } : m)) } : c)));
  const basculer = (id) =>
    setOuverte((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  function ajouterCaisse() {
    const c = caisseVide(caisses.length + 1);
    setCaisses((l) => [...l, c]);
    setOuverte((s) => new Set([...s, c.id]));
  }
  function dupliquer(c) {
    const copieC = { ...c, id: uid(), numero: String(caisses.length + 1), marchandises: c.marchandises.map((m) => ({ ...m, id: uid() })) };
    setCaisses((l) => [...l, copieC]);
    setOuverte((s) => new Set([...s, copieC.id]));
  }

  async function enregistrer() {
    if (!tr && !t?.transporteur_nom) return setErreur('Choisis le transporteur.');
    if (!caisses.some((c) => (nombre(c.nb) ?? 1) > 0)) return setErreur('Ajoute au moins une caisse.');
    setOccupe(true);
    const colis = caisses.map((c) => ({
      id: c.id,
      type: 'caisse',
      numero: c.numero?.trim() || null,
      nb: nul(c.nb) ?? 1,
      l: nul(c.l),
      la: nul(c.la),
      h: nul(c.h),
      poids: nul(c.poids),
      poids_inclus: c.poids_inclus !== false,
      phares: nul(c.phares),
      marchandises: c.marchandises
        .filter((m) => nombre(m.qte) > 0)
        .map((m) => ({ id: m.id, cat: m.cat, des: m.des?.trim() || null, ref: m.ref?.trim() || null, qte: nul(m.qte), poids: nul(m.poids), poids_type: m.poids_type || 'unite', prix: nul(m.prix) }))
    }));
    const calcul = r && {
      facturable: r.facturable,
      unite: r.unite,
      preel: r.preel,
      pvol: r.pvol,
      vol: r.vol,
      reserve: r.reserve,
      nbCaisses: r.nbCaisses,
      phares: r.phares,
      nbMarch: r.nbMarch,
      tranche: r.tranche ? texteTranche(r.tranche, r.unite) : null,
      simulation: r.simulation,
      prix: r.prix,
      fret: r.fret,
      frais: r.frais,
      total: r.total,
      devise: r.devise,
      parPhare: r.parPhare,
      parPhareRmb: r.parPhareRmb,
      parPhareEur: r.parPhareEur,
      partMarch: r.partMarch,
      alertes: r.alertes,
      calcule_le: new Date().toISOString()
    };
    const ligne = {
      numero: numero.trim() || null,
      titre: titre.trim() || null,
      liste_id: listeId || null,
      transporteur_id: tr?.id || t?.transporteur_id || null,
      transporteur_nom: tr?.nom || t?.transporteur_nom || null,
      rib: tr?.rib || t?.rib || null,
      lieu_enlevement: depart.trim() || null,
      destination: destination.trim() || null,
      date_enlevement: date || null,
      statut,
      numero_suivi: suivi.trim() || null,
      mode: mode || null,
      taux: nul(taux),
      config: cfg,
      cumul: nul(cumul),
      tarif_simulation: nul(simu),
      frais_supp: fraisSupp.filter((x) => x.libelle.trim() || x.montant !== '').map((x) => ({ libelle: x.libelle.trim() || 'Frais', montant: nul(x.montant) })),
      affectation: aff.mode !== 'aucune' ? { mode: aff.mode, valeur: nul(aff.valeur) } : null,
      colis,
      calcul,
      cout_estime_rmb: r?.totalRmb != null ? Math.round(r.totalRmb * 100) / 100 : null,
      cout_estime_eur: r?.totalEur != null ? Math.round(r.totalEur * 100) / 100 : null,
      // l'ancien calcul (poids × prix au kg) n'est plus utilisé pour cette expédition
      prix_kg_rmb: null,
      prix_kg_eur: null,
      frais_rmb: null,
      frais_eur: null,
      note: note.trim() || null
    };
    const res = t ? await supabase.from('transports').update(ligne).eq('id', t.id).select().single() : await supabase.from('transports').insert(ligne).select().single();
    setOccupe(false);
    if (res.error) return setErreur(`Enregistrement impossible : ${res.error.message}`);
    onEnregistre(res.data.id);
  }

  const reserveBarre = (c) => {
    if (c.reserve == null || !c.facturable) return null;
    const part = Math.max(0, Math.min(1, c.preel / c.facturable));
    return (
      <div style={{ height: 8, borderRadius: 4, background: '#d3f9d8', overflow: 'hidden', margin: '4px 0' }} title="Poids réel / poids facturable">
        <div style={{ width: `${Math.round(part * 100)}%`, height: '100%', background: part > 0.97 ? '#c92a2a' : '#2f9e44' }} />
      </div>
    );
  };

  return (
    <div className="calc-large">
      <div className="calc-grille">
        <div>
          <div className="bloc">
            <div className="lab" style={{ marginTop: 0 }}>
              {t ? 'Modifier l’expédition' : copie ? 'Copie d’une expédition' : 'Nouvelle expédition'}
            </div>
            <div className="deux">
              <Champ label="Numéro d’expédition">
                <input value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Ex. EXP-2026-01" />
              </Champ>
              <Champ label="Date d’expédition">
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </Champ>
            </div>
            <Champ label="Titre (facultatif)">
              <input value={titre} onChange={(e) => setTitre(e.target.value)} placeholder="Ex. phares BMW janvier" />
            </Champ>
            <Champ label="Transporteur">
              <select value={trId} onChange={(e) => choisirTransporteur(e.target.value)}>
                <option value="">— Choisis —</option>
                {transporteurs.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nom}
                  </option>
                ))}
              </select>
            </Champ>
            {!transporteurs.length && <div className="bandeau">Crée d’abord un transporteur dans « Transporteurs » (avec sa grille de tarifs).</div>}
            {tarifsGardes && (
              <div className="aide" style={{ margin: 0 }}>
                Tarifs gardés du {t?.calcul?.calcule_le ? new Date(t.calcul.calcule_le).toLocaleDateString('fr-FR') : 'calcul enregistré'}.{' '}
                <button type="button" className="lien" onClick={() => setConfig(null)} style={{ background: 'none', border: 'none', color: 'var(--rouge)', textDecoration: 'underline', padding: 0 }}>
                  Reprendre les tarifs actuels du transporteur
                </button>
              </div>
            )}
            <div className="deux">
              <Champ label="Ville de départ">
                <input value={depart} onChange={(e) => setDepart(e.target.value)} placeholder="Ex. Guangzhou" />
              </Champ>
              <Champ label="Destination">
                <input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Ex. Taverny" />
              </Champ>
            </div>
            <div className="deux">
              <Champ label="Mode de transport">
                <select value={mode} onChange={(e) => setMode(e.target.value)}>
                  <option value="">—</option>
                  {Object.entries(MODES_TRANSPORT).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Champ>
              <Champ label="Taux : ¥ pour 1 €">
                <input inputMode="decimal" value={taux} onChange={(e) => setTaux(e.target.value)} placeholder="Ex. 7,11" />
              </Champ>
            </div>
            <Champ
              label={`Tarif de simulation (${cfg?.devise === 'EUR' ? '€' : '¥'}/${cfg?.facturation === 'cbm' ? 'm³' : 'kg'}, facultatif)`}
              aide="Sert seulement si la grille du transporteur n’a pas de prix pour cette tranche. Il n’est jamais considéré comme confirmé."
            >
              <input inputMode="decimal" value={simu} onChange={(e) => setSimu(e.target.value)} placeholder="Ex. 16" />
            </Champ>
            <div className="deux">
              <Champ label="Statut">
                <select value={statut} onChange={(e) => setStatut(e.target.value)}>
                  {Object.entries(STATUTS_EXPEDITION).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Champ>
              <Champ label="Numéro de suivi">
                <input value={suivi} onChange={(e) => setSuivi(e.target.value)} autoCapitalize="characters" />
              </Champ>
            </div>
            <Champ label="Liste envoyée (facultatif)">
              <select value={listeId} onChange={(e) => setListeId(e.target.value)}>
                <option value="">— Aucune —</option>
                {listes.map((l) => (
                  <option key={l.id} value={l.id}>
                    Réf. {refListe(l.numero)} · {new Date(l.cree_le).toLocaleDateString('fr-FR')}
                    {l.nom ? ` · ${l.nom}` : ''}
                  </option>
                ))}
              </select>
            </Champ>
            {cfg?.tranche_sur === 'cumul' && (
              <Champ label={`Volume déjà expédié dans l’accord (${unite})`} aide="Ajouté au poids de cette expédition pour choisir la tranche.">
                <input inputMode="decimal" value={cumul} onChange={(e) => setCumul(e.target.value)} />
              </Champ>
            )}
            <Champ label="Commentaires">
              <input value={note} onChange={(e) => setNote(e.target.value)} />
            </Champ>
          </div>

          <div className="lab">Caisses ({caisses.length})</div>
          {caisses.map((c, i) => {
            const rc = r?.caisses.find((x) => x.id === c.id);
            const ouv = ouverte.has(c.id);
            return (
              <div className="bloc" key={c.id} style={{ marginBottom: 8, padding: 10 }}>
                <button type="button" onClick={() => basculer(c.id)} style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%' }} aria-expanded={ouv}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontWeight: 800 }}>
                    <span>
                      {ouv ? '▾' : '▸'} Caisse {c.numero || i + 1}
                      {(nombre(c.nb) ?? 1) > 1 ? ` × ${nombre(c.nb)}` : ''}
                    </span>
                    <span style={{ fontWeight: 600, fontSize: 14 }}>{rc?.cout != null ? enDevise(rc.cout * rc.nb, r.devise) : ''}</span>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--texte-2)' }}>
                    {[c.l && c.la && c.h ? `${c.l}×${c.la}×${c.h} cm` : 'dimensions ?', c.poids ? `${c.poids} kg` : 'poids ?', nombre(c.phares) ? `${nombre(c.phares)} phares` : null, rc?.nbMarch ? `${fmtAuto(rc.nbMarch)} pièce(s) en plus` : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                  {rc && (
                    <div style={{ fontSize: 13 }}>
                      {cfg?.calcul_poids === 'global' ? 'Poids volumétrique' : 'Facturable'}{' '}
                      <strong>{cfg?.calcul_poids === 'global' ? kg(Math.round(rc.pvol * 1000) / 1000) : unite === 'm³' ? m3(rc.facturable) : kg(rc.facturable)}</strong>
                      {rc.reserve != null && (
                        <>
                          {' '}
                          · réserve <strong style={{ color: '#2b8a3e' }}>{kg(Math.round(rc.reserve * 1000) / 1000)}</strong>
                        </>
                      )}
                    </div>
                  )}
                  {rc && reserveBarre(rc)}
                </button>
                {ouv && (
                  <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
                    <div className="deux">
                      <Champ label="Numéro de caisse">
                        <input value={c.numero} onChange={(e) => majCaisse(c.id, { numero: e.target.value })} />
                      </Champ>
                      <Champ label="Nombre de caisses identiques">
                        <input inputMode="numeric" value={c.nb} onChange={(e) => majCaisse(c.id, { nb: e.target.value })} />
                      </Champ>
                    </div>
                    <div className="lab" style={{ margin: 0 }}>
                      Dimensions (cm)
                    </div>
                    <div className="trois">
                      <Champ label="Longueur">
                        <input inputMode="decimal" value={c.l} onChange={(e) => majCaisse(c.id, { l: e.target.value })} />
                      </Champ>
                      <Champ label="Largeur">
                        <input inputMode="decimal" value={c.la} onChange={(e) => majCaisse(c.id, { la: e.target.value })} />
                      </Champ>
                      <Champ label="Hauteur">
                        <input inputMode="decimal" value={c.h} onChange={(e) => majCaisse(c.id, { h: e.target.value })} />
                      </Champ>
                    </div>
                    <div className="deux">
                      <Champ label="Poids brut réel (kg, emballage compris)">
                        <input inputMode="decimal" value={c.poids} onChange={(e) => majCaisse(c.id, { poids: e.target.value })} />
                      </Champ>
                      <Champ label="Nombre de phares">
                        <input inputMode="numeric" value={c.phares} onChange={(e) => majCaisse(c.id, { phares: e.target.value })} />
                      </Champ>
                    </div>
                    <div className="lab" style={{ margin: '4px 0 0' }}>
                      Marchandises en plus dans cette caisse
                    </div>
                    {c.marchandises.map((m) => (
                      <div key={m.id} style={{ border: '1px solid var(--ligne)', borderRadius: 10, padding: 8, display: 'grid', gap: 6 }}>
                        <div className="deux">
                          <Champ label="Catégorie">
                            <select value={m.cat} onChange={(e) => majMarch(c.id, m.id, { cat: e.target.value })}>
                              {Object.entries(CATEGORIES_MARCHANDISES).map(([k, v]) => (
                                <option key={k} value={k}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          </Champ>
                          <Champ label="Quantité">
                            <input inputMode="numeric" value={m.qte} onChange={(e) => majMarch(c.id, m.id, { qte: e.target.value })} />
                          </Champ>
                        </div>
                        <div className="deux">
                          <Champ label="Désignation">
                            <input value={m.des} onChange={(e) => majMarch(c.id, m.id, { des: e.target.value })} placeholder="Ex. feux arrière Golf 7" />
                          </Champ>
                          <Champ label="Référence (facultatif)">
                            <input value={m.ref} onChange={(e) => majMarch(c.id, m.id, { ref: e.target.value })} />
                          </Champ>
                        </div>
                        <div className="trois">
                          <Champ label="Poids (kg, facultatif)">
                            <input inputMode="decimal" value={m.poids} onChange={(e) => majMarch(c.id, m.id, { poids: e.target.value })} />
                          </Champ>
                          <Champ label="Poids donné">
                            <select value={m.poids_type} onChange={(e) => majMarch(c.id, m.id, { poids_type: e.target.value })}>
                              <option value="unite">par pièce</option>
                              <option value="total">au total</option>
                            </select>
                          </Champ>
                          <Champ label="Prix d’achat (facultatif)">
                            <input inputMode="decimal" value={m.prix} onChange={(e) => majMarch(c.id, m.id, { prix: e.target.value })} />
                          </Champ>
                        </div>
                        <button
                          type="button"
                          className="btn btn-danger"
                          style={{ padding: '0 10px', height: 30, fontSize: 13 }}
                          onClick={() => majCaisse(c.id, { marchandises: c.marchandises.filter((x) => x.id !== m.id) })}
                        >
                          Retirer cette marchandise
                        </button>
                      </div>
                    ))}
                    <button type="button" className="btn" onClick={() => majCaisse(c.id, { marchandises: [...c.marchandises, marchVide()] })}>
                      + Ajouter une marchandise
                    </button>
                    {c.marchandises.length > 0 && (
                      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14 }}>
                        <input type="checkbox" checked={c.poids_inclus !== false} onChange={(e) => majCaisse(c.id, { poids_inclus: e.target.checked })} />
                        <span>Le poids brut de la caisse comprend déjà ces marchandises (décoche si tu les as pesées à part)</span>
                      </label>
                    )}
                    {rc && (
                      <div className="aide" style={{ margin: 0 }}>
                        Volume {m3(rc.vol)} · poids réel {kg(rc.preel)} · poids volumétrique {kg(Math.round(rc.pvol * 1000) / 1000)}
                        {cfg?.calcul_poids !== 'global' && (
                          <>
                            {' '}
                            · facturable <strong>{unite === 'm³' ? m3(rc.facturable) : kg(rc.facturable)}</strong>
                          </>
                        )}
                        {rc.reserve != null && (
                          <>
                            {' '}
                            · réserve <strong>{kg(Math.round(rc.reserve * 1000) / 1000)}</strong>
                          </>
                        )}
                        {rc.cout != null ? (
                          <>
                            {' '}
                            · coût <strong>{enDevise(rc.cout, r.devise)}</strong>
                            {rc.nb > 1 ? ' par caisse' : ''}
                          </>
                        ) : null}
                      </div>
                    )}
                    <div className="deux">
                      <button type="button" className="btn" onClick={() => dupliquer(c)}>
                        Dupliquer la caisse
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger"
                        disabled={caisses.length < 2}
                        onClick={() => window.confirm(`Supprimer la caisse ${c.numero || i + 1} ?`) && setCaisses((l) => l.filter((x) => x.id !== c.id))}
                      >
                        Supprimer la caisse
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          <button type="button" className="btn" style={{ width: '100%', marginBottom: 10 }} onClick={ajouterCaisse}>
            + Ajouter une caisse
          </button>

          <div className="lab">Frais en plus pour cette expédition (facultatif)</div>
          {fraisSupp.map((x) => (
            <div className="deux" key={x.id} style={{ alignItems: 'end' }}>
              <Champ label="Frais">
                <input value={x.libelle} onChange={(e) => setFraisSupp((l) => l.map((y) => (y.id === x.id ? { ...y, libelle: e.target.value } : y)))} />
              </Champ>
              <Champ label={`Montant (${cfg?.devise === 'EUR' ? '€' : '¥'})`}>
                <input inputMode="decimal" value={x.montant} onChange={(e) => setFraisSupp((l) => l.map((y) => (y.id === x.id ? { ...y, montant: e.target.value } : y)))} />
              </Champ>
            </div>
          ))}
          <button type="button" className="btn" style={{ width: '100%' }} onClick={() => setFraisSupp((l) => [...l, { id: uid(), libelle: '', montant: '' }])}>
            + Ajouter un frais
          </button>
        </div>

        <div className="calc-recap">
          <Recapitulatif r={r} cfg={cfg} cmp={cmp} aff={aff} setAff={setAff} />
          {r && (
            <button type="button" className="btn" style={{ width: '100%', margin: '8px 0' }} onClick={() => setVoirComparaison((v) => !v)}>
              {voirComparaison ? 'Cacher la comparaison' : '⚖️ Comparer les transporteurs'}
            </button>
          )}
          {voirComparaison && <Comparaison caisses={caisses} transporteurs={transporteurs} opts={opts} actuel={trId} />}
          {erreur && <div className="bandeau erreur">{erreur}</div>}
          <div className="deux" style={{ marginTop: 8 }}>
            <button type="button" className="btn" onClick={onAnnuler}>
              {t ? 'Annuler' : 'Fermer'}
            </button>
            <button type="button" className="btn btn-rouge" onClick={enregistrer} disabled={occupe}>
              {occupe ? 'Enregistrement…' : t ? 'Enregistrer' : 'Enregistrer l’expédition'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Recapitulatif({ r, cfg, cmp, aff, setAff }) {
  if (!cfg)
    return (
      <div className="bloc">
        <div className="lab" style={{ marginTop: 0 }}>
          Récapitulatif
        </div>
        <div className="aide" style={{ margin: 0 }}>
          Choisis un transporteur : ses tarifs, son coefficient et son arrondi sont repris tout seuls.
        </div>
      </div>
    );
  const u = r.unite;
  const q = (v) => (u === 'm³' ? m3(v) : kg(Math.round((v || 0) * 1000) / 1000));
  const ligne = (lab, val, fort) => (
    <div key={typeof lab === 'string' ? lab : undefined} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '3px 0', fontWeight: fort ? 800 : 500, fontSize: fort ? 16 : 14 }}>
      <span>{lab}</span>
      <span style={{ textAlign: 'right' }}>{val}</span>
    </div>
  );
  return (
    <div className="bloc">
      <div className="lab" style={{ marginTop: 0 }}>
        Récapitulatif · estimation {cfg.nom ? `· ${cfg.nom}` : ''}
      </div>
      <div style={{ background: '#f4fbf5', border: '2px solid #2b8a3e', borderRadius: 12, padding: 12, margin: '4px 0 10px' }}>
        {r.simulation && (
          <div className="pastille p-orange" style={{ display: 'inline-block', marginBottom: 6 }}>
            Estimation avec tarif de simulation · non confirmé
          </div>
        )}
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--texte-2)' }}>COÛT TOTAL DU TRANSPORT</div>
        <div style={{ fontSize: 24, fontWeight: 900 }}>{r.total == null ? 'À compléter' : `${yuan(r.totalRmb)} · ${euro(r.totalEur)}`}</div>
        {r.phares > 0 ? (
          <>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--texte-2)', marginTop: 8 }}>COÛT MOYEN PAR PHARE ({fmtAuto(r.phares)} phares)</div>
            <div style={{ fontSize: 28, fontWeight: 900, color: '#2b8a3e' }}>{r.parPhare == null ? '—' : `${yuan(r.parPhareRmb)} · ${euro(r.parPhareEur)}`}</div>
          </>
        ) : (
          <div className="aide" style={{ margin: '6px 0 0' }}>
            Pas de phare dans cette expédition : coût moyen par phare non calculé.
            {r.parMarchandise != null ? ` Coût par pièce : ${enDevise(r.parMarchandise, r.devise)}.` : ''}
            {r.total != null && r.nbCaisses ? ` Coût par caisse : ${enDevise(r.total / r.nbCaisses, r.devise)}.` : ''}
          </div>
        )}
      </div>
      {r.alertes.map((a) => (
        <div key={a} className="bandeau" style={{ margin: '0 0 6px', fontSize: 13 }}>
          ⚠️ {a}
        </div>
      ))}
      {ligne('Caisses', fmtAuto(r.nbCaisses))}
      {ligne('Phares', fmtAuto(r.phares))}
      {ligne('Autres marchandises', fmtAuto(r.nbMarch))}
      {Object.entries(r.marchParCat).map(([k, n]) => ligne(`  · ${k}`, fmtAuto(n)))}
      {ligne('Volume total', m3(r.vol))}
      {ligne('Poids réel total', kg(Math.round(r.preel * 1000) / 1000))}
      {ligne('Poids volumétrique total', kg(Math.round(r.pvol * 1000) / 1000))}
      {ligne(u === 'm³' ? 'Volume facturable' : 'Poids facturable', q(r.facturable), true)}
      {r.reserve != null
        ? ligne('Réserve de poids (sans surcoût)', <span style={{ color: '#2b8a3e', fontWeight: 800 }}>{kg(Math.round(r.reserve * 1000) / 1000)}</span>)
        : r.facturation !== 'reel' && ligne('Réserve de poids', 'le poids ne change pas le prix')}
      {r.facturation !== 'forfait' && ligne('Tranche de tarif', r.tranche ? texteTranche(r.tranche, u) : r.caisses.length > 1 && cfg.tranche_sur === 'caisse' ? 'selon chaque caisse' : '—')}
      {r.facturation !== 'forfait' && ligne('Tarif applicable', r.prix != null ? `${fmtAuto(r.prix, 4)} ${r.devise === 'EUR' ? '€' : '¥'}/${u}${r.simulation ? ' (simulation)' : ''}` : 'à renseigner')}
      {ligne('Fret', r.fret == null ? 'à compléter' : enDevise(r.fret, r.devise) + (r.minimumApplique ? ' (minimum)' : ''))}
      {r.lignesFrais.map((f) => ligne(f.libelle, enDevise(f.montant, r.devise)))}
      {ligne('Coût total', r.total == null ? 'à compléter' : `${yuan(r.totalRmb)}${r.totalEur != null ? ` · ${euro(r.totalEur)}` : ''}`, true)}
      {r.phares > 0 && r.parPhare != null && ligne('Coût moyen par phare', <span style={{ color: '#2b8a3e' }}>{`${yuan(r.parPhareRmb)}${r.parPhareEur != null ? ` · ${euro(r.parPhareEur)}` : ''}`}</span>, true)}
      {r.reserve != null && (
        <div className="aide" style={{ margin: '4px 0 0' }}>
          La réserve de poids, c’est le poids qu’on peut encore ajouter sans payer plus. Ce n’est pas forcément de la place libre dans la caisse, ni ce qu’elle peut porter.
        </div>
      )}

      {r.nbMarch > 0 && (
        <div style={{ borderTop: '1px solid var(--ligne)', marginTop: 10, paddingTop: 8 }}>
          <div className="lab" style={{ marginTop: 0 }}>
            Marchandises en plus
          </div>
          {cmp &&
            (cmp.incertain ? (
              <div className="aide" style={{ margin: 0 }}>
                Avant / après : impossible à vérifier, il manque le poids de certaines marchandises.
              </div>
            ) : cmp.inchange ? (
              <div className="aide" style={{ margin: 0, color: '#2b8a3e', fontWeight: 700 }}>
                Sans ces marchandises, le prix serait le même ({enDevise(cmp.sans.total, r.devise)}, {q(cmp.sans.facturable)} facturables) : elles ne coûtent rien en plus de fret.
              </div>
            ) : (
              <div className="aide" style={{ margin: 0 }}>
                Sans ces marchandises : {cmp.sans.total == null ? 'à compléter' : enDevise(cmp.sans.total, r.devise)} ({q(cmp.sans.facturable)} facturables).
                {cmp.surcout != null ? ` Surcoût dû aux marchandises : ${enDevise(cmp.surcout, r.devise)}.` : ''}
              </div>
            ))}
          <div className="lab">Part du transport payée par ces marchandises</div>
          <Segments
            petit
            valeur={aff.mode}
            onChange={(m) => setAff((a) => ({ ...a, mode: m }))}
            options={[
              ['aucune', 'Rien (100 % phares)'],
              ['montant', 'Un montant'],
              ['pourcent', 'Un %']
            ]}
          />
          {aff.mode !== 'aucune' && (
            <Champ label={aff.mode === 'montant' ? `Montant (${r.devise === 'EUR' ? '€' : '¥'})` : 'Pourcentage du transport'}>
              <input inputMode="decimal" value={aff.valeur} onChange={(e) => setAff((a) => ({ ...a, valeur: e.target.value }))} />
            </Champ>
          )}
          {aff.mode === 'aucune' && cmp && !cmp.inchange && cmp.surcout > 0 && (
            <button type="button" className="btn" style={{ width: '100%' }} onClick={() => setAff({ mode: 'montant', valeur: String(Math.round(cmp.surcout * 100) / 100) })}>
              Leur donner le surcoût ({enDevise(cmp.surcout, r.devise)})
            </button>
          )}
          {r.total != null && r.phares > 0 && (
            <div className="aide" style={{ margin: '6px 0 0' }}>
              Phares : {enDevise(r.partPhares, r.devise)} · marchandises en plus : {enDevise(r.partMarch, r.devise)} (total {enDevise(r.total, r.devise)}).
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Comparaison({ caisses, transporteurs, opts, actuel }) {
  const lignes = transporteurs.map((tr) => ({ tr, r: calculerExpedition(caisses, configDe(tr), { ...opts, affectation: opts.affectation }) }));
  const prix = lignes.filter((x) => x.r.totalRmb != null).map((x) => x.r.totalRmb);
  const moins = prix.length ? Math.min(...prix) : null;
  return (
    <div className="bloc">
      <div className="lab" style={{ marginTop: 0 }}>
        Même expédition chez chaque transporteur
      </div>
      <div style={{ display: 'grid', gap: 6 }}>
        {lignes.map(({ tr, r }) => (
          <div
            key={tr.id}
            style={{
              border: `${tr.id === actuel ? 2 : 1}px solid ${tr.id === actuel ? 'var(--noir)' : 'var(--ligne)'}`,
              borderRadius: 10,
              padding: 8,
              background: moins != null && r.totalRmb === moins ? '#ebfbee' : undefined
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontWeight: 800 }}>
              <span>
                {tr.nom}
                {tr.id === actuel ? ' (choisi)' : ''}
              </span>
              <span>{r.totalRmb != null ? yuan(r.totalRmb) : 'à compléter'}</span>
            </div>
            <div style={{ fontSize: 13, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span>
                {r.unite === 'm³' ? m3(r.facturable) : kg(r.facturable)} facturables ·{' '}
                {r.facturation === 'forfait' ? 'forfait' : r.prix != null ? `${fmtAuto(r.prix, 4)} ${r.devise === 'EUR' ? '€' : '¥'}/${r.unite}` : 'tarif ?'}
                {tr.delai ? ` · ${tr.delai}` : ''}
              </span>
              <span>{r.totalEur != null ? euro(r.totalEur) : ''}</span>
            </div>
            {r.parPhare != null && (
              <div style={{ fontSize: 13, fontWeight: 700 }}>
                Par phare : {yuan(r.parPhareRmb)} · {euro(r.parPhareEur)}
              </div>
            )}
            {r.alertes.map((a) => (
              <div key={a} style={{ color: '#c92a2a', fontSize: 12 }}>
                ⚠️ {a}
              </div>
            ))}
          </div>
        ))}
      </div>
      {!lignes.length && <div className="aide">Aucun transporteur enregistré.</div>}
      <div className="aide" style={{ margin: '6px 0 0' }}>
        En vert : le moins cher. Les tarifs manquants ou expirés sont signalés en rouge.
      </div>
    </div>
  );
}
