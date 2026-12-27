// Onglet Transport (patron et Moussa) : chaque envoi avec transporteur (nom, RIB, téléphone), lieu d'enlèvement,
// destination, colis (type, nombre, poids, dimensions, articles), poids / volume / prix calculés automatiquement,
// numéro de suivi, photos des colis et versements au transporteur (¥ et €) jusqu'au solde.
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase, urlPhoto } from '../lib/supabase.js';
import { changesEnCache, notreTaux, tauxEnCache } from '../lib/taux.js';
import { Champ, Feuille, PhotoGrande, Segments, Vide } from '../composants/ui.jsx';
import { DeuxMontants } from './Acomptes.jsx';
import { compresserPhoto, lienGoogle, refListe, uid } from '../lib/outils.js';
import { calculerExpedition } from '../lib/transportCalc.js';
import { Calculateur, ListeTransporteurs } from './TransportCalcul.jsx';

const n2 = (v) => (v === '' || v == null || Number.isNaN(Number(String(v).replace(',', '.'))) ? null : Math.round(Number(String(v).replace(',', '.')) * 100) / 100);
const num = (v) => n2(v) || 0;
const fmt = (v, dec = 2) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v || 0);
const yuan = (v) => `${fmt(v, Number.isInteger(Math.round((v || 0) * 100) / 100) ? 0 : 2)} ¥`;
const euro = (v) => `${fmt(v)} €`;
const kg = (v) => `${fmt(v, Number.isInteger(v || 0) ? 0 : 1)} kg`;
const m3 = (v) => `${fmt(v, 3)} m³`;
const aujourdhui = () => new Date().toISOString().slice(0, 10);
const dateFr = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR') : '');
const txt = (v) => (v == null ? '' : String(v));

export function tauxEurYuan() {
  return notreTaux(changesEnCache())?.EUR?.taux || tauxEnCache()?.CNY || null;
}

export const STATUTS_TRANSPORT = {
  simulation: 'Simulation',
  preparation: 'En préparation',
  enleve: 'Enlevé',
  en_route: 'En route',
  arrive: 'Arrivé'
};
const COULEUR_STATUT = { simulation: '', preparation: '', enleve: 'p-orange', en_route: 'p-orange', arrive: 'p-vert' };

export const TYPES_COLIS = { carton: 'Carton', caisse: 'Caisse', palette: 'Palette', conteneur: 'Conteneur' };
// Volume intérieur habituel des conteneurs (m³) quand on ne tape pas les dimensions
const CONTENEURS = { '20': ['20 pieds', 33.2], '40': ['40 pieds', 67.7], '40HC': ['40 pieds HC', 76.4] };

// Volume d'un colis (m³) : L × l × h en cm, sinon volume standard du conteneur
function volumeUnite(c) {
  const v = (num(c.l) * num(c.la) * num(c.h)) / 1e6;
  if (v > 0) return v;
  if (c.type === 'conteneur' && CONTENEURS[c.conteneur]) return CONTENEURS[c.conteneur][1];
  return 0;
}

// Totaux calculés automatiquement à partir des colis et du prix au kg
export function calculTransport(t) {
  // Expédition faite avec le calculateur : tarifs gardés avec elle (t.config)
  if (t.config) {
    const r = calculerExpedition(t.colis || [], t.config, { taux: t.taux, cumul: t.cumul, fraisSupp: t.frais_supp, affectation: t.affectation, date: t.date_enlevement, tarifSimulation: t.tarif_simulation });
    const reelR = n2(t.cout_reel_rmb);
    const reelE = n2(t.cout_reel_eur);
    const taux = n2(t.taux);
    const reel = reelR != null || reelE != null;
    const prixRmb = reel ? (reelR ?? (taux && reelE != null ? reelE * taux : null)) : (r.totalRmb ?? n2(t.cout_estime_rmb));
    const prixEur = reel ? (reelE ?? (taux && reelR != null ? reelR / taux : null)) : (r.totalEur ?? n2(t.cout_estime_eur));
    return {
      nb: r.nbCaisses,
      poids: r.preel,
      volume: r.vol,
      phares: r.phares,
      pareChocs: 0,
      autres: r.nbMarch,
      articles: r.phares + r.nbMarch,
      parType: { caisse: r.nbCaisses },
      prixRmb,
      prixEur,
      reel,
      r
    };
  }
  const colis = t.colis || [];
  let nb = 0;
  let poids = 0;
  let volume = 0;
  let phares = 0;
  let pareChocs = 0;
  let autres = 0;
  const parType = {};
  for (const c of colis) {
    const n = Math.max(0, num(c.nb) || 0);
    nb += n;
    poids += n * num(c.poids);
    volume += n * volumeUnite(c);
    phares += n * num(c.phares);
    pareChocs += n * num(c.pare_chocs);
    autres += n * num(c.autres);
    parType[c.type || 'carton'] = (parType[c.type || 'carton'] || 0) + n;
  }
  const taux = tauxEurYuan();
  let pkR = n2(t.prix_kg_rmb);
  let pkE = n2(t.prix_kg_eur);
  if (pkR == null && pkE != null && taux) pkR = pkE * taux;
  if (pkE == null && pkR != null && taux) pkE = pkR / taux;
  let frR = n2(t.frais_rmb);
  let frE = n2(t.frais_eur);
  if (frR == null && frE != null && taux) frR = frE * taux;
  if (frE == null && frR != null && taux) frE = frR / taux;
  // Un total par monnaie seulement si on a de quoi le calculer (prix tapé ou converti avec notre taux)
  const prixRmb = pkR != null || frR != null ? poids * (pkR || 0) + (frR || 0) : null;
  const prixEur = pkE != null || frE != null ? poids * (pkE || 0) + (frE || 0) : null;
  return { nb, poids, volume, phares, pareChocs, autres, articles: phares + pareChocs + autres, parType, prixRmb, prixEur };
}

function bilan(t) {
  const calc = calculTransport(t);
  const v = t.versements || [];
  const payeRmb = v.reduce((s, x) => s + Number(x.montant_rmb || 0), 0);
  const payeEur = v.reduce((s, x) => s + Number(x.montant_eur || 0), 0);
  const resteRmb = calc.prixRmb != null ? calc.prixRmb - payeRmb : null;
  const resteEur = calc.prixEur != null ? calc.prixEur - payeEur : null;
  const reste = resteRmb != null ? resteRmb : resteEur;
  const solde = reste != null && reste <= 0.5;
  const part = calc.prixRmb ? payeRmb / calc.prixRmb : calc.prixEur ? payeEur / calc.prixEur : 0;
  return { ...calc, payeRmb, payeEur, resteRmb, resteEur, solde, part: Math.max(0, Math.min(1, part)) };
}

const nbArticlesListe = (l) => (l?.phares || []).reduce((s, x) => s + (Number(x.qte) || 0), 0);
const texteListe = (l) => {
  if (!l) return '';
  const n = nbArticlesListe(l);
  const mot = l.categorie === 'pare_chocs' ? 'pare-choc' : 'phare';
  return `Réf. ${refListe(l.numero)} · ${n} ${mot}${n > 1 ? 's' : ''}`;
};

function texteArticles(b) {
  const p = [];
  if (b.phares) p.push(`${fmt(b.phares, 0)} phare${b.phares > 1 ? 's' : ''}`);
  if (b.pareChocs) p.push(`${fmt(b.pareChocs, 0)} pare-choc${b.pareChocs > 1 ? 's' : ''}`);
  if (b.autres) p.push(`${fmt(b.autres, 0)} autre${b.autres > 1 ? 's' : ''} article${b.autres > 1 ? 's' : ''}`);
  return p.join(' · ');
}
function texteColis(b) {
  return Object.entries(b.parType)
    .filter(([, n]) => n > 0)
    .map(([type, n]) => `${fmt(n, 0)} ${(TYPES_COLIS[type] || type).toLowerCase()}${n > 1 ? 's' : ''}`)
    .join(' · ');
}

function Barre({ part, solde }) {
  return (
    <div style={{ height: 6, borderRadius: 3, background: 'var(--gris-clair, #e6e6e6)', margin: '6px 0 2px', overflow: 'hidden' }}>
      <div style={{ width: `${Math.round(part * 100)}%`, height: '100%', background: solde ? '#2f9e44' : '#c92a2a' }} />
    </div>
  );
}

function copier(texte) {
  try {
    navigator.clipboard?.writeText(texte);
    window.alert('Copié ✓');
  } catch {
    window.prompt('Copie ce texte :', texte);
  }
}

export default function Transport() {
  const [transports, setTransports] = useState(null);
  const [transporteurs, setTransporteurs] = useState([]);
  const [erreur, setErreur] = useState('');
  const [section, setSection] = useState('expeditions');
  const [vue, setVue] = useState('en_cours');
  const [recherche, setRecherche] = useState('');
  const [filtreTr, setFiltreTr] = useState('');
  const [ouvert, setOuvert] = useState(null);
  const [nouveau, setNouveau] = useState(false);
  // Calculateur : { t } pour modifier, { copie } pour dupliquer, {} pour une nouvelle expédition
  const [calcul, setCalcul] = useState({});
  const [cleCalcul, setCleCalcul] = useState(0);

  async function charger() {
    const [t, tr] = await Promise.all([
      supabase
        .from('transports')
        .select('*, versements:transport_versements(*), liste:listes_commande(id, numero, nom, cree_le, phares, categorie)')
        .order('cree_le', { ascending: false }),
      supabase.from('transporteurs').select('*').order('nom')
    ]);
    if (t.error) return setErreur(t.error.message);
    setErreur('');
    setTransports((t.data || []).map((x) => ({ ...x, versements: [...(x.versements || [])].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.cree_le < b.cree_le ? -1 : 1)) })));
    setTransporteurs(tr.data || []);
  }
  useEffect(() => {
    charger();
  }, []);

  function ouvrirCalcul(etat) {
    setCalcul(etat);
    setCleCalcul((k) => k + 1);
    setOuvert(null);
    setSection('calculateur');
    window.scrollTo(0, 0);
  }

  const avecBilan = useMemo(() => (transports || []).map((t) => ({ ...t, b: bilan(t) })), [transports]);
  const enCours = avecBilan.filter((t) => t.statut !== 'arrive' || !t.b.solde);
  const cherche = recherche.trim().toLowerCase();
  const liste = avecBilan.filter((t) => {
    if (vue === 'en_cours' ? !(t.statut !== 'arrive' || !t.b.solde) : vue === 'termines' ? !(t.statut === 'arrive' && t.b.solde) : false) return false;
    if (filtreTr && (t.transporteur_id || t.transporteur_nom) !== filtreTr) return false;
    if (cherche && ![t.numero, t.titre, t.transporteur_nom, t.numero_suivi, t.destination, t.lieu_enlevement, t.note, t.liste ? refListe(t.liste.numero) : ''].join(' ').toLowerCase().includes(cherche)) return false;
    return true;
  });
  const aPayer = avecBilan.filter((x) => x.statut !== 'simulation');
  const resteRmb = aPayer.reduce((s, x) => s + Math.max(0, x.b.resteRmb || 0), 0);
  const resteEur = aPayer.reduce((s, x) => s + Math.max(0, x.b.resteEur || 0), 0);
  const t = ouvert && avecBilan.find((x) => x.id === ouvert);
  const nomsTransporteurs = useMemo(() => {
    const m = new Map();
    for (const x of transporteurs) m.set(x.id, x.nom);
    for (const x of avecBilan) if (!x.transporteur_id && x.transporteur_nom) m.set(x.transporteur_nom, x.transporteur_nom);
    return [...m.entries()];
  }, [transporteurs, avecBilan]);

  return (
    <>
      <div className="outils">
        <Segments
          valeur={section}
          onChange={(v) => {
            if (v === 'calculateur' && section !== 'calculateur') ouvrirCalcul({});
            else setSection(v);
          }}
          options={[
            ['expeditions', `Expéditions (${avecBilan.length})`],
            ['transporteurs', `Transporteurs (${transporteurs.length})`],
            ['calculateur', 'Calculateur']
          ]}
        />
        {section === 'expeditions' && (
          <Segments
            petit
            valeur={vue}
            onChange={setVue}
            options={[
              ['en_cours', `En cours (${enCours.length})`],
              ['termines', `Terminés (${avecBilan.length - enCours.length})`],
              ['tous', 'Tous']
            ]}
          />
        )}
      </div>
      <main>
        {erreur && <div className="bandeau erreur">Chargement impossible : {erreur}</div>}
        {section === 'transporteurs' && <ListeTransporteurs transporteurs={transporteurs} onChange={charger} />}
        {section === 'calculateur' && (
          <Calculateur
            key={cleCalcul}
            t={calcul.t}
            copie={calcul.copie}
            transporteurs={transporteurs}
            tauxDefaut={tauxEurYuan() ? Math.round(tauxEurYuan() * 10000) / 10000 : null}
            onAnnuler={() => {
              const retour = calcul.t?.id;
              setSection('expeditions');
              if (retour) setOuvert(retour);
            }}
            onEnregistre={async (id) => {
              await charger();
              setSection('expeditions');
              setVue('tous');
              setOuvert(id);
            }}
          />
        )}
        {section === 'expeditions' && (
          <>
            {(resteRmb > 0.5 || resteEur > 0.5) && (
              <div className="bloc" style={{ marginBottom: 10 }}>
                <div className="lab">Reste à payer aux transporteurs</div>
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 22, fontWeight: 800 }}>
                  <span>{yuan(resteRmb)}</span>
                  <span>{euro(resteEur)}</span>
                </div>
              </div>
            )}
            <div className="deux" style={{ marginBottom: 8 }}>
              <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher (n°, transporteur, suivi…)" aria-label="Rechercher une expédition" />
              <select value={filtreTr} onChange={(e) => setFiltreTr(e.target.value)} aria-label="Filtrer par transporteur">
                <option value="">Tous les transporteurs</option>
                {nomsTransporteurs.map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div className="liste">
              {liste.map((x) => (
                <button type="button" className="carte" key={x.id} onClick={() => setOuvert(x.id)} style={{ textAlign: 'left', width: '100%' }}>
                  {x.photos?.[0] && (
                    <div className="vignette" style={{ width: 64, height: 64 }}>
                      <img src={urlPhoto(x.photos[0])} alt="Colis" loading="lazy" />
                    </div>
                  )}
                  <div className="corps">
                    <div className="titre">
                      {x.numero ? `${x.numero} · ` : ''}
                      {x.titre || (x.liste ? texteListe(x.liste) : 'Transport')}
                    </div>
                    <div className="details">
                      {x.transporteur_nom || 'Transporteur ?'}
                      {x.lieu_enlevement || x.destination ? ` · ${x.lieu_enlevement || '?'} → ${x.destination || '?'}` : ''}
                      {x.date_enlevement ? ` · ${dateFr(x.date_enlevement)}` : ''}
                    </div>
                    <div style={{ fontSize: 13, marginTop: 4 }}>
                      {[texteColis(x.b), x.b.poids ? kg(x.b.poids) : null, x.b.volume ? m3(x.b.volume) : null, x.b.r ? `${x.b.r.unite === 'm³' ? m3(x.b.r.facturable) : kg(x.b.r.facturable)} facturables` : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                    {x.b.articles > 0 && <div style={{ fontSize: 13 }}>{texteArticles(x.b)}</div>}
                    {x.b.r?.parPhare != null && (
                      <div style={{ fontSize: 13, fontWeight: 700 }}>
                        Par phare : {yuan(x.b.r.parPhareRmb ?? 0)}
                        {x.b.r.parPhareEur != null ? ` · ${euro(x.b.r.parPhareEur)}` : ''} (estimation)
                      </div>
                    )}
                    {(x.b.prixRmb != null || x.b.prixEur != null) && x.statut !== 'simulation' && (
                      <>
                        <div style={{ fontSize: 13, marginTop: 4 }}>
                          Payé <strong>{yuan(x.b.payeRmb)}</strong> · <strong>{euro(x.b.payeEur)}</strong> sur {[x.b.prixRmb != null ? yuan(x.b.prixRmb) : null, x.b.prixEur != null ? euro(x.b.prixEur) : null].filter(Boolean).join(' · ')}
                          {x.b.reel ? ' (facturé)' : x.config ? ' (estimé)' : ''}
                        </div>
                        <Barre part={x.b.part} solde={x.b.solde} />
                      </>
                    )}
                    <div className="pastilles">
                      <span className={`pastille ${COULEUR_STATUT[x.statut] || ''}`}>{STATUTS_TRANSPORT[x.statut] || x.statut}</span>
                      {(x.b.prixRmb != null || x.b.prixEur != null) &&
                        x.statut !== 'simulation' &&
                        (x.b.solde ? (
                          <span className="pastille p-vert">Payé ✓</span>
                        ) : (
                          <span className="pastille p-orange">Reste {[x.b.resteRmb != null ? yuan(Math.max(0, x.b.resteRmb)) : null, x.b.resteEur != null ? euro(Math.max(0, x.b.resteEur)) : null].filter(Boolean).join(' · ')}</span>
                        ))}
                      {x.numero_suivi && <span className="pastille">Suivi {x.numero_suivi}</span>}
                      {x.liste && x.titre && <span className="pastille">{texteListe(x.liste)}</span>}
                      {(x.factures || []).length > 0 && <span className="pastille">Facture ✓</span>}
                    </div>
                  </div>
                </button>
              ))}
            </div>
            {transports && !liste.length && (
              <Vide
                titre={cherche || filtreTr ? 'Aucune expédition trouvée' : vue === 'termines' ? 'Aucune expédition terminée' : 'Aucune expédition en cours'}
                texte="Crée une expédition avec le « Calculateur » : caisses, poids, phares, et le coût se calcule tout seul."
              />
            )}
            {!transports && !erreur && <div className="aide">Chargement…</div>}
            {liste.length > 0 && (
              <button type="button" className="btn" style={{ width: '100%', marginTop: 10 }} onClick={() => exporterExcel(liste)}>
                📊 Exporter ces expéditions (Excel)
              </button>
            )}
          </>
        )}
      </main>
      {section === 'expeditions' && (
        <div className="barre">
          <div className="barre-in">
            <button type="button" className="btn btn-rouge btn-plein" onClick={() => ouvrirCalcul({})}>
              + Nouvelle expédition
            </button>
          </div>
        </div>
      )}
      {nouveau && (
        <FicheTransport
          transporteurs={transporteurs}
          onFermer={() => setNouveau(false)}
          onEnregistre={async (id) => {
            setNouveau(false);
            await charger();
            setOuvert(id);
          }}
        />
      )}
      {t && section === 'expeditions' && (
        <DetailTransport
          t={t}
          transporteurs={transporteurs}
          onFermer={() => setOuvert(null)}
          onChange={charger}
          onCalculateur={(x) => ouvrirCalcul({ t: x })}
          onDupliquer={(x) => ouvrirCalcul({ copie: x })}
        />
      )}
    </>
  );
}

// Export Excel des expéditions affichées (estimation, facture réelle, écart, coût par phare, paiements)
async function exporterExcel(liste) {
  const XLSX = await import('xlsx');
  const lignes = liste.map((t) => {
    const r = t.b.r;
    const estR = r?.totalRmb ?? n2(t.cout_estime_rmb);
    const estE = r?.totalEur ?? n2(t.cout_estime_eur);
    const reelR = n2(t.cout_reel_rmb);
    const reelE = n2(t.cout_reel_eur);
    return {
      'N° expédition': t.numero || '',
      Titre: t.titre || '',
      Transporteur: t.transporteur_nom || '',
      Départ: t.lieu_enlevement || '',
      Destination: t.destination || '',
      'Date d’expédition': t.date_enlevement || '',
      'Date d’arrivée': t.date_arrivee || '',
      Statut: STATUTS_TRANSPORT[t.statut] || t.statut,
      'N° de suivi': t.numero_suivi || '',
      Caisses: t.b.nb,
      Phares: t.b.phares,
      'Autres pièces': t.b.autres + t.b.pareChocs,
      'Poids réel (kg)': Math.round(t.b.poids * 100) / 100,
      'Volume (m³)': Math.round(t.b.volume * 1000) / 1000,
      'Facturable': r ? r.facturable : '',
      Unité: r ? r.unite : '',
      'Taux ¥/€': n2(t.taux) ?? '',
      'Coût estimé ¥': estR != null ? Math.round(estR * 100) / 100 : '',
      'Coût estimé €': estE != null ? Math.round(estE * 100) / 100 : '',
      'Coût facturé ¥': reelR ?? '',
      'Coût facturé €': reelE ?? '',
      'Écart ¥': reelR != null && estR != null ? Math.round((reelR - estR) * 100) / 100 : '',
      'Écart €': reelE != null && estE != null ? Math.round((reelE - estE) * 100) / 100 : '',
      'Coût par phare ¥': r?.parPhareRmb != null ? Math.round(r.parPhareRmb * 100) / 100 : '',
      'Coût par phare €': r?.parPhareEur != null ? Math.round(r.parPhareEur * 100) / 100 : '',
      'Payé ¥': Math.round(t.b.payeRmb * 100) / 100,
      'Payé €': Math.round(t.b.payeEur * 100) / 100,
      'Reste ¥': t.b.resteRmb != null ? Math.round(Math.max(0, t.b.resteRmb) * 100) / 100 : '',
      'Reste €': t.b.resteEur != null ? Math.round(Math.max(0, t.b.resteEur) * 100) / 100 : '',
      Note: t.note || ''
    };
  });
  const caisses = liste.flatMap((t) =>
    (t.colis || []).map((c, i) => ({
      'N° expédition': t.numero || t.titre || '',
      Caisse: c.numero || i + 1,
      Nombre: c.nb ?? 1,
      'Longueur (cm)': c.l ?? '',
      'Largeur (cm)': c.la ?? '',
      'Hauteur (cm)': c.h ?? '',
      'Poids brut (kg)': c.poids ?? '',
      Phares: c.phares ?? '',
      'Marchandises en plus': (c.marchandises || []).map((m) => `${m.qte} × ${m.des || m.cat}${m.ref ? ` (${m.ref})` : ''}`).join(' ; ')
    }))
  );
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(lignes), 'Expéditions');
  if (caisses.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(caisses), 'Caisses');
  XLSX.writeFile(wb, `Expeditions-France-Bumper-${aujourdhui()}.xlsx`);
}

const colisVide = () => ({ id: uid(), type: 'carton', nb: '1', poids: '', l: '', la: '', h: '', conteneur: '', phares: '', pare_chocs: '', autres: '', desc: '' });

// Création / modification d'un transport
function FicheTransport({ t, transporteurs, onFermer, onEnregistre }) {
  const [titre, setTitre] = useState(t?.titre || '');
  const [listeId, setListeId] = useState(t?.liste_id || '');
  const [nom, setNom] = useState(t?.transporteur_nom || '');
  const [rib, setRib] = useState(t?.rib || '');
  const [tel, setTel] = useState('');
  const [lieu, setLieu] = useState(t?.lieu_enlevement || '');
  const [destination, setDestination] = useState(t?.destination || '');
  const [dateEnl, setDateEnl] = useState(t?.date_enlevement || '');
  const [dateArr, setDateArr] = useState(t?.date_arrivee || '');
  const [statut, setStatut] = useState(t?.statut || 'preparation');
  const [suivi, setSuivi] = useState(t?.numero_suivi || '');
  const [pkR, setPkR] = useState(txt(t?.prix_kg_rmb));
  const [pkE, setPkE] = useState(txt(t?.prix_kg_eur));
  const [frR, setFrR] = useState(txt(t?.frais_rmb));
  const [frE, setFrE] = useState(txt(t?.frais_eur));
  const [colis, setColis] = useState(() => (t?.colis?.length ? t.colis.map((c) => ({ ...colisVide(), ...Object.fromEntries(Object.entries(c).map(([k, v]) => [k, k === 'id' || k === 'type' || k === 'desc' || k === 'conteneur' ? v : txt(v)])) })) : [colisVide()]));
  const [note, setNote] = useState(t?.note || '');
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
  // Transporteur connu : on reprend son RIB et son téléphone
  const connu = transporteurs.find((x) => x.nom.trim().toLowerCase() === nom.trim().toLowerCase());
  useEffect(() => {
    if (!connu) return;
    if (!rib) setRib(connu.rib || '');
    setTel((v) => v || connu.telephone || '');
  }, [connu?.id]);

  const calc = calculTransport({ colis, prix_kg_rmb: pkR, prix_kg_eur: pkE, frais_rmb: frR, frais_eur: frE });
  const majColis = (id, champs) => setColis((l) => l.map((c) => (c.id === id ? { ...c, ...champs } : c)));

  async function enregistrer() {
    if (!nom.trim()) return setErreur('Tape le nom du transporteur.');
    setOccupe(true);
    // Fiche du transporteur (RIB, téléphone) gardée pour la prochaine fois
    let transporteurId = connu?.id || null;
    if (connu) {
      if ((rib.trim() && rib.trim() !== (connu.rib || '')) || (tel.trim() && tel.trim() !== (connu.telephone || '')))
        await supabase.from('transporteurs').update({ rib: rib.trim() || connu.rib, telephone: tel.trim() || connu.telephone }).eq('id', connu.id);
    } else {
      const r = await supabase.from('transporteurs').insert({ nom: nom.trim(), rib: rib.trim() || null, telephone: tel.trim() || null }).select().single();
      transporteurId = r.data?.id || null;
    }
    const ligne = {
      titre: titre.trim() || null,
      liste_id: listeId || null,
      transporteur_id: transporteurId,
      transporteur_nom: nom.trim(),
      rib: rib.trim() || null,
      lieu_enlevement: lieu.trim() || null,
      destination: destination.trim() || null,
      date_enlevement: dateEnl || null,
      date_arrivee: dateArr || null,
      statut,
      numero_suivi: suivi.trim() || null,
      prix_kg_rmb: n2(pkR),
      prix_kg_eur: n2(pkE),
      frais_rmb: n2(frR),
      frais_eur: n2(frE),
      colis: colis
        .filter((c) => num(c.nb) > 0)
        .map((c) => ({ id: c.id, type: c.type, nb: n2(c.nb), poids: n2(c.poids), l: n2(c.l), la: n2(c.la), h: n2(c.h), conteneur: c.conteneur || null, phares: n2(c.phares), pare_chocs: n2(c.pare_chocs), autres: n2(c.autres), desc: c.desc?.trim() || null })),
      note: note.trim() || null
    };
    const res = t ? await supabase.from('transports').update(ligne).eq('id', t.id).select().single() : await supabase.from('transports').insert(ligne).select().single();
    setOccupe(false);
    if (res.error) return setErreur(`Enregistrement impossible : ${res.error.message}`);
    onEnregistre(res.data.id);
  }

  return (
    <Feuille
      titre={t ? 'Modifier le transport' : 'Nouveau transport'}
      onFermer={onFermer}
      pied={
        <button type="button" className="btn btn-rouge btn-plein" onClick={enregistrer} disabled={occupe}>
          {occupe ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      }
    >
      <Champ label="Titre (facultatif)">
        <input value={titre} onChange={(e) => setTitre(e.target.value)} placeholder="Ex. phares BYD décembre, conteneur n°2…" />
      </Champ>
      <Champ label="Liste envoyée (facultatif)">
        <select value={listeId} onChange={(e) => setListeId(e.target.value)}>
          <option value="">— Aucune (transport indépendant) —</option>
          {listes.map((l) => (
            <option key={l.id} value={l.id}>
              {texteListe(l)} · {new Date(l.cree_le).toLocaleDateString('fr-FR')}
              {l.nom ? ` · ${l.nom}` : ''}
            </option>
          ))}
        </select>
      </Champ>

      <div className="lab">Transporteur</div>
      <Champ label="Nom du transporteur">
        <input list="transporteurs-noms" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Tape ou choisis dans la liste" />
        <datalist id="transporteurs-noms">
          {transporteurs.map((x) => (
            <option key={x.id} value={x.nom} />
          ))}
        </datalist>
      </Champ>
      <Champ label="RIB / IBAN du transporteur" aide={connu ? 'Repris de sa fiche ; si tu le changes, sa fiche est mise à jour.' : 'Gardé pour les prochains transports avec ce transporteur.'}>
        <textarea rows={2} value={rib} onChange={(e) => setRib(e.target.value)} placeholder="IBAN, BIC, banque, titulaire…" />
      </Champ>
      <Champ label="Téléphone (facultatif)">
        <input inputMode="tel" value={tel} onChange={(e) => setTel(e.target.value)} />
      </Champ>

      <div className="lab">Trajet</div>
      <Champ label="Lieu d’enlèvement">
        <input value={lieu} onChange={(e) => setLieu(e.target.value)} placeholder="Ex. usine à Guangzhou, entrepôt Moussa…" />
      </Champ>
      <Champ label="Destination">
        <input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Ex. dépôt Taverny" />
      </Champ>
      <div className="deux">
        <Champ label="Date d’enlèvement">
          <input type="date" value={dateEnl} onChange={(e) => setDateEnl(e.target.value)} />
        </Champ>
        <Champ label="Date d’arrivée">
          <input type="date" value={dateArr} onChange={(e) => setDateArr(e.target.value)} />
        </Champ>
      </div>
      <Champ label="Statut">
        <select value={statut} onChange={(e) => setStatut(e.target.value)}>
          {Object.entries(STATUTS_TRANSPORT).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </Champ>
      <Champ label="Numéro de suivi">
        <input value={suivi} onChange={(e) => setSuivi(e.target.value)} autoCapitalize="characters" />
      </Champ>

      <div className="lab">Colis (carton, caisse, palette, conteneur)</div>
      {colis.map((c, i) => (
        <div className="bloc" key={c.id} style={{ marginBottom: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700 }}>
            <span>Ligne {i + 1}</span>
            {colis.length > 1 && (
              <button type="button" className="btn btn-danger" style={{ padding: '0 10px', height: 32, fontSize: 13 }} onClick={() => setColis((l) => l.filter((x) => x.id !== c.id))}>
                Retirer
              </button>
            )}
          </div>
          <div className="deux">
            <Champ label="Type">
              <select value={c.type} onChange={(e) => majColis(c.id, { type: e.target.value })}>
                {Object.entries(TYPES_COLIS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Champ>
            <Champ label="Nombre">
              <input inputMode="numeric" value={c.nb} onChange={(e) => majColis(c.id, { nb: e.target.value })} />
            </Champ>
          </div>
          {c.type === 'conteneur' && (
            <Champ label="Conteneur">
              <select value={c.conteneur} onChange={(e) => majColis(c.id, { conteneur: e.target.value })}>
                <option value="">— Taille —</option>
                {Object.entries(CONTENEURS).map(([k, [lab, v]]) => (
                  <option key={k} value={k}>
                    {lab} (≈ {fmt(v, 1)} m³)
                  </option>
                ))}
              </select>
            </Champ>
          )}
          <Champ label={`Poids d’un${c.type === 'caisse' || c.type === 'palette' ? 'e' : ''} ${(TYPES_COLIS[c.type] || 'colis').toLowerCase()} (kg)`}>
            <input inputMode="decimal" value={c.poids} onChange={(e) => majColis(c.id, { poids: e.target.value })} placeholder="0" />
          </Champ>
          <div className="lab" style={{ marginTop: 4 }}>
            Dimensions (cm) : longueur × largeur × hauteur
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
            <input inputMode="decimal" value={c.l} onChange={(e) => majColis(c.id, { l: e.target.value })} placeholder="L" aria-label="Longueur (cm)" />
            <input inputMode="decimal" value={c.la} onChange={(e) => majColis(c.id, { la: e.target.value })} placeholder="l" aria-label="Largeur (cm)" />
            <input inputMode="decimal" value={c.h} onChange={(e) => majColis(c.id, { h: e.target.value })} placeholder="h" aria-label="Hauteur (cm)" />
          </div>
          <div className="lab" style={{ marginTop: 8 }}>
            Dans chaque {(TYPES_COLIS[c.type] || 'colis').toLowerCase()}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
            <Champ label="Phares">
              <input inputMode="numeric" value={c.phares} onChange={(e) => majColis(c.id, { phares: e.target.value })} placeholder="0" />
            </Champ>
            <Champ label="Pare-chocs">
              <input inputMode="numeric" value={c.pare_chocs} onChange={(e) => majColis(c.id, { pare_chocs: e.target.value })} placeholder="0" />
            </Champ>
            <Champ label="Autres">
              <input inputMode="numeric" value={c.autres} onChange={(e) => majColis(c.id, { autres: e.target.value })} placeholder="0" />
            </Champ>
          </div>
          <Champ label="Contenu / remarque (facultatif)">
            <input value={c.desc || ''} onChange={(e) => majColis(c.id, { desc: e.target.value })} />
          </Champ>
          <div className="aide" style={{ marginBottom: 0 }}>
            {fmt(num(c.nb), 0)} × {kg(num(c.poids))} = <strong>{kg(num(c.nb) * num(c.poids))}</strong> · volume <strong>{m3(num(c.nb) * volumeUnite(c))}</strong>
          </div>
        </div>
      ))}
      <button type="button" className="btn" style={{ width: '100%', marginBottom: 10 }} onClick={() => setColis((l) => [...l, colisVide()])}>
        + Ajouter une ligne de colis
      </button>

      <div className="lab">Prix du transport</div>
      <DeuxMontants
        rmb={pkR}
        eur={pkE}
        labelRmb="Prix au kg en ¥"
        labelEur="Prix au kg en €"
        onChange={(r, e) => {
          setPkR(r);
          setPkE(e);
        }}
      />
      <DeuxMontants
        rmb={frR}
        eur={frE}
        labelRmb="Autres frais en ¥ (facultatif)"
        labelEur="Autres frais en €"
        onChange={(r, e) => {
          setFrR(r);
          setFrE(e);
        }}
      />

      <Totaux b={calc} />

      <Champ label="Note (facultatif)">
        <input value={note} onChange={(e) => setNote(e.target.value)} />
      </Champ>
      {erreur && <div className="bandeau erreur">{erreur}</div>}
    </Feuille>
  );
}

// Bloc des totaux calculés automatiquement
function Totaux({ b }) {
  const ligne = (lab, val, fort) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '3px 0', fontWeight: fort ? 800 : 500, fontSize: fort ? 17 : 15 }}>
      <span>{lab}</span>
      <span style={{ textAlign: 'right' }}>{val}</span>
    </div>
  );
  return (
    <div className="bloc" style={{ margin: '10px 0' }}>
      <div className="lab" style={{ marginTop: 0 }}>
        Calcul automatique
      </div>
      {ligne('Colis', texteColis(b) || '—')}
      {ligne('Articles', texteArticles(b) || '—')}
      {b.articles > 0 && ligne('Total articles', fmt(b.articles, 0))}
      {ligne('Poids total', kg(b.poids), true)}
      {ligne('Volume total', m3(b.volume), true)}
      {ligne('Prix du transport', b.prixRmb != null ? `${yuan(b.prixRmb)} · ${euro(b.prixEur || 0)}` : '— (tape le prix au kg)', true)}
    </div>
  );
}

function DetailTransport({ t, transporteurs, onFermer, onChange, onCalculateur, onDupliquer }) {
  const [modifier, setModifier] = useState(false);
  const [date, setDate] = useState(aujourdhui());
  const [rmb, setRmb] = useState('');
  const [eur, setEur] = useState('');
  const [note, setNote] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');
  const [edite, setEdite] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [envoi, setEnvoi] = useState(0);
  const refPhoto = useRef(null);
  const b = t.b;

  async function ajouterPhotos(fichiers) {
    const chemins = [];
    setEnvoi(fichiers.length);
    for (const f of fichiers) {
      const blob = await compresserPhoto(f);
      const chemin = `transports/${new Date().toISOString().slice(0, 7)}/${uid()}.jpg`;
      const { error } = await supabase.storage.from('photos').upload(chemin, blob, { contentType: 'image/jpeg' });
      if (error) {
        setEnvoi(0);
        return window.alert(`Photo non envoyée : ${error.message}`);
      }
      chemins.push(chemin);
    }
    const { error } = await supabase.from('transports').update({ photos: [...(t.photos || []), ...chemins] }).eq('id', t.id);
    setEnvoi(0);
    if (error) return window.alert(`Enregistrement impossible : ${error.message}`);
    onChange();
  }
  async function retirerPhoto(chemin) {
    if (!window.confirm('Retirer cette photo ?')) return;
    const { error } = await supabase.from('transports').update({ photos: (t.photos || []).filter((c) => c !== chemin) }).eq('id', t.id);
    if (error) return window.alert(`Impossible : ${error.message}`);
    onChange();
  }

  function solder() {
    if (b.resteRmb != null) setRmb(String(Math.max(0, Math.round(b.resteRmb * 100) / 100)));
    if (b.resteEur != null) setEur(String(Math.max(0, Math.round(b.resteEur * 100) / 100)));
    setNote((n) => n || 'Solde');
  }
  async function ajouter() {
    if (n2(rmb) == null && n2(eur) == null) return setErreur('Tape le montant en ¥ ou en €.');
    setOccupe(true);
    const { error } = await supabase.from('transport_versements').insert({ transport_id: t.id, date, montant_rmb: n2(rmb), montant_eur: n2(eur), note: note.trim() || null });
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
    const { error } = await supabase.from('transport_versements').delete().eq('id', v.id);
    if (error) return window.alert(`Suppression impossible : ${error.message}`);
    onChange();
  }
  async function supprimer() {
    if (!window.confirm(`Supprimer ce transport et ses ${t.versements.length} versement(s) ?`)) return;
    const { error } = await supabase.from('transports').delete().eq('id', t.id);
    if (error) return window.alert(`Suppression impossible : ${error.message}`);
    onFermer();
    onChange();
  }
  async function changerStatut(s) {
    const champs = { statut: s };
    if (s === 'arrive' && !t.date_arrivee) champs.date_arrivee = aujourdhui();
    const { error } = await supabase.from('transports').update(champs).eq('id', t.id);
    if (error) return window.alert(`Impossible : ${error.message}`);
    onChange();
  }

  if (modifier && !t.config)
    return (
      <FicheTransport
        t={t}
        transporteurs={transporteurs}
        onFermer={() => setModifier(false)}
        onEnregistre={async () => {
          setModifier(false);
          await onChange();
        }}
      />
    );

  const tel = transporteurs.find((x) => x.id === t.transporteur_id)?.telephone;
  return (
    <Feuille titre={t.titre || (t.liste ? texteListe(t.liste) : 'Transport')} onFermer={onFermer}>
      {t.liste && (
        <div className="bandeau" style={{ margin: '8px 0', fontWeight: 700 }}>
          Liste envoyée : {texteListe(t.liste)}
        </div>
      )}
      <Segments petit valeur={t.statut} onChange={changerStatut} options={Object.entries(STATUTS_TRANSPORT)} />

      <div className="bloc" style={{ margin: '10px 0' }}>
        <div className="lab" style={{ marginTop: 0 }}>
          Transporteur
        </div>
        <div style={{ fontWeight: 800, fontSize: 17 }}>{t.transporteur_nom || '—'}</div>
        {tel && (
          <div>
            <a href={`tel:${tel}`}>{tel}</a>
          </div>
        )}
        {t.rib && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
            <div style={{ flex: 1, whiteSpace: 'pre-wrap', fontFamily: 'monospace', fontSize: 14 }}>{t.rib}</div>
            <button type="button" className="btn" style={{ padding: '0 12px', height: 36, fontSize: 13 }} onClick={() => copier(t.rib)}>
              Copier le RIB
            </button>
          </div>
        )}
        <div style={{ marginTop: 8 }}>
          <strong>{t.lieu_enlevement || '?'}</strong> → <strong>{t.destination || '?'}</strong>
        </div>
        <div className="aide" style={{ marginBottom: 0 }}>
          {[t.date_enlevement ? `Enlevé le ${dateFr(t.date_enlevement)}` : null, t.date_arrivee ? `arrivé le ${dateFr(t.date_arrivee)}` : null].filter(Boolean).join(' · ')}
        </div>
        {t.numero_suivi && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
            <span>
              Suivi : <strong>{t.numero_suivi}</strong>
            </span>
            <button type="button" className="btn" style={{ padding: '0 12px', height: 32, fontSize: 13 }} onClick={() => copier(t.numero_suivi)}>
              Copier
            </button>
            <a className="btn" style={{ padding: '0 12px', height: 32, fontSize: 13, display: 'inline-flex', alignItems: 'center' }} href={lienGoogle(`${t.transporteur_nom || ''} ${t.numero_suivi}`)} target="_blank" rel="noreferrer">
              Rechercher
            </a>
          </div>
        )}
        {t.note && <div className="aide">{t.note}</div>}
      </div>

      {t.config ? <EstimationEnregistree t={t} b={b} onChange={onChange} /> : <Totaux b={b} />}

      {(t.colis || []).length > 0 && (
        <>
          <div className="lab">Détail des colis</div>
          <div className="liste" style={{ gap: 6, marginBottom: 10 }}>
            {t.colis.map((c, i) => (
              <div key={c.id || i} className="carte">
                <div className="corps">
                  <div className="titre" style={{ fontSize: 15 }}>
                    {fmt(num(c.nb), 0)} × {TYPES_COLIS[c.type] || c.type}
                    {c.type === 'conteneur' && CONTENEURS[c.conteneur] ? ` ${CONTENEURS[c.conteneur][0]}` : ''}
                    {c.desc ? ` · ${c.desc}` : ''}
                  </div>
                  <div style={{ fontSize: 13 }}>
                    {[c.poids ? `${kg(num(c.poids))} pièce` : null, c.l && c.la && c.h ? `${fmt(num(c.l), 0)} × ${fmt(num(c.la), 0)} × ${fmt(num(c.h), 0)} cm` : null, volumeUnite(c) ? `${m3(num(c.nb) * volumeUnite(c))} au total` : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                  {(c.marchandises || []).length > 0 && (
                    <div style={{ fontSize: 13, color: 'var(--texte-2)' }}>
                      En plus : {c.marchandises.map((m) => `${m.qte} × ${m.des || m.cat}${m.ref ? ` (${m.ref})` : ''}`).join(' · ')}
                    </div>
                  )}
                  {(num(c.phares) || num(c.pare_chocs) || num(c.autres)) > 0 && (
                    <div style={{ fontSize: 13, color: 'var(--texte-2)' }}>
                      Dans chaque : {[num(c.phares) ? `${num(c.phares)} phare(s)` : null, num(c.pare_chocs) ? `${num(c.pare_chocs)} pare-choc(s)` : null, num(c.autres) ? `${num(c.autres)} autre(s)` : null].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="lab">Photos des colis ({(t.photos || []).length})</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
        {(t.photos || []).map((c, i) => (
          <div key={c} style={{ position: 'relative' }}>
            <button type="button" className="vignette" style={{ width: 84, height: 84 }} onClick={() => setPhoto(i)} aria-label="Agrandir la photo">
              <img src={urlPhoto(c)} alt="Colis" loading="lazy" />
            </button>
            <button type="button" onClick={() => retirerPhoto(c)} aria-label="Retirer la photo" style={{ position: 'absolute', top: -6, right: -6, width: 24, height: 24, borderRadius: 12, border: 'none', background: '#c92a2a', color: '#fff', fontWeight: 800 }}>
              ×
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="btn" style={{ width: '100%', marginBottom: 12 }} onClick={() => refPhoto.current?.click()} disabled={envoi > 0}>
        {envoi ? `Envoi de ${envoi} photo${envoi > 1 ? 's' : ''}…` : '📷 Ajouter des photos des colis'}
      </button>
      <input
        ref={refPhoto}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const f = [...(e.target.files || [])];
          e.target.value = '';
          if (f.length) ajouterPhotos(f);
        }}
      />

      <div className="bloc" style={{ margin: '10px 0' }}>
        <div className="lab" style={{ marginTop: 0 }}>
          {b.solde ? 'Transporteur payé en totalité ✓' : 'Paiement du transporteur'}
        </div>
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
              <td style={{ textAlign: 'left' }}>Prix du transport</td>
              <td>{b.prixRmb != null ? yuan(b.prixRmb) : '—'}</td>
              <td>{b.prixEur != null ? euro(b.prixEur) : '—'}</td>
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

      <div className="lab">Versements au transporteur ({t.versements.length})</div>
      {!t.versements.length && <div className="aide">Aucun versement pour l’instant.</div>}
      <div className="liste" style={{ gap: 6 }}>
        {t.versements.map((v, i) =>
          edite?.id === v.id ? (
            <ModifierVersement key={v.id} v={v} onFini={() => setEdite(null)} onChange={onChange} />
          ) : (
            <div key={v.id} className="carte" style={{ alignItems: 'center' }}>
              <div className="corps">
                <div className="titre" style={{ fontSize: 15 }}>
                  {i + 1}. {dateFr(v.date)}
                  {v.note ? ` · ${v.note}` : ''}
                </div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{[v.montant_rmb != null ? yuan(v.montant_rmb) : null, v.montant_eur != null ? euro(v.montant_eur) : null].filter(Boolean).join(' · ')}</div>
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
        <div className="lab">Ajouter un versement au transporteur</div>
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
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. virement, espèces…" />
        </Champ>
        {erreur && <div className="bandeau erreur">{erreur}</div>}
        <div className="deux">
          {!b.solde && (b.prixRmb != null || b.prixEur != null) && (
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
        <button type="button" className="btn" onClick={() => onCalculateur(t)}>
          Modifier l’expédition
        </button>
        <button type="button" className="btn" onClick={() => onDupliquer(t)}>
          Dupliquer
        </button>
      </div>
      {!t.config && (
        <div className="bandeau" style={{ marginTop: 8 }}>
          Ancien calcul (prix au kg × poids réel). Appuie sur « Modifier l’expédition » pour le refaire avec le poids facturable du transporteur.
        </div>
      )}
      <button type="button" className="btn btn-danger" style={{ width: '100%', marginTop: 8 }} onClick={supprimer}>
        Supprimer l’expédition
      </button>
      {photo != null && <PhotoGrande chemins={(t.photos || []).map(urlPhoto)} depart={photo} onFermer={() => setPhoto(null)} />}
    </Feuille>
  );
}

// Expédition du calculateur : estimation gardée (tarifs du jour), coût réellement facturé, écart et factures
function EstimationEnregistree({ t, b, onChange }) {
  const r = b.r;
  const devise = t.config?.devise || 'CNY';
  const [reelR, setReelR] = useState(txt(t.cout_reel_rmb));
  const [reelE, setReelE] = useState(txt(t.cout_reel_eur));
  const [occupe, setOccupe] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const refFacture = useRef(null);
  const estR = r.totalRmb ?? n2(t.cout_estime_rmb);
  const estE = r.totalEur ?? n2(t.cout_estime_eur);
  const ecartR = n2(t.cout_reel_rmb) != null && estR != null ? n2(t.cout_reel_rmb) - estR : null;
  const ecartE = n2(t.cout_reel_eur) != null && estE != null ? n2(t.cout_reel_eur) - estE : null;
  const change = txt(t.cout_reel_rmb) !== reelR || txt(t.cout_reel_eur) !== reelE;
  async function enregistrerReel() {
    setOccupe(true);
    const { error } = await supabase.from('transports').update({ cout_reel_rmb: n2(reelR), cout_reel_eur: n2(reelE) }).eq('id', t.id);
    setOccupe(false);
    if (error) return window.alert(`Enregistrement impossible : ${error.message}`);
    onChange();
  }
  async function ajouterFactures(fichiers) {
    setEnvoi(true);
    const ajout = [];
    for (const f of fichiers) {
      const ext = (f.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '') || 'pdf';
      const chemin = `transports/factures/${new Date().toISOString().slice(0, 7)}/${uid()}.${ext}`;
      const { error } = await supabase.storage.from('photos').upload(chemin, f, { contentType: f.type || 'application/octet-stream' });
      if (error) {
        setEnvoi(false);
        return window.alert(`Facture non envoyée : ${error.message}`);
      }
      ajout.push({ chemin, nom: f.name, type: f.type || '', ajoute_le: new Date().toISOString() });
    }
    const { error } = await supabase.from('transports').update({ factures: [...(t.factures || []), ...ajout] }).eq('id', t.id);
    setEnvoi(false);
    if (error) return window.alert(`Enregistrement impossible : ${error.message}`);
    onChange();
  }
  async function retirerFacture(fa) {
    if (!window.confirm(`Retirer la facture « ${fa.nom} » ?`)) return;
    const { error } = await supabase.from('transports').update({ factures: (t.factures || []).filter((x) => x.chemin !== fa.chemin) }).eq('id', t.id);
    if (error) return window.alert(`Impossible : ${error.message}`);
    onChange();
  }
  const ligne = (lab, val, fort) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '3px 0', fontWeight: fort ? 800 : 500, fontSize: fort ? 16 : 14 }}>
      <span>{lab}</span>
      <span style={{ textAlign: 'right' }}>{val}</span>
    </div>
  );
  const enD = (v) => (v == null ? '—' : devise === 'EUR' ? euro(v) : yuan(v));
  return (
    <div className="bloc" style={{ margin: '10px 0' }}>
      <div className="lab" style={{ marginTop: 0 }}>
        Calcul du transport (estimation avec les tarifs gardés{t.calcul?.calcule_le ? ` du ${new Date(t.calcul.calcule_le).toLocaleDateString('fr-FR')}` : ''})
      </div>
      {r.alertes.map((a) => (
        <div key={a} className="bandeau" style={{ margin: '0 0 6px', fontSize: 13 }}>
          ⚠️ {a}
        </div>
      ))}
      {ligne('Caisses · phares', `${fmt(r.nbCaisses, 0)} · ${fmt(r.phares, 0)}${r.nbMarch ? ` · +${fmt(r.nbMarch, 0)} pièces` : ''}`)}
      {ligne('Poids réel · volumétrique', `${kg(Math.round(r.preel * 100) / 100)} · ${kg(Math.round(r.pvol * 100) / 100)}`)}
      {ligne('Volume', m3(r.vol))}
      {ligne(r.unite === 'm³' ? 'Volume facturable' : 'Poids facturable', r.unite === 'm³' ? m3(r.facturable) : kg(r.facturable), true)}
      {r.reserve != null && ligne('Réserve de poids', kg(Math.round(r.reserve * 100) / 100))}
      {r.prix != null && ligne('Tarif', `${fmt(r.prix)} ${devise === 'EUR' ? '€' : '¥'}/${r.unite}`)}
      {ligne('Fret', enD(r.fret))}
      {r.lignesFrais.map((f) => ligne(f.libelle, enD(f.montant)))}
      {ligne('Coût estimé', `${estR != null ? yuan(estR) : '—'} · ${estE != null ? euro(estE) : '—'}`, true)}
      {r.parPhare != null && ligne('Coût moyen par phare (estimé)', `${yuan(r.parPhareRmb ?? 0)}${r.parPhareEur != null ? ` · ${euro(r.parPhareEur)}` : ''}`, true)}
      {n2(t.taux) && <div className="aide" style={{ margin: '2px 0 0' }}>Taux utilisé : 1 € = {fmt(n2(t.taux), 4)} ¥</div>}

      <div className="lab">Coût réellement facturé (facture du transporteur)</div>
      <DeuxMontants
        rmb={reelR}
        eur={reelE}
        onChange={(x, y) => {
          setReelR(x);
          setReelE(y);
        }}
      />
      {change && (
        <button type="button" className="btn btn-rouge btn-plein" onClick={enregistrerReel} disabled={occupe}>
          {occupe ? 'Enregistrement…' : 'Enregistrer le coût facturé'}
        </button>
      )}
      {(ecartR != null || ecartE != null) && (
        <div style={{ fontWeight: 800, marginTop: 6, color: (ecartR ?? ecartE) > 0.5 ? '#c92a2a' : '#2b8a3e' }}>
          Écart facture − estimation : {[ecartR != null ? `${ecartR > 0 ? '+' : ''}${yuan(ecartR)}` : null, ecartE != null ? `${ecartE > 0 ? '+' : ''}${euro(ecartE)}` : null].filter(Boolean).join(' · ')}
        </div>
      )}
      {b.reel && r.phares > 0 && b.prixRmb != null && (
        <div className="aide" style={{ margin: '4px 0 0' }}>
          Coût réel par phare : {yuan((b.prixRmb - r.partMarch * (devise === 'EUR' && n2(t.taux) ? n2(t.taux) : 1)) / r.phares)}
          {b.prixEur != null ? ` · ${euro((b.prixEur - (devise === 'EUR' ? r.partMarch : n2(t.taux) ? r.partMarch / n2(t.taux) : 0)) / r.phares)}` : ''}
        </div>
      )}

      <div className="lab">Facture du transporteur ({(t.factures || []).length})</div>
      {(t.factures || []).map((fa) => (
        <div key={fa.chemin} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
          <a href={urlPhoto(fa.chemin)} target="_blank" rel="noreferrer" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            📄 {fa.nom}
          </a>
          <button type="button" className="btn btn-danger" style={{ padding: '0 10px', height: 32, fontSize: 13 }} onClick={() => retirerFacture(fa)}>
            Retirer
          </button>
        </div>
      ))}
      <button type="button" className="btn" style={{ width: '100%' }} onClick={() => refFacture.current?.click()} disabled={envoi}>
        {envoi ? 'Envoi…' : '📎 Joindre la facture (PDF ou photo)'}
      </button>
      <input
        ref={refFacture}
        type="file"
        accept="application/pdf,image/*"
        multiple
        hidden
        onChange={(e) => {
          const f = [...(e.target.files || [])];
          e.target.value = '';
          if (f.length) ajouterFactures(f);
        }}
      />
    </div>
  );
}

function ModifierVersement({ v, onFini, onChange }) {
  const [date, setDate] = useState(v.date);
  const [rmb, setRmb] = useState(txt(v.montant_rmb));
  const [eur, setEur] = useState(txt(v.montant_eur));
  const [note, setNote] = useState(v.note || '');
  const [occupe, setOccupe] = useState(false);
  async function enregistrer() {
    if (n2(rmb) == null && n2(eur) == null) return window.alert('Il faut au moins un montant (¥ ou €). Pour enlever ce versement, utilise « Supprimer ».');
    setOccupe(true);
    const { error } = await supabase.from('transport_versements').update({ date, montant_rmb: n2(rmb), montant_eur: n2(eur), note: note.trim() || null }).eq('id', v.id);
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
          <input inputMode="decimal" value={rmb} onChange={(e) => setRmb(e.target.value)} />
        </Champ>
        <Champ label="Montant en €">
          <input inputMode="decimal" value={eur} onChange={(e) => setEur(e.target.value)} />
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
