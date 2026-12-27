import { useEffect, useMemo, useState } from 'react';
import { srcPhoto, useDonnees } from '../lib/donnees.jsx';
import { supabase } from '../lib/supabase.js';
import { libelleCote, margeMarche, niveauMarge, nombre, normaliser, qte, refListe } from '../lib/outils.js';
import { DeuxMontants, FicheCommande } from './Acomptes.jsx';
import { changesEnCache, notreTaux, tauxEnCache } from '../lib/taux.js';
import { rechargerApresMiseAJour } from '../lib/miseAJour.js';
import Corbeille from '../composants/Corbeille.jsx';
import ImportPdfPhares from '../composants/ImportPdfPhares.jsx';
import { BarreFiltres, Champ, ChampRefs, Feuille, Interrupteur, Segments, Vide, Vignette, useFiltres } from '../composants/ui.jsx';
import FichePhare, { CartePhare } from './FichePhare.jsx';

// Range les phares par marque, modèle, années et éclairage, puis le gauche juste avant le droit du même modèle.
// Si un même modèle est présent plusieurs fois, on garde les paires : gauche, droit, gauche, droit…
const rangCote = (c) => (/gauche|conducteur/i.test(c || '') ? 0 : /droit|passager/i.test(c || '') ? 1 : 2);
const cmpTexte = (a, b) => (a || '').localeCompare(b || '', 'fr', { numeric: true, sensitivity: 'base' });
export function trierParModele(liste) {
  const cleModele = (p) => [p.marque, p.modele, p.annees, p.type_eclairage].map((x) => (x || '').trim().toLowerCase()).join('|');
  // Rang d'apparition de chaque phare parmi ceux du même modèle et du même côté (ordre d'ajout)
  const parAjout = [...liste].sort((a, b) => cmpTexte(a.created_at, b.created_at) || cmpTexte(String(a.id), String(b.id)));
  const compteur = new Map();
  const rang = new Map();
  for (const p of parAjout) {
    const k = `${cleModele(p)}#${rangCote(p.cote)}`;
    const n = compteur.get(k) || 0;
    rang.set(p.id, n);
    compteur.set(k, n + 1);
  }
  return [...liste].sort(
    (a, b) =>
      cmpTexte(a.marque, b.marque) ||
      cmpTexte(a.modele, b.modele) ||
      cmpTexte(a.annees, b.annees) ||
      cmpTexte(a.type_eclairage, b.type_eclairage) ||
      rang.get(a.id) - rang.get(b.id) ||
      rangCote(a.cote) - rangCote(b.cote)
  );
}

export default function Base({ mode }) {
  const d = useDonnees();
  // L'admin gère tout ; le collègue en Chine gère Base Chine, Base 2 et Commande phare
  const admin = d.profil?.role === 'admin' || (d.profil?.role === 'chine' && mode !== 'non_compatibles');
  // Base Chine = seulement les phares à acheter en Chine (pas les phares du site)
  // Base Chine = la 1re liste ; Base 2 = la nouvelle liste (hors phares déjà transférés en commande)
  const phares = useMemo(() => {
    let l;
    if (mode === 'non_compatibles') l = d.phares.filter((p) => p.non_compatible);
    // Base 2 garde toujours tous ses phares, même ceux transférés dans Commande phare
    else if (mode === 'base2') l = d.phares.filter((p) => p.base2);
    // Commande phare : phares transférés depuis Base 2 ou depuis Base Chine (jamais ceux du site)
    else if (mode === 'commande') l = d.phares.filter((p) => p.en_commande && (p.base2 || p.chine !== false));
    else l = d.phares.filter((p) => p.chine !== false && !p.base2);
    return trierParModele(l);
  }, [d.phares, mode]);
  const cochable = admin && ['base', 'base2', 'commande'].includes(mode);
  const filtre = useFiltres(phares);
  const [fiche, setFiche] = useState(null);
  const [coller, setColler] = useState(false);
  const [importPdf, setImportPdf] = useState(false);
  const [selection, setSelection] = useState(new Set());
  const [limite, setLimite] = useState(80);
  const [partage, setPartage] = useState('');
  const [pret, setPret] = useState(null); // liste ou PDF préparé, en attente de l'appui sur « Envoyer »
  const [avecRef, setAvecRef] = useState(true);
  // Listes envoyées (WhatsApp, WeChat, PDF) : gardées pour retrouver les phares choisis
  const [historique, setHistorique] = useState(false);
  const [listes, setListes] = useState(null);
  const peutEnvoyer = ['admin', 'chine'].includes(d.profil?.role);
  const voitListes = ['admin', 'chine', 'lecteur'].includes(d.profil?.role);
  async function chargerListes() {
    const { data } = await supabase.from('listes_commande').select('*').eq('categorie', 'phares').order('cree_le', { ascending: false }).limit(200);
    if (data) setListes(data);
  }
  useEffect(() => {
    if (mode === 'commande' && voitListes) chargerListes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, voitListes]);
  async function enregistrerListe(envoi, type, ref) {
    if (!peutEnvoyer || !envoi.length) return;
    const copie = envoi.map((p) => copiePhare(p));
    // Enregistrée AVANT d'ouvrir WhatsApp : une fois l'appli en arrière-plan, l'iPhone coupe le réseau (« Load failed »).
    // 3 essais si la connexion flanche.
    let derniere = null;
    for (const attente of [0, 1500, 4000]) {
      if (attente) await new Promise((ok) => setTimeout(ok, attente));
      const { data, error } = await supabase.from('listes_commande').insert({ type, avec_ref: ref, phares: copie }).select().single();
      if (!error) {
        setListes((l) => [data, ...(l || [])]);
        return data;
      }
      derniere = error;
    }
    window.alert(`La liste n'a pas pu être enregistrée dans l'historique (connexion ?) : ${derniere?.message || derniere}`);
    return null;
  }
  // Patron : « 🆕 Nouvelle commande » = toutes les quantités de Commande phare remises à 0.
  // La commande d'avant reste dans Listes envoyées / Commande 2 ; Moussa est prévenu.
  const estPatron = d.profil?.role === 'admin' && !!d.profil?.est_patron;
  const [remiseZero, setRemiseZero] = useState(false);
  async function nouvelleCommande() {
    const enCours = phares.filter((p) => qte(p) > 0);
    if (!enCours.length) return window.alert('Toutes les quantités sont déjà à 0 : tu peux commencer la nouvelle commande.');
    const derniere = (listes || []).find((x) => !x.supprimee_le);
    const dansListe = new Map((derniere?.phares || []).map((x) => [x.id, Number(x.qte) || 0]));
    const pasEnvoyes = enCours.filter((p) => dansListe.get(p.id) !== qte(p));
    const nomListe = derniere ? refListe(derniere.numero) : '';
    if (pasEnvoyes.length) {
      const msg = derniere
        ? `⚠️ Attention : ${pasEnvoyes.length} phare${pasEnvoyes.length > 1 ? 's ne sont pas' : ' n’est pas'} pareil${pasEnvoyes.length > 1 ? 's' : ''} que dans la dernière liste envoyée (${nomListe}).\n\nSi tu remets à 0 sans envoyer la liste avant, ces quantités seront perdues.\n\nContinuer quand même ?`
        : '⚠️ Attention : aucune liste n’a été envoyée. Si tu remets à 0, les quantités actuelles seront perdues.\n\nContinuer quand même ?';
      if (!window.confirm(msg)) return;
    }
    if (!window.confirm(`🆕 Nouvelle commande\n\nRemettre à 0 la quantité de ${enCours.length} phare${enCours.length > 1 ? 's' : ''} dans Commande phare ?\n\nLes phares restent dans la liste. ${nomListe ? `La commande d’avant reste dans Listes envoyées (${nomListe}) et dans Commande 2.` : ''}`)) return;
    setRemiseZero(true);
    try {
      await d.majPhares(enCours.map((p) => p.id), { quantite: 0 });
      const { error } = await supabase.rpc('signaler_nouvelle_commande', { p_nb: enCours.length, p_derniere: nomListe || null });
      if (error) console.warn('Moussa non prévenu', error);
      window.alert(`C’est fait : ${enCours.length} phare${enCours.length > 1 ? 's remis' : ' remis'} à 0. Tu peux mettre les quantités de la nouvelle commande.`);
    } finally {
      setRemiseZero(false);
    }
  }
  // Liste préparée mais pas envoyée (fermée ou partage annulé) : on la retire de l'historique
  async function annulerListe(id) {
    if (!id) return;
    setListes((l) => (l || []).filter((x) => x.id !== id));
    await supabase.from('listes_commande').delete().eq('id', id);
  }
  // Prix dans le PDF : seulement pour le patron, désactivé par défaut (la commande fournisseur part sans prix)
  const [avecPrix, setAvecPrix] = useState(false);
  // PDF avec prix : acomptes de l'onglet Acomptes (choix de la commande, gardé sur l'appareil)
  const [commandesAcompte, setCommandesAcompte] = useState(null);
  const [acompteId, setAcompteIdBrut] = useState(() => {
    try {
      return localStorage.getItem('commande-acompte-pdf') || '';
    } catch {
      return '';
    }
  });
  const setAcompteId = (v) => {
    setAcompteIdBrut(v);
    try {
      localStorage.setItem('commande-acompte-pdf', v);
    } catch {
      /* rien */
    }
  };
  useEffect(() => {
    if (!avecPrix || commandesAcompte) return;
    supabase
      .from('commandes_fournisseur')
      .select('id, titre, fournisseur_nom, liste_id, cree_le, liste:listes_commande(numero), versements:versements_fournisseur(date, montant_rmb, montant_eur, note, cree_le)')
      .order('cree_le', { ascending: false })
      .then(({ data }) => {
        const l = data || [];
        setCommandesAcompte(l);
        // Par défaut : la commande la plus récente (si aucun choix gardé, ou choix disparu)
        setAcompteIdBrut((id) => (id === 'aucun' || l.some((c) => c.id === id) ? id : l[0]?.id || ''));
      });
  }, [avecPrix, commandesAcompte]);
  const acomptePdf = () => {
    if (!avecPrix || acompteId === 'aucun') return null;
    const c = (commandesAcompte || []).find((x) => x.id === acompteId);
    return c ? { versements: c.versements || [] } : null;
  };
  // Total de la liste en ¥ et en € (patron) — le choix reste mémorisé sur l'appareil
  const [prixTotal, setPrixTotalBrut] = useState(() => {
    try {
      return localStorage.getItem('commande-prix-total') === '1';
    } catch {
      return false;
    }
  });
  const setPrixTotal = (v) => {
    setPrixTotalBrut(v);
    try {
      localStorage.setItem('commande-prix-total', v ? '1' : '0');
    } catch {
      /* rien */
    }
  };
  // Commande phare : le collègue en Chine (Moussa) a les mêmes droits que le patron sur la liste
  // (prix dans le PDF, prix total, totaux et acomptes des listes envoyées) ; jamais le nom du fournisseur
  const voitPrix = d.profil?.role === 'admin' || (d.profil?.role === 'chine' && mode === 'commande');
  const voitTotaux = voitPrix;

  const basculer = (id) =>
    setSelection((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  // Commande phare (patron seulement) : filtre et tri par marge marché
  const [filtreMarge, setFiltreMarge] = useState('toutes');
  const [triMarge, setTriMarge] = useState(false);
  const voitMarge = ['admin', 'chine'].includes(d.profil?.role) && mode === 'commande';
  const frais = d.reglages?.frais_arrivee ?? 15;
  // Commande phare (patron et Moussa) : retrouver vite les phares sans prix d'achat
  const [filtrePrix, setFiltrePrix] = useState('tous');
  const etatPrix = (p) => {
    const pv = d.prive?.[p.id];
    if (pv?.prix_achat != null || pv?.prix_achat_rmb != null) return 'ok';
    return pv?.prix_achat_variantes ? 'plusieurs' : 'sans';
  };
  const comptePrix = useMemo(() => {
    const c = { sans: 0, plusieurs: 0 };
    if (mode === 'commande' && voitPrix) for (const p of filtre.filtres) if (etatPrix(p) !== 'ok') c[etatPrix(p)] += 1;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, voitPrix, filtre.filtres, d.prive]);
  const liste = useMemo(() => {
    let l = filtre.filtres;
    if (mode === 'commande' && voitPrix && filtrePrix !== 'tous') l = l.filter((p) => etatPrix(p) === filtrePrix);
    if (!voitMarge) return l;
    const m = (p) => margeMarche(d.prive[p.id], frais);
    if (filtreMarge !== 'toutes') l = l.filter((p) => (niveauMarge(m(p)) || 'aucune') === filtreMarge);
    if (triMarge) l = [...l].sort((a, b) => (m(b) ?? -9) - (m(a) ?? -9));
    return l;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voitMarge, filtre.filtres, filtreMarge, triMarge, d.prive, frais, filtrePrix, mode, voitPrix]);
  // Affichage seulement (l'ordre envoyé au fournisseur ne change pas) : en Commande phare, les phares
  // sans prix d'achat en tête, puis tous les autres (ordre par modèle gardé)
  const affichage = useMemo(() => {
    if (mode !== 'commande' || !voitPrix || triMarge) return liste;
    // seulement les phares vraiment commandés (quantité 1 ou plus) sans prix
    const sans = (p) => (etatPrix(p) === 'sans' && qte(p) > 0 ? 0 : 1);
    return liste.map((p, i) => [p, i]).sort((a, b) => sans(a[0]) - sans(b[0]) || a[1] - b[1]).map((x) => x[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liste, mode, voitPrix, triMarge, d.prive]);
  const visibles = affichage.slice(0, limite);
  // Envoi : les phares cochés s'il y en a, sinon toute la liste affichée
  // Les phares à quantité 0 restent dans la liste mais ne partent ni chez le fournisseur ni dans le PDF
  const aEnvoyer = (selection.size ? liste.filter((p) => selection.has(p.id)) : liste).filter((p) => mode !== 'commande' || qte(p) > 0);

  return (
    <>
      <BarreFiltres {...filtre} />
      <main>
        {mode === 'non_compatibles' && (
          <div className="bandeau">Phares qui ne vont pas sur le véhicule annoncé, ou à ne plus commander. Note la raison dans chaque fiche.</div>
        )}
        {mode === 'commande' ? (
          <>
          {phares.length > 0 && (
            <div className="ligne-r" style={{ marginBottom: 8 }}>
              <span>
                Mettre les références dans la liste
                <small>{avecRef ? 'Les références partent avec la liste et le PDF' : 'Liste et PDF envoyés sans aucune référence'}</small>
              </span>
              <Interrupteur actif={avecRef} label="Mettre les références dans la liste envoyée" onChange={setAvecRef} />
            </div>
          )}
          {voitListes && (
            <button type="button" className="btn btn-plein" style={{ marginBottom: 10 }} onClick={() => {
                chargerListes();
                setHistorique(true);
              }}
            >
              🗂️ Listes envoyées{listes ? ` (${listes.filter((x) => !x.supprimee_le).length})` : ''}
            </button>
          )}
          {mode === 'commande' && estPatron && phares.length > 0 && (
            <button type="button" className="btn" style={{ marginBottom: 10 }} disabled={remiseZero} onClick={nouvelleCommande}>
              {remiseZero ? '…' : '🆕 Nouvelle commande : tout remettre à 0'}
            </button>
          )}
          {phares.length > 0 && voitPrix && (
            <div className="ligne-r" style={{ marginBottom: 8 }}>
              <span>
                Mettre les prix dans le PDF
                <small>{avecPrix ? 'PDF avec prix : pour toi, ne pas l\'envoyer au fournisseur' : 'PDF sans prix (commande fournisseur)'}</small>
              </span>
              <Interrupteur actif={avecPrix} label="Mettre les prix d'achat dans le PDF" onChange={setAvecPrix} />
            </div>
          )}
          {phares.length > 0 && voitPrix && avecPrix && commandesAcompte?.length > 0 && (
            <Champ label="Acomptes à mettre dans le PDF avec prix (onglet Acomptes)">
              <select value={acompteId} onChange={(e) => setAcompteId(e.target.value)}>
                <option value="aucun">Aucun acompte</option>
                {commandesAcompte.map((c) => {
                  const paye = (c.versements || []).reduce((n, v) => n + (Number(v.montant_rmb) || 0), 0);
                  return (
                    <option key={c.id} value={c.id}>
                      {[estPatron ? c.fournisseur_nom : null, c.titre, c.liste ? `Réf. ${refListe(c.liste.numero)}` : null].filter(Boolean).join(' · ') || 'Commande'} · {(c.versements || []).length} acompte
                      {(c.versements || []).length > 1 ? 's' : ''} · {new Intl.NumberFormat('fr-FR').format(paye)} ¥
                    </option>
                  );
                })}
              </select>
            </Champ>
          )}
          {phares.length > 0 && voitPrix && (
            <div className="ligne-r" style={{ marginBottom: 8 }}>
              <span>
                Prix total en ¥ et en €
                <small>{prixTotal ? 'Total affiché ci-dessous et ajouté à la liste et au PDF envoyés' : 'Total caché, pas envoyé'}</small>
              </span>
              <Interrupteur actif={prixTotal} label="Afficher le prix total en yuans et en euros" onChange={setPrixTotal} />
            </div>
          )}
          {phares.length > 0 && voitPrix && (
            <div className="bloc" style={{ marginBottom: 10 }}>
              <div className="lab">Prix d’achat</div>
              <Segments
                petit
                valeur={filtrePrix}
                onChange={setFiltrePrix}
                options={[
                  ['tous', 'Tous'],
                  ['sans', `🚫 Sans prix (${comptePrix.sans})`],
                  ['plusieurs', `⚠️ Plusieurs prix (${comptePrix.plusieurs})`]
                ]}
              />
              {filtrePrix !== 'tous' && (
                <div className="aide" style={{ margin: '6px 0 0' }}>
                  Seuls ces phares sont affichés. Appuie sur « 💴 Ajouter un prix » sous chaque phare, puis reviens sur « Tous ».
                </div>
              )}
            </div>
          )}
          {phares.length > 0 && voitPrix && prixTotal && <BlocTotal t={totalPrix(aEnvoyer, d.prive)} selection={selection.size > 0} />}
          {phares.length > 0 && voitMarge && (
            <div className="bloc" style={{ marginBottom: 10 }}>
              <div className="lab">Marge marché (visible seulement par toi)</div>
              <Segments
                petit
                valeur={filtreMarge}
                onChange={setFiltreMarge}
                options={[['toutes', 'Toutes'], ['vert', '🟢 80 %+'], ['orange', '🟠 50-80 %'], ['rouge', '🔴 < 50 %'], ['aucune', 'Sans prix']]}
              />
              <div className="ligne-r" style={{ marginTop: 8 }}>
                <span>Trier par marge (la plus forte en premier)</span>
                <Interrupteur actif={triMarge} label="Trier par marge" onChange={setTriMarge} />
              </div>
            </div>
          )}
          {phares.length > 0 && (
            <div className="deux" style={{ marginBottom: 10 }}>
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  const envoi = aEnvoyer;
                  const tot = voitPrix && prixTotal ? totalPrix(envoi, d.prive) : null;
                  setPartage('Enregistrement…');
                  const l = await enregistrerListe(envoi, 'liste', avecRef);
                  const pret = await partagerListe(envoi, setPartage, avecRef, tot, refListe(l?.numero));
                  if (pret) setPret({ ...pret, envoi, type: 'liste', ref: avecRef, idListe: l?.id, refListe: refListe(l?.numero) });
                  else annulerListe(l?.id);
                }}
                disabled={!!partage}
              >
                {partage || (selection.size ? `Envoyer la sélection (${aEnvoyer.length})` : 'Envoyer toute la liste')}
              </button>
              <button
                type="button"
                className="btn btn-noir"
                onClick={async () => {
                  const envoi = aEnvoyer;
                  const tot = voitPrix && prixTotal ? totalPrix(envoi, d.prive) : null;
                  setPartage('Enregistrement…');
                  const l = await enregistrerListe(envoi, 'pdf', avecRef);
                  const pret = await listePdf(envoi, setPartage, avecRef, voitPrix && avecPrix ? d.prive : null, tot, refListe(l?.numero), voitPrix ? acomptePdf() : null);
                  if (pret) setPret({ ...pret, envoi, type: 'pdf', ref: avecRef, idListe: l?.id, refListe: refListe(l?.numero) });
                  else annulerListe(l?.id);
                }}
                disabled={!!partage}
              >
                {selection.size ? `PDF de la sélection (${aEnvoyer.length})` : 'Toute la liste en PDF'}
              </button>
            </div>
          )}
          {phares.length > 0 && (
            <button
              type="button"
              className="btn btn-plein"
              style={{ marginBottom: 10 }}
              onClick={async () => {
                const envoi = aEnvoyer;
                const tot = voitPrix && prixTotal ? totalPrix(envoi, d.prive) : null;
                setPartage('Enregistrement…');
                const l = await enregistrerListe(envoi, 'pdf', avecRef);
                const pret = await listePdfImpression(envoi, setPartage, avecRef, voitPrix && avecPrix ? d.prive : null, tot, refListe(l?.numero), voitPrix ? acomptePdf() : null);
                if (pret) setPret({ ...pret, envoi, type: 'pdf', ref: avecRef, idListe: l?.id, refListe: refListe(l?.numero) });
                else annulerListe(l?.id);
              }}
              disabled={!!partage}
            >
              🖨️ {selection.size ? `PDF à imprimer de la sélection (${aEnvoyer.length})` : 'PDF à imprimer (10 pages max)'}
            </button>
          )}
          <h2 className="groupe">
            {phares.reduce((n, x) => n + qte(x), 0)} phare
            {phares.reduce((n, x) => n + qte(x), 0) > 1 ? 's' : ''} à commander ({phares.length} référence{phares.length > 1 ? 's' : ''})
          </h2>
          {phares.length > 0 && (
            <div className="bloc" style={{ marginBottom: 10 }}>
              <div className="lab">Quantité par marque et par modèle</div>
              {qteParMarque(phares).map((m) => (
                <details key={m.nom} style={{ borderTop: '1px solid var(--bord, #eee)', padding: '6px 0' }}>
                  <summary style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 15 }}>
                    <strong>{m.nom}</strong>
                    <span>
                      <strong>Qté {m.total}</strong>
                      <span style={{ color: 'var(--texte-2)', fontSize: 12 }}> · {m.liste.length} modèle{m.liste.length > 1 ? 's' : ''} ▾</span>
                    </span>
                  </summary>
                  <div style={{ padding: '4px 0 0 10px' }}>
                    {m.liste.map((x) => (
                      <div key={x.nom} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 14, padding: '2px 0' }}>
                        <span>{x.nom}</span>
                        <strong>{x.total}</strong>
                      </div>
                    ))}
                  </div>
                </details>
              ))}
              <div className="aide" style={{ margin: '6px 0 0' }}>Appuie sur une marque pour voir la quantité de chaque modèle.</div>
            </div>
          )}
          </>
        ) : (
          <h2 className="groupe">
            {liste.length} phare{liste.length > 1 ? 's' : ''}
          </h2>
        )}
        {cochable && liste.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', margin: '-4px 0 8px' }}>
            {liste.every((p) => selection.has(p.id)) ? (
              <button type="button" className="petit-bouton neutre" onClick={() => setSelection(new Set())}>
                Tout désélectionner
              </button>
            ) : (
              <button type="button" className="petit-bouton neutre" onClick={() => setSelection(new Set(liste.map((p) => p.id)))}>
                Tout sélectionner ({liste.length})
              </button>
            )}
          </div>
        )}
        <div className="liste">
          {visibles.map((p) => (
            <CartePhare
              key={p.id}
              phare={p}
              onOuvrir={(x) => setFiche({ phare: x })}
              selection={cochable ? selection : null}
              onSelection={cochable ? basculer : null}
              classe={mode === 'commande' && voitPrix && etatPrix(p) === 'sans' && qte(p) > 0 ? 'cadre-sans-prix' : ''}
              extra={
                mode === 'commande' ? (
                  <>
                    <Quantite phare={p} modifiable={admin} />
                    {d.profil?.role === 'chine' && <BoutonPrix phare={p} />}
                  </>
                ) : null
              }
            />
          ))}
        </div>
        {liste.length > limite && (
          <button type="button" className="btn btn-plein" style={{ marginTop: 12 }} onClick={() => setLimite((l) => l + 100)}>
            Voir plus ({liste.length - limite} restants)
          </button>
        )}
        {!liste.length && (
          <Vide
            titre={
              phares.length
                ? 'Aucun phare avec ces filtres'
                : mode === 'non_compatibles'
                ? 'Aucun phare non compatible'
                : mode === 'commande'
                ? 'Aucun phare en commande'
                : 'La base est vide'
            }
            texte={
              admin && !phares.length
                ? mode === 'commande'
                  ? 'Dans Base 2 ou Base Chine, coche les phares à commander puis appuie sur « Transférer dans Commande phare ».'
                  : 'Ajoute tes phares un par un, ou colle une liste depuis ChatGPT ou Excel.'
                : ''
            }
          />
        )}
      </main>
      {admin && (
        <div className="barre">
          <div className="barre-in">
            {selection.size > 0 ? (
              <div className="deux">
                {mode === 'base2' || mode === 'base' ? (
                  <button
                    type="button"
                    className="btn btn-rouge"
                    onClick={async () => {
                      // La quantité se règle ensuite dans Commande phare : on part de 1
                      const nouveaux = phares.filter((p) => selection.has(p.id) && !p.en_commande).map((p) => p.id);
                      if (nouveaux.length) await d.majPhares(nouveaux, { en_commande: true, quantite: 1 });
                      setSelection(new Set());
                    }}
                  >
                    Transférer dans Commande phare ({selection.size})
                  </button>
                ) : mode === 'commande' ? (
                  <button
                    type="button"
                    className="btn btn-rouge"
                    onClick={async () => {
                      await d.majPhares([...selection], { en_commande: false, quantite: 1 });
                      setSelection(new Set());
                    }}
                  >
                    Retirer de la commande ({selection.size})
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-rouge"
                    onClick={async () => {
                      await d.majPhares([...selection], { statut: 'a_commander' });
                      setSelection(new Set());
                    }}
                  >
                    À commander ({selection.size})
                  </button>
                )}
                <button type="button" className="btn" onClick={() => setSelection(new Set())}>
                  Annuler
                </button>
                {mode !== 'commande' && (
                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ gridColumn: '1 / -1' }}
                  onClick={async () => {
                    const n = selection.size;
                    if (!window.confirm(`Supprimer définitivement ${n} phare${n > 1 ? 's' : ''} ? Les photos et les infos de ${n > 1 ? 'ces phares' : 'ce phare'} seront effacées.`)) return;
                    await d.supprimerPhares([...selection]);
                    setSelection(new Set());
                  }}
                >
                  Supprimer ({selection.size})
                </button>
                )}
              </div>
            ) : mode === 'commande' ? (
              <>
                {d.profil?.role === 'admin' && (
                  <button type="button" className="btn" style={{ width: '100%', marginBottom: 6 }} onClick={() => setImportPdf(true)}>
                    📄 Importer un PDF de phares
                  </button>
                )}
                <div className="details" style={{ textAlign: 'center' }}>
                  Coche un phare pour le retirer de la commande (il reste dans Base 2).
                </div>
              </>
            ) : (
              <div className="deux">
                <button
                  type="button"
                  className="btn btn-rouge"
                  onClick={() => setFiche({ initial: mode === 'non_compatibles' ? { non_compatible: true } : mode === 'base2' ? { base2: true, chine: true } : {} })}
                >
                  + Ajouter un phare
                </button>
                <button type="button" className="btn" onClick={() => setColler(true)}>
                  Coller une liste
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {pret && (
        <Feuille
          titre={`${pret.pdf ? 'PDF prêt' : 'Liste prête'}${pret.refListe ? ` · Réf. ${pret.refListe}` : ''}`}
          onFermer={() => {
            if (!pret.envoye) annulerListe(pret.idListe);
            setPret(null);
          }}
          pied={
            <button
              type="button"
              className="btn btn-rouge btn-plein"
              onClick={async () => {
                const p = pret;
                if (await envoyerPret(p)) {
                  if (!p.idListe) enregistrerListe(p.envoi, p.type, p.ref);
                  setPret(null);
                }
              }}
            >
              Envoyer (WhatsApp, WeChat…)
            </button>
          }
        >
          <div className="aide" style={{ marginTop: 0 }}>
            {pret.pdf
              ? `PDF de ${pret.envoi.length} modèle${pret.envoi.length > 1 ? 's' : ''} prêt (${(pret.fichiers[0].size / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo).`
              : `Liste de ${pret.envoi.length} modèle${pret.envoi.length > 1 ? 's' : ''} prête, avec ${pret.fichiers.length} photo${pret.fichiers.length > 1 ? 's' : ''}.`}{' '}
            Appuie sur « Envoyer » pour choisir WhatsApp, WeChat ou une autre appli. La liste sera gardée dans « Listes envoyées ».
          </div>
        </Feuille>
      )}
      {historique && (
        <ListesEnvoyees
          listes={listes || []}
          d={d}
          voitPrix={voitTotaux}
          onFermer={() => setHistorique(false)}
          onChange={setListes}
          onOuvrir={(p) => setFiche({ phare: p })}
          onSelectionner={(ids) => {
            setSelection(new Set(ids));
            setHistorique(false);
          }}
        />
      )}
      {fiche && <FichePhare phare={fiche.phare} initial={fiche.initial} onFermer={() => setFiche(null)} />}
      {importPdf && <ImportPdfPhares onFermer={() => setImportPdf(false)} />}
      {coller && <CollerListe onFermer={() => setColler(false)} nonCompatible={mode === 'non_compatibles'} base2={mode === 'base2'} />}
    </>
  );
}

const COLONNES = ['marque', 'modele', 'annees', 'cote', 'ref_oe', 'ref_fournisseur', 'prix_achat', 'fournisseur'];

function lireCote(v) {
  const t = String(v || '').toLowerCase();
  if (/^g|gauche|left|conducteur/.test(t)) return 'gauche';
  if (/^d|droit|right|passager/.test(t)) return 'droit';
  if (/paire|pair|g\s*\+\s*d/.test(t)) return 'paire';
  return null;
}

function analyser(texte) {
  const lignes = texte
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const res = [];
  for (const l of lignes) {
    const sep = l.includes('\t') ? '\t' : l.includes(';') ? ';' : l.includes('|') ? '|' : ',';
    const c = l.split(sep).map((x) => x.trim().replace(/^"|"$/g, ''));
    if (/^marque$/i.test(c[0])) continue; // ligne de titres
    const o = Object.fromEntries(COLONNES.map((k, i) => [k, c[i] || '']));
    if (!o.marque) continue;
    res.push(o);
  }
  return res;
}

const LIGNE_PETITE = { fontSize: 13, color: 'var(--texte-2)', marginTop: 3 };

const dateFr = (t) =>
  new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(' ', ' à ');
const dateListe = (l) =>
  new Date(l.cree_le).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(' ', ' à ');

// Acompte d'une liste : déjà versé et reste à payer (¥ si le total en ¥ est connu, sinon €)
const fmtN = (n, dec = 2) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(Number(n) || 0);
const yuanTexte = (v) => `${fmtN(v, Number.isInteger(Math.round(Number(v) * 100) / 100) ? 0 : 2)} ¥`;
function resteAcompte(a) {
  if (a.total_rmb != null) return { reste: Number(a.total_rmb) - Number(a.paye_rmb || 0), m: 'rmb' };
  if (a.total_eur != null) return { reste: Number(a.total_eur) - Number(a.paye_eur || 0), m: 'eur' };
  return null;
}
function ligneAcompte(a) {
  const r = resteAcompte(a);
  const verse = r?.m === 'eur' ? `${fmtN(a.paye_eur)} €` : yuanTexte(a.paye_rmb);
  if (!r) return `Versé : ${verse}`;
  if (r.reste <= 0.005) return `✅ Soldée · versé ${verse}`;
  return `Versé ${verse} · reste ${r.m === 'eur' ? `${fmtN(r.reste)} €` : yuanTexte(r.reste)}`;
}

function BlocCommande({ t, nbTotal, a }) {
  const r = a ? resteAcompte(a) : null;
  const ligne = (lab, rmb, eur, fort) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '4px 0', fontWeight: fort ? 800 : 500, fontSize: fort ? 18 : 15 }}>
      <span>{lab}</span>
      <span style={{ textAlign: 'right' }}>{[rmb != null ? yuanTexte(rmb) : null, eur != null ? `${fmtN(eur)} €` : null].filter(Boolean).join(' · ') || '—'}</span>
    </div>
  );
  return (
    <div className="bloc" style={{ margin: '8px 0' }}>
      <div className="lab" style={{ marginTop: 0 }}>
        Quantité totale : {nbTotal} phare{nbTotal > 1 ? 's' : ''}
      </div>
      {a && (a.total_rmb != null || a.total_eur != null)
        ? ligne('Montant total de la commande', a.total_rmb, a.total_eur, true)
        : ligne('Montant total (prix actuels)', t.yuan || null, t.eur || null, true)}
      {a && (a.total_rmb != null || a.total_eur != null) && (t.yuan || t.eur) ? ligne('Aux prix actuels', t.yuan || null, t.eur || null) : null}
      {a ? (
        <>
          {ligne('Acompte versé', Number(a.paye_rmb) || (a.total_rmb != null ? 0 : null), Number(a.paye_eur) || (a.total_eur != null ? 0 : null))}
          {r && (r.reste <= 0.005 ? <div style={{ fontWeight: 800, color: '#2b8a3e', padding: '4px 0' }}>✅ Commande soldée</div> : ligne('Reste à payer', r.m === 'rmb' ? r.reste : null, r.m === 'eur' ? r.reste : null, true))}
          {(a.versements || []).length > 0 && (
            <div className="aide" style={{ marginBottom: 0 }}>
              {a.versements.map((v, i) => (
                <div key={i}>
                  {new Date(`${v.date}T12:00:00`).toLocaleDateString('fr-FR')} : {[v.rmb != null ? yuanTexte(v.rmb) : null, v.eur != null ? `${fmtN(v.eur)} €` : null].filter(Boolean).join(' · ')}
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="aide" style={{ marginBottom: 0 }}>Pas encore d’acompte enregistré pour cette liste.</div>
      )}
      {(t.sansPrix > 0 || t.variantes > 0) && (
        <div className="aide" style={{ marginBottom: 0 }}>
          Pas compté dans les prix actuels : {[t.sansPrix ? pluriel(t.sansPrix, 'sans prix') : null, t.variantes ? pluriel(t.variantes, 'à plusieurs prix') : null].filter(Boolean).join(', ')}.
        </div>
      )}
    </div>
  );
}

function ListesEnvoyees({ listes: toutes, d, voitPrix, onFermer, onChange, onOuvrir, onSelectionner }) {
  const [ouverte, setOuverte] = useState(null);
  // Corbeille : les listes supprimées sont gardées et peuvent être remises
  const listes = useMemo(() => toutes.filter((x) => !x.supprimee_le), [toutes]);
  const corbeille = useMemo(() => toutes.filter((x) => x.supprimee_le).sort((a, b) => b.supprimee_le.localeCompare(a.supprimee_le)), [toutes]);
  const [voirCorbeille, setVoirCorbeille] = useState(false);
  const [choix, setChoix] = useState(null); // null = pas en mode sélection, sinon Set des listes cochées
  const peutSupprimer = ['admin', 'chine'].includes(d.profil?.role);
  async function mettreALaCorbeille(ids) {
    const maj = { supprimee_le: new Date().toISOString(), supprimee_par: d.profil?.id || null };
    const { error } = await supabase.from('listes_commande').update(maj).in('id', ids);
    if (error) return window.alert(`Suppression impossible : ${error.message}`);
    onChange(toutes.map((x) => (ids.includes(x.id) ? { ...x, ...maj } : x)));
  }
  async function remettre(x) {
    const { error } = await supabase.from('listes_commande').update({ supprimee_le: null, supprimee_par: null }).eq('id', x.id);
    if (error) return window.alert(`Impossible de remettre la liste : ${error.message}`);
    onChange(toutes.map((y) => (y.id === x.id ? { ...y, supprimee_le: null, supprimee_par: null } : y)));
  }
  async function effacer(x) {
    if (!window.confirm(`Effacer pour de bon la liste ${x.numero ? `Réf. ${refListe(x.numero)}` : ''} ? Elle ne pourra plus être remise.`)) return;
    const { error } = await supabase.from('listes_commande').delete().eq('id', x.id);
    if (error) return window.alert(`Effacement impossible : ${error.message}`);
    onChange(toutes.filter((y) => y.id !== x.id));
  }
  const role = d.profil?.role;
  const parId = useMemo(() => Object.fromEntries(d.phares.map((p) => [p.id, p])), [d.phares]);
  const nomEquipe = useMemo(() => Object.fromEntries((d.equipe || []).map((e) => [e.id, e.nom])), [d.equipe]);
  const nbPhares = (l) => (l.phares || []).reduce((n, x) => n + (Number(x.qte) || 0), 0);
  // Prix d'un phare dans une liste : le prix mis à la main dans cette liste, sinon le prix de la base
  const prixListe = (x) =>
    x.prix_rmb != null || x.prix_eur != null ? { prix_achat_rmb: x.prix_rmb ?? null, prix_achat: x.prix_eur ?? null, propre: true } : d.prive?.[x.id] || null;
  const total = (l) =>
    totalPrix(
      (l.phares || []).map((x, i) => ({ id: `${x.id}#${i}`, quantite: x.qte })),
      Object.fromEntries((l.phares || []).map((x, i) => [`${x.id}#${i}`, prixListe(x)]))
    );
  const [prixEdite, setPrixEdite] = useState(null); // index du phare dont on change le prix dans la liste ouverte
  const [refEditee, setRefEditee] = useState(null); // index du phare dont on change les références
  const nb = (n, dec) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(n);
  const prixTexte = (t) => `${nb(t.yuan, Number.isInteger(t.yuan) ? 0 : 2)} ¥ · ${nb(t.eur, 2)} €`;

  const l = ouverte ? listes.find((x) => x.id === ouverte) : null;
  // Acomptes : le patron et Moussa (rôle chine)
  const patron = (role === 'admin' && !!d.profil?.est_patron) || role === 'chine';
  const [acomptes, setAcomptes] = useState(null); // commandes (onglet Acomptes) reliées à la liste ouverte
  const [paiements, setPaiements] = useState({}); // liste_id → { total_rmb, total_eur, paye_rmb, paye_eur, versements }
  useEffect(() => {
    if (!voitPrix) return;
    supabase.rpc('acomptes_listes').then(({ data }) => setPaiements(Object.fromEntries((data || []).map((x) => [x.liste_id, x]))));
  }, [voitPrix, listes.length]);
  const [creer, setCreer] = useState(false);
  const [edition, setEdition] = useState(false);
  // Renvoyer une liste déjà enregistrée (même numéro FB) en PDF par WhatsApp / WeChat
  const [renvoi, setRenvoi] = useState(null);
  const [etatRenvoi, setEtatRenvoi] = useState('');
  useEffect(() => {
    setRenvoi(null);
    setEtatRenvoi('');
    setEdition(false);
    setPrixEdite(null);
    setRefEditee(null);
    setAcomptes(null);
    if (!patron || !ouverte) return;
    supabase
      .from('commandes_fournisseur')
      .select('id, fournisseur_nom, titre')
      .eq('liste_id', ouverte)
      .then(({ data }) => setAcomptes(data || []));
  }, [patron, ouverte]);
  if (l && creer) {
    const t = total(l);
    return (
      <FicheCommande
        initial={{ liste_id: l.id, titre: `Commande Réf. ${refListe(l.numero)}`, total_rmb: t.yuan || null, total_eur: t.eur || null }}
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
  if (l && edition) {
    return (
      <ModifierListe
        l={l}
        d={d}
        onFermer={() => setEdition(false)}
        onEnregistre={(maj) => {
          onChange(toutes.map((x) => (x.id === l.id ? { ...x, ...maj } : x)));
          setEdition(false);
        }}
      />
    );
  }
  if (l) {
    const items = l.phares || [];
    const presents = items.filter((x) => parId[x.id]);
    const enCommande = presents.filter((x) => parId[x.id].en_commande);
    const aRemettre = presents.filter((x) => !parId[x.id].en_commande);
    const peutModifier = role === 'admin' || role === 'chine' || l.par === d.profil?.id;

    async function renommer(nom) {
      const v = nom.trim() || null;
      if (v === (l.nom || null)) return;
      const { error } = await supabase.from('listes_commande').update({ nom: v }).eq('id', l.id);
      if (!error) onChange(toutes.map((x) => (x.id === l.id ? { ...x, nom: v } : x)));
    }
    async function remettre() {
      if (!window.confirm(`Remettre ${aRemettre.length} phare${aRemettre.length > 1 ? 's' : ''} dans Commande phare, avec les quantités de cette liste ?`)) return;
      const parQte = {};
      for (const x of aRemettre) (parQte[x.qte] ||= []).push(x.id);
      for (const [q, ids] of Object.entries(parQte)) await d.majPhares(ids, { en_commande: true, quantite: Number(q) });
      onSelectionner(items.map((x) => x.id));
    }
    async function supprimer() {
      if (!window.confirm('Mettre cette liste à la corbeille ? Tu pourras la remettre si c’est une erreur.')) return;
      await mettreALaCorbeille([l.id]);
      setOuverte(null);
    }
    // Prix changé à la main pour un phare de la liste (et, pour le patron, aussi dans la fiche du phare)
    async function enregistrerPrix(i, rmb, eur, aussiBase) {
      const n = (v) => (v === '' || v == null || Number.isNaN(Number(String(v).replace(',', '.'))) ? null : Math.round(Number(String(v).replace(',', '.')) * 100) / 100);
      const phares = (l.phares || []).map((x, j) => (j === i ? { ...x, prix_rmb: n(rmb), prix_eur: n(eur) } : x));
      const { error } = await supabase.from('listes_commande').update({ phares }).eq('id', l.id);
      if (error) return window.alert(`Prix non enregistré : ${error.message}`);
      onChange(toutes.map((x) => (x.id === l.id ? { ...x, phares } : x)));
      const x = phares[i];
      if (aussiBase && parId[x.id]) {
        try {
          if (d.profil?.role === 'chine')
            await d.majPrixAchat(x.id, { prix_achat_rmb: x.prix_rmb, prix_achat: x.prix_eur, prix_achat_variantes: d.prive?.[x.id]?.prix_achat_variantes || null });
          else await d.enregistrerPhare(parId[x.id], { ...(d.prive?.[x.id] || {}), prix_achat_rmb: x.prix_rmb, prix_achat: x.prix_eur });
        } catch (e) {
          window.alert(`Prix gardé dans la liste, mais pas dans la fiche du phare : ${e.message || e}`);
        }
      }
      setPrixEdite(null);
    }
    // Références changées à la main (une ou plusieurs) pour un phare de la liste
    async function enregistrerRefs(i, refs, aussiBase) {
      const phares = (l.phares || []).map((x, j) => (j === i ? { ...x, ref_oe: refs || null } : x));
      const { error } = await supabase.from('listes_commande').update({ phares }).eq('id', l.id);
      if (error) return window.alert(`Références non enregistrées : ${error.message}`);
      onChange(toutes.map((x) => (x.id === l.id ? { ...x, phares } : x)));
      const x = phares[i];
      const ph = parId[x.id];
      if (aussiBase && ph) {
        try {
          await d.enregistrerPhare({ ...ph, ref_oe: refs || null }, d.prive?.[x.id] || null);
        } catch (e) {
          window.alert(`Références gardées dans la liste, mais pas dans la fiche du phare : ${e.message || e}`);
        }
      }
      setRefEditee(null);
    }
    const tl = voitPrix ? total(l) : null;
    const acompteUnique = acomptes && acomptes.length === 1 ? acomptes[0] : null;
    const ecartAcompte = acompteUnique && paiements[l.id] && tl && Math.abs((Number(paiements[l.id].total_rmb) || 0) - tl.yuan) > 0.5;
    async function majTotalAcompte() {
      if (!window.confirm(`Mettre le total de la commande ${acompteUnique.fournisseur_nom} à ${yuanTexte(tl.yuan)} · ${fmtN(tl.eur)} € (total de la liste) ? Les versements ne changent pas.`)) return;
      const { error } = await supabase
        .from('commandes_fournisseur')
        .update({ total_rmb: Math.round(tl.yuan * 100) / 100, total_eur: Math.round(tl.eur * 100) / 100 })
        .eq('id', acompteUnique.id);
      if (error) return window.alert(`Total de l’acompte non mis à jour : ${error.message}`);
      const { data } = await supabase.rpc('acomptes_listes');
      setPaiements(Object.fromEntries((data || []).map((x) => [x.liste_id, x])));
    }

    return (
      <Feuille
        titre={`${l.numero ? `Réf. ${refListe(l.numero)} · ` : ''}${l.nom || `Liste du ${dateListe(l)}`}`}
        onFermer={() => setOuverte(null)}
        pied={
          <>
            {enCommande.length > 0 && (
              <button type="button" className="btn btn-rouge btn-plein" onClick={() => onSelectionner(enCommande.map((x) => x.id))}>
                Sélectionner ces phares dans Commande phare ({enCommande.length})
              </button>
            )}
            {aRemettre.length > 0 && ['admin', 'chine'].includes(role) && (
              <button type="button" className="btn btn-plein" onClick={remettre}>
                Remettre dans Commande phare ({aRemettre.length})
              </button>
            )}
          </>
        }
      >
        <div className="details">
          {l.type === 'pdf' ? 'PDF' : 'Liste'} envoyée le {dateListe(l)}
          {nomEquipe[l.par] ? ` par ${nomEquipe[l.par]}` : ''} · {nbPhares(l)} phare{nbPhares(l) > 1 ? 's' : ''} ({items.length} modèle{items.length > 1 ? 's' : ''})
          {l.avec_ref ? '' : ' · sans références'}
          {l.modifie_le ? ` · modifiée le ${dateFr(l.modifie_le)}` : ''}
        </div>
        {peutModifier && (
          <button type="button" className="btn btn-noir btn-plein" style={{ margin: '8px 0' }} onClick={() => setEdition(true)}>
            ✏️ Modifier la liste (phares, quantités, réf.)
          </button>
        )}
        {(peutModifier || role === 'lecteur') && !renvoi && (
          <button
            type="button"
            className="btn btn-plein"
            style={{ margin: '0 0 8px' }}
            disabled={!!etatRenvoi}
            onClick={async () => {
              // La liste telle qu'elle a été enregistrée (quantités, réf.), avec les photos actuelles des fiches
              const phs = items.map((x) => {
                const p = parId[x.id] || {};
                return {
                  ...p,
                  id: x.id,
                  marque: x.marque || p.marque || '',
                  modele: x.modele || p.modele || '',
                  annees: x.annees || p.annees || '',
                  cote: x.cote || p.cote || '',
                  type_eclairage: x.type_eclairage || p.type_eclairage || '',
                  ref_oe: x.ref_oe ?? p.ref_oe ?? '',
                  quantite: x.qte,
                  photos: p.photos?.length ? p.photos : x.photo ? [x.photo] : [],
                  photos_fiche: p.photos_fiche || []
                };
              });
              const pret = await listePdf(phs, setEtatRenvoi, !!l.avec_ref, null, null, refListe(l.numero));
              setEtatRenvoi('');
              if (pret) setRenvoi(pret);
            }}
          >
            {etatRenvoi || `📤 Renvoyer cette liste en PDF${l.numero ? ` (Réf. ${refListe(l.numero)})` : ''}`}
          </button>
        )}
        {renvoi && (
          <div className="bloc" style={{ margin: '0 0 8px' }}>
            <div className="aide" style={{ marginTop: 0 }}>
              PDF prêt ({(renvoi.fichiers[0].size / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo). Appuie sur « Envoyer » pour choisir WhatsApp, WeChat ou une autre appli. Aucune nouvelle liste n’est créée.
            </div>
            <div className="deux">
              <button type="button" className="btn" onClick={() => setRenvoi(null)}>
                Annuler
              </button>
              <button
                type="button"
                className="btn btn-rouge"
                onClick={async () => {
                  if (await envoyerPret(renvoi)) setRenvoi(null);
                }}
              >
                Envoyer (WhatsApp, WeChat…)
              </button>
            </div>
          </div>
        )}
        {voitPrix && <BlocCommande t={tl} nbTotal={nbPhares(l)} a={paiements[l.id]} />}
        {voitPrix && ecartAcompte && (
          <button type="button" className="btn btn-noir btn-plein" style={{ marginBottom: 8 }} onClick={majTotalAcompte}>
            🔄 Mettre le total de l’acompte au total de la liste ({yuanTexte(tl.yuan)})
          </button>
        )}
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
        {peutModifier && (
          <Champ label="Nom de la liste (fournisseur, commande…)">
            <input defaultValue={l.nom || ''} placeholder={`Liste du ${dateListe(l)}`} onBlur={(e) => renommer(e.target.value)} />
          </Champ>
        )}
        {items.length !== presents.length && (
          <div className="aide">{items.length - presents.length} phare{items.length - presents.length > 1 ? 's ne sont' : ' n’est'} plus dans la base (supprimé{items.length - presents.length > 1 ? 's' : ''}).</div>
        )}
        <div className="liste">
          {items.map((x, i) => {
            const p = parId[x.id];
            return (
              <div key={`${x.id}-${i}`} style={{ position: 'relative' }}>
              <button type="button" className="carte" onClick={() => p && onOuvrir(p)} style={{ textAlign: 'left', width: '100%', minHeight: 126 }} disabled={!p}>
                <Vignette chemin={p?.photos?.[0] || p?.photos_fiche?.[0] || x.photo} taille={64} />
                <div className="corps">
                  <div className="titre">
                    {i + 1}. {[x.marque, x.modele].filter(Boolean).join(' ')}
                  </div>
                  <div style={LIGNE_PETITE}>{[x.annees, libelleCote(x.cote), x.type_eclairage].filter(Boolean).join(' · ')}</div>
                  {x.ref_oe && <div className="ref">Réf. {x.ref_oe}</div>}
                  <div className="pastilles">
                    <span className="pastille" style={{ background: 'var(--noir)', color: '#fff', fontSize: 14 }}>Qté {x.qte}</span>
                    {!p ? <span className="pastille">Supprimé de la base</span> : p.en_commande ? <span className="pastille">Dans Commande phare</span> : <span className="pastille">Plus dans Commande phare</span>}
                  </div>
                  {voitPrix && <LignePrix pv={prixListe(x)} q={Number(x.qte) || 0} />}
                </div>
              </button>
              {(['admin', 'chine'].includes(role) || voitPrix) && refEditee !== i && prixEdite !== i && (
                <div className="icones-carte">
                  {['admin', 'chine'].includes(role) && (
                    <button type="button" className="icone-btn" title="Changer / ajouter des réf." aria-label="Changer les références" onClick={() => { setPrixEdite(null); setRefEditee(i); }}>
                      🏷️
                    </button>
                  )}
                  {voitPrix && (
                    <button type="button" className="icone-btn" title="Changer le prix" aria-label="Changer le prix" onClick={() => { setRefEditee(null); setPrixEdite(i); }}>
                      💴
                    </button>
                  )}
                </div>
              )}
              {refEditee === i ? (
                <EditeurRefs
                  valeur={x.ref_oe}
                  patron={role === 'admin'}
                  enBase={!!p}
                  onAnnuler={() => setRefEditee(null)}
                  onEnregistrer={(refs, aussiBase) => enregistrerRefs(i, refs, aussiBase)}
                />
              ) : voitPrix && prixEdite === i ? (
                <EditeurPrix
                  pv={prixListe(x)}
                  patron={role === 'admin'}
                  enBase={!!p}
                  onAnnuler={() => setPrixEdite(null)}
                  onEnregistrer={(rmb, eur, aussiBase) => enregistrerPrix(i, rmb, eur, aussiBase)}
                />
              ) : (
                null
              )}
              </div>
            );
          })}
        </div>
        {(peutModifier || peutSupprimer) && (
          <button type="button" className="btn btn-plein" style={{ marginTop: 12 }} onClick={supprimer}>
            🗑️ Supprimer cette liste (corbeille)
          </button>
        )}
      </Feuille>
    );
  }

  if (voirCorbeille) {
    return (
      <Corbeille
        items={corbeille}
        titre={(x) => `${x.numero ? `Réf. ${refListe(x.numero)} · ` : ''}${x.nom || `Liste du ${dateListe(x)}`}`}
        details={(x) => `${x.type === 'pdf' ? 'PDF' : 'Liste'} du ${dateListe(x)} · ${nbPhares(x)} phare${nbPhares(x) > 1 ? 's' : ''} (${(x.phares || []).length} modèle${(x.phares || []).length > 1 ? 's' : ''})`}
        nomPar={(id) => nomEquipe[id]}
        onRemettre={remettre}
        onEffacer={d.profil?.role === 'admin' && d.profil?.est_patron ? effacer : null}
        onFermer={() => setVoirCorbeille(false)}
      />
    );
  }

  return (
    <Feuille titre="Listes envoyées" onFermer={onFermer}>
      <div className="aide" style={{ marginTop: 0 }}>
        Chaque liste envoyée (WhatsApp, WeChat, PDF…) est gardée ici avec ses phares et ses quantités. Touche une liste pour retrouver ses phares.
      </div>
      {peutSupprimer && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '8px 0' }}>
          {!choix ? (
            listes.length > 0 && (
              <button type="button" className="btn" style={{ height: 38, fontSize: 13 }} onClick={() => setChoix(new Set())}>
                ☑️ Sélectionner pour supprimer
              </button>
            )
          ) : (
            <>
              <button
                type="button"
                className="btn btn-danger"
                style={{ height: 38, fontSize: 13 }}
                disabled={!choix.size}
                onClick={async () => {
                  if (!window.confirm(`Mettre ${choix.size} liste${choix.size > 1 ? 's' : ''} à la corbeille ? Tu pourras les remettre.`)) return;
                  await mettreALaCorbeille([...choix]);
                  setChoix(null);
                }}
              >
                🗑️ Supprimer ({choix.size})
              </button>
              <button type="button" className="btn" style={{ height: 38, fontSize: 13 }} onClick={() => setChoix(null)}>
                Annuler
              </button>
            </>
          )}
          <button type="button" className="btn" style={{ height: 38, fontSize: 13, marginLeft: 'auto' }} onClick={() => setVoirCorbeille(true)}>
            🗑️ Corbeille ({corbeille.length})
          </button>
        </div>
      )}
      {!listes.length && <Vide titre="Aucune liste envoyée" texte="La prochaine liste que tu envoies depuis Commande phare apparaîtra ici." />}
      <div className="liste">
        {listes.map((x) => (
          <button
            type="button"
            className="carte"
            key={x.id}
            onClick={() =>
              choix
                ? setChoix((c) => {
                    const n = new Set(c);
                    if (n.has(x.id)) n.delete(x.id);
                    else n.add(x.id);
                    return n;
                  })
                : setOuverte(x.id)
            }
            style={{ textAlign: 'left', width: '100%', outline: choix?.has(x.id) ? '3px solid #e03131' : 'none' }}
          >
            {choix && <input type="checkbox" readOnly checked={choix.has(x.id)} style={{ width: 22, height: 22, marginRight: 8, flex: 'none' }} aria-label="Cocher cette liste" />}
            <div className="corps">
              <div className="titre">
                {x.numero ? `Réf. ${refListe(x.numero)} · ` : ''}
                {x.nom || `Liste du ${dateListe(x)}`}
              </div>
              <div style={LIGNE_PETITE}>
                {x.type === 'pdf' ? 'PDF' : 'Liste'} · {dateListe(x)}
                {nomEquipe[x.par] ? ` · ${nomEquipe[x.par]}` : ''}
              </div>
              {x.modifie_le && <div style={LIGNE_PETITE}>✏️ Modifiée le {dateFr(x.modifie_le)}</div>}
              <div style={LIGNE_PETITE}>
                {nbPhares(x)} phare{nbPhares(x) > 1 ? 's' : ''} ({(x.phares || []).length} modèle{(x.phares || []).length > 1 ? 's' : ''})
                {voitPrix ? ` · ${prixTexte(total(x))}` : ''}
              </div>
              {voitPrix && paiements[x.id] && <div style={{ ...LIGNE_PETITE, fontWeight: 700 }}>{ligneAcompte(paiements[x.id])}</div>}
            </div>
          </button>
        ))}
      </div>
    </Feuille>
  );
}

// Copie d'un phare dans une liste envoyée (jamais de prix ici)
const copiePhare = (p, q = qte(p)) => ({
  id: p.id,
  qte: q,
  marque: p.marque || '',
  modele: p.modele || '',
  annees: p.annees || '',
  cote: p.cote || '',
  type_eclairage: p.type_eclairage || '',
  ref_oe: p.ref_oe || '',
  photo: p.photos?.[0] || p.photos_fiche?.[0] || null
});

// Modifier une liste déjà envoyée : quantités, réf., phares retirés ou ajoutés.
// La liste est seulement enregistrée dans l'appli (rien n'est renvoyé au fournisseur) ; les fiches des phares ne changent pas.
function ModifierListe({ l, d, onFermer, onEnregistre }) {
  const [items, setItems] = useState(() => (l.phares || []).map((x) => ({ ...x })));
  const [recherche, setRecherche] = useState('');
  const [enCours, setEnCours] = useState(false);
  const parId = useMemo(() => Object.fromEntries(d.phares.map((p) => [p.id, p])), [d.phares]);
  const change = JSON.stringify(items) !== JSON.stringify(l.phares || []);
  const majItem = (i, champs) => setItems((a) => a.map((x, j) => (j === i ? { ...x, ...champs } : x)));
  const retirer = (i) => setItems((a) => a.filter((_, j) => j !== i));
  const total = items.reduce((n, x) => n + (Number(x.qte) || 0), 0);

  // Ajout : phares de Base Chine, Base 2 et Commande phare (pas ceux du site, ni les non compatibles), pas déjà dans la liste
  const resultats = useMemo(() => {
    const mots = normaliser(recherche).split(/\s+/).filter(Boolean);
    if (!mots.length) return [];
    const deja = new Set(items.map((x) => x.id));
    const ok = d.phares.filter((p) => !p.non_compatible && (p.chine !== false || p.base2) && !deja.has(p.id));
    const trouves = ok.filter((p) => {
      const t = normaliser([p.marque, p.modele, p.annees, libelleCote(p.cote), p.type_eclairage, p.ref_oe].join(' '));
      return mots.every((m) => t.includes(m));
    });
    return trierParModele(trouves).slice(0, 20);
  }, [recherche, d.phares, items]);

  function fermer() {
    if (change && !window.confirm('Quitter sans enregistrer les modifications ?')) return;
    onFermer();
  }

  async function enregistrer() {
    if (!items.length) {
      window.alert('La liste doit garder au moins un phare. Pour l’effacer, utilise « Supprimer cette liste de l’historique ».');
      return;
    }
    const ids = new Set(items.map((x) => x.id));
    const maj = {
      phares: items.map((x) => ({ ...x, qte: Math.max(1, Math.round(Number(x.qte)) || 1), ref_oe: (x.ref_oe || '').trim() })),
      // Commande 2 : on ne garde « contrôlé » que pour les phares encore dans la liste
      controles: (l.controles || []).filter((id) => ids.has(id)),
      modifie_le: new Date().toISOString()
    };
    setEnCours(true);
    const { error } = await supabase.from('listes_commande').update(maj).eq('id', l.id);
    setEnCours(false);
    if (error) {
      window.alert(navigator.onLine ? `Modifications non enregistrées : ${error.message}` : 'Hors connexion : modifications non enregistrées. Réessaie quand tu as du réseau.');
      return;
    }
    onEnregistre(maj);
  }

  return (
    <Feuille
      titre={`Modifier ${l.numero ? `Réf. ${refListe(l.numero)}` : 'la liste'}`}
      onFermer={fermer}
      pied={
        <div className="deux">
          <button type="button" className="btn" onClick={fermer} disabled={enCours}>
            Annuler
          </button>
          <button type="button" className="btn btn-rouge" onClick={enregistrer} disabled={enCours || !change}>
            {enCours ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      }
    >
      <div className="aide" style={{ marginTop: 0 }}>
        Change les quantités ou les références, retire ou ajoute des phares, puis appuie sur « Enregistrer ». La liste est seulement mise à jour dans
        l’appli : rien n’est renvoyé, et les fiches des phares ne changent pas.
      </div>
      <h2 className="groupe">
        {total} phare{total > 1 ? 's' : ''} ({items.length} modèle{items.length > 1 ? 's' : ''})
      </h2>
      <div className="liste">
        {items.map((x, i) => {
          const p = parId[x.id];
          const q = Number(x.qte) || 0;
          return (
            <div className="carte" key={`${x.id}-${i}`}>
              <Vignette chemin={p?.photos?.[0] || p?.photos_fiche?.[0] || x.photo} taille={64} />
              <div className="corps">
                <div className="titre">
                  {i + 1}. {[x.marque, x.modele].filter(Boolean).join(' ')}
                </div>
                <div style={LIGNE_PETITE}>{[x.annees, libelleCote(x.cote), x.type_eclairage].filter(Boolean).join(' · ')}</div>
                <div style={{ marginTop: 6 }}>
                  <ChampRefs label="Réf. (une ou plusieurs)" valeur={x.ref_oe} onChange={(v) => majItem(i, { ref_oe: v })} />
                </div>
                <div className="quantite" role="group" aria-label={`Quantité du phare ${i + 1}`}>
                  <span className="lab">Quantité</span>
                  <button type="button" aria-label="Enlever un" disabled={q <= 1} onClick={() => majItem(i, { qte: Math.max(1, q - 1) })}>
                    −
                  </button>
                  <input
                    inputMode="numeric"
                    value={x.qte ?? ''}
                    aria-label="Quantité"
                    onChange={(e) => {
                      const v = e.target.value.replace(/\D/g, '');
                      majItem(i, { qte: v === '' ? '' : Math.min(999, parseInt(v, 10)) });
                    }}
                  />
                  <button type="button" aria-label="Ajouter un" onClick={() => majItem(i, { qte: Math.min(999, q + 1) })}>
                    +
                  </button>
                </div>
                <button type="button" className="petit-bouton" style={{ marginTop: 8 }} onClick={() => retirer(i)}>
                  Retirer de la liste
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="bloc" style={{ marginTop: 14 }}>
        <div className="lab">Ajouter un phare à la liste</div>
        <div className="recherche">
          <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Marque, modèle, année, réf…" aria-label="Chercher un phare à ajouter" />
        </div>
        {recherche.trim() && !resultats.length && <div className="aide">Aucun phare trouvé.</div>}
        <div className="liste" style={{ marginTop: 8 }}>
          {resultats.map((p) => (
            <button
              type="button"
              className="carte"
              key={p.id}
              style={{ textAlign: 'left', width: '100%' }}
              onClick={() => {
                setItems((a) => [...a, copiePhare(p, 1)]);
                setRecherche('');
              }}
            >
              <Vignette chemin={p.photos?.[0] || p.photos_fiche?.[0]} taille={48} />
              <div className="corps">
                <div className="titre">+ {[p.marque, p.modele].filter(Boolean).join(' ')}</div>
                <div style={LIGNE_PETITE}>{[p.annees, libelleCote(p.cote), p.type_eclairage].filter(Boolean).join(' · ')}</div>
                {p.ref_oe && <div className="ref">Réf. {p.ref_oe}</div>}
              </div>
            </button>
          ))}
        </div>
      </div>
    </Feuille>
  );
}
function CollerListe({ onFermer, nonCompatible, base2 }) {
  const d = useDonnees();
  const sansPrive = d.profil?.role !== 'admin';
  const [texte, setTexte] = useState('');
  const [statut, setStatut] = useState('base');
  const lignes = useMemo(() => analyser(texte), [texte]);

  async function importer() {
    await d.importerPhares(
      lignes.map((o) => ({
        phare: {
          marque: o.marque,
          modele: o.modele || null,
          annees: o.annees || null,
          cote: lireCote(o.cote),
          ref_oe: o.ref_oe || null,
          statut,
          quantite: 1,
          non_compatible: !!nonCompatible,
          ...(base2 ? { base2: true, chine: true } : {}),
          photos: [],
          photos_fiche: [],
          position: 'avant'
        },
        prive:
          !sansPrive && (o.ref_fournisseur || o.prix_achat || o.fournisseur)
            ? { ref_fournisseur: o.ref_fournisseur || null, prix_achat: nombre(o.prix_achat), fournisseur: o.fournisseur || null }
            : null
      }))
    );
    onFermer();
  }

  return (
    <Feuille
      titre="Coller une liste"
      onFermer={onFermer}
      pied={
        <button type="button" className="btn btn-rouge btn-plein" disabled={!lignes.length} onClick={importer}>
          Ajouter {lignes.length} phare{lignes.length > 1 ? 's' : ''}
        </button>
      }
    >
      <div className="bandeau">
        Une ligne par phare, colonnes séparées par point-virgule ou tabulation, dans cet ordre :
        <br />
        <strong>marque ; modèle ; années ; côté ; réf. OE ; réf. fournisseur ; prix d'achat ; fournisseur</strong>
        <br />
        Seule la marque est obligatoire. Tu peux demander à ChatGPT de te sortir la liste dans ce format.
      </div>
      <Champ label="Liste">
        <textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={8} placeholder={'Peugeot;208 II;2019-2023;gauche;9823XXXXXX;;85;\nRenault;Clio V;2019-2023;droit;260108XXXX;;;'} />
      </Champ>
      <Champ label="Ajouter comme">
        <Segments valeur={statut} onChange={setStatut} options={[['base', 'Base seulement'], ['a_commander', 'À commander']]} />
      </Champ>
      {lignes.length > 0 && (
        <div className="details">
          Aperçu : {lignes.slice(0, 5).map((o) => `${o.marque} ${o.modele}`.trim()).join(', ')}
          {lignes.length > 5 ? '…' : ''}
        </div>
      )}
    </Feuille>
  );
}

// Quantité à commander : sélecteur − / + pour l'admin, simple affichage pour les autres
// Moussa (rôle chine) ajoute ou change le prix d'achat d'un phare de Commande phare
function BoutonPrix({ phare }) {
  const d = useDonnees();
  const pv = d.prive?.[phare.id];
  const [ouvert, setOuvert] = useState(false);
  const [rmb, setRmb] = useState('');
  const [eur, setEur] = useState('');
  const [variantes, setVariantes] = useState('');
  const [occupe, setOccupe] = useState(false);
  const aUnPrix = pv?.prix_achat_rmb != null || pv?.prix_achat != null || !!pv?.prix_achat_variantes;
  function ouvrir() {
    setRmb(pv?.prix_achat_rmb != null ? String(pv.prix_achat_rmb) : '');
    setEur(pv?.prix_achat != null ? String(pv.prix_achat) : '');
    setVariantes(pv?.prix_achat_variantes || '');
    setOuvert(true);
  }
  async function enregistrer() {
    const n = (v) => {
      const x = nombre(v);
      return x == null ? null : Math.round(x * 100) / 100;
    };
    setOccupe(true);
    try {
      await d.majPrixAchat(phare.id, { prix_achat_rmb: n(rmb), prix_achat: n(eur), prix_achat_variantes: variantes.trim() || null });
      setOuvert(false);
    } catch (e) {
      window.alert(`Prix non enregistré : ${e.message || e}`);
    } finally {
      setOccupe(false);
    }
  }
  if (!ouvert)
    return (
      <button type="button" className="petit-bouton neutre" style={{ marginTop: 6 }} onClick={ouvrir}>
        💴 {aUnPrix ? 'Modifier le prix' : 'Ajouter un prix'}
      </button>
    );
  return (
    <div className="bloc" style={{ margin: '8px 0 0', borderColor: 'var(--rouge, #c92a2a)' }}>
      <DeuxMontants
        rmb={rmb}
        eur={eur}
        labelRmb="Prix à l’unité en ¥"
        labelEur="Prix à l’unité en €"
        onChange={(r, e) => {
          setRmb(r);
          setEur(e);
        }}
      />
      <Champ label="Prix selon la version (si plusieurs prix)">
        <input value={variantes} onChange={(e) => setVariantes(e.target.value)} placeholder="Ex. Avec ventilateur : 600 ¥ · Sans ventilateur : 850 ¥" />
      </Champ>
      <div className="deux">
        <button type="button" className="btn" onClick={() => setOuvert(false)}>
          Annuler
        </button>
        <button type="button" className="btn btn-rouge" disabled={occupe} onClick={enregistrer}>
          {occupe ? '…' : 'Enregistrer le prix'}
        </button>
      </div>
    </div>
  );
}

function Quantite({ phare, modifiable }) {
  const d = useDonnees();
  const q = qte(phare);
  if (!modifiable) return <div className="quantite-lecture">Quantité : <strong>{q}</strong></div>;
  const changer = (n) => d.majPhares([phare.id], { quantite: Math.max(0, Math.min(999, n)) });
  return (
    <div className="quantite" role="group" aria-label={`Quantité de ${phare.marque} ${phare.modele || ''}`}>
      <span className="lab">Quantité</span>
      <button type="button" aria-label="Enlever un" disabled={q <= 0} onClick={() => changer(q - 1)}>
        −
      </button>
      <input
        inputMode="numeric"
        value={q}
        aria-label="Quantité"
        onChange={(e) => {
          const n = parseInt(e.target.value.replace(/\D/g, ''), 10);
          if (!Number.isNaN(n)) changer(n);
        }}
      />
      <button type="button" aria-label="Ajouter un" onClick={() => changer(q + 1)}>
        +
      </button>
    </div>
  );
}

// Total d'une liste (quantités comprises). Un phare à plusieurs prix ou sans prix reste hors total ;
// on compte aussi ceux à qui il manque le prix en € ou en ¥ (leur total dans cette monnaie est alors incomplet).
export function totalPrix(phares, prix) {
  // 1 € = x ¥ : notre taux (dernier change noté), sinon l'officiel. Sert à calculer le € (ou le ¥)
  // quand un phare n'a son prix que dans une seule monnaie.
  const taux = notreTaux(changesEnCache())?.EUR?.taux || tauxEnCache()?.CNY || null;
  const t = { eur: 0, yuan: 0, nb: 0, sansPrix: 0, variantes: 0, sansEur: 0, sansYuan: 0, eurCalcules: 0, yuanCalcules: 0, taux, listeSansPrix: [], listeVariantes: [] };
  for (const p of phares) {
    const q = qte(p);
    const pv = prix?.[p.id];
    if (pv?.prix_achat != null || pv?.prix_achat_rmb != null) {
      t.nb += q;
      if (pv.prix_achat != null) t.eur += Number(pv.prix_achat) * q;
      else if (taux) {
        t.eur += (Number(pv.prix_achat_rmb) / taux) * q;
        t.eurCalcules += 1;
      } else t.sansEur += 1;
      if (pv.prix_achat_rmb != null) t.yuan += Number(pv.prix_achat_rmb) * q;
      else if (taux) {
        t.yuan += Number(pv.prix_achat) * taux * q;
        t.yuanCalcules += 1;
      } else t.sansYuan += 1;
    } else if (pv?.prix_achat_variantes) {
      t.variantes += 1;
      t.listeVariantes.push({ p, txt: pv.prix_achat_variantes });
    } else {
      t.sansPrix += 1;
      t.listeSansPrix.push({ p });
    }
  }
  return t;
}

const pluriel = (n, mot) => `${n} modèle${n > 1 ? 's' : ''} ${mot}`;

function BlocTotal({ t, selection }) {
  const nb = (n, dec) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(n);
  const hors = [
    t.variantes ? pluriel(t.variantes, 'à plusieurs prix') : null,
    t.sansPrix ? pluriel(t.sansPrix, 'sans prix') : null,
    t.sansYuan ? pluriel(t.sansYuan, 'sans prix en ¥') : null,
    t.sansEur ? pluriel(t.sansEur, 'sans prix en €') : null
  ].filter(Boolean);
  return (
    <div className="bloc" style={{ marginBottom: 10 }}>
      <div className="lab">{selection ? 'Total de la sélection' : 'Total de la liste'} · {t.nb} phare{t.nb > 1 ? 's' : ''}</div>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 22, fontWeight: 800 }}>
        <span>{nb(t.yuan, Number.isInteger(t.yuan) ? 0 : 2)} ¥</span>
        <span>{nb(t.eur, 2)} €</span>
      </div>
      {(t.eurCalcules > 0 || t.yuanCalcules > 0) && (
        <div className="aide" style={{ margin: '4px 0 0' }}>
          {[
            t.eurCalcules ? `${pluriel(t.eurCalcules, 'sans prix en €')} : € calculé avec le ¥` : null,
            t.yuanCalcules ? `${pluriel(t.yuanCalcules, 'sans prix en ¥')} : ¥ calculé avec le €` : null
          ]
            .filter(Boolean)
            .join(' · ')}{' '}
          (1 € = {nb(t.taux, 2)} ¥).
        </div>
      )}
      <div className="aide" style={{ margin: '4px 0 0' }}>{hors.length ? `Pas compté : ${hors.join(', ')}.` : 'Tous les phares ont un prix.'}</div>
      {(t.listeVariantes?.length > 0 || t.listeSansPrix?.length > 0) && (
        <details style={{ marginTop: 6, fontSize: 14 }}>
          <summary style={{ fontWeight: 700, cursor: 'pointer' }}>Voir les phares pas comptés</summary>
          {t.listeVariantes.length > 0 && (
            <>
              <div className="lab" style={{ marginTop: 8 }}>À plusieurs prix (pas de prix unique : on ne sait pas lequel compter)</div>
              {t.listeVariantes.map(({ p, txt }) => (
                <div key={p.id} style={{ padding: '4px 0', borderBottom: '1px solid var(--ligne)' }}>
                  <strong>{[p.marque, p.modele].filter(Boolean).join(' ')}</strong> · {libelleCote(p.cote)} · x{qte(p)}
                  <div style={{ color: 'var(--texte-2)' }}>{txt}</div>
                </div>
              ))}
            </>
          )}
          {t.listeSansPrix.length > 0 && (
            <>
              <div className="lab" style={{ marginTop: 8 }}>Sans prix</div>
              {t.listeSansPrix.map(({ p }) => (
                <div key={p.id} style={{ padding: '4px 0', borderBottom: '1px solid var(--ligne)' }}>
                  <strong>{[p.marque, p.modele].filter(Boolean).join(' ')}</strong> · {libelleCote(p.cote)} · x{qte(p)}
                  {p.ref_oe ? <span style={{ color: 'var(--texte-2)' }}> · {p.ref_oe}</span> : null}
                </div>
              ))}
            </>
          )}
          <div className="aide" style={{ marginTop: 6 }}>Mets un prix (en ¥ ou en €) sur ces phares pour qu’ils comptent dans le total.</div>
        </details>
      )}
    </div>
  );
}

// Liste pour le fournisseur : toutes les photos + texte (modèle, côté, réf., quantité). Ni prix, ni liens Google.
// Lignes « Total » (yuans et euros) d'une liste, pour le message et le PDF
export function lignesTotal(t) {
  if (!t) return [];
  const hors = [
    t.variantes ? `${t.variantes} modèle${t.variantes > 1 ? 's' : ''} à plusieurs prix` : null,
    t.sansPrix ? `${t.sansPrix} modèle${t.sansPrix > 1 ? 's' : ''} sans prix` : null,
    t.sansYuan ? `${t.sansYuan} modèle${t.sansYuan > 1 ? 's' : ''} sans prix en ¥` : null,
    t.sansEur ? `${t.sansEur} modèle${t.sansEur > 1 ? 's' : ''} sans prix en €` : null
  ].filter(Boolean);
  return [`Total : ${yuanPdf(t.yuan)} · ${eurPdf(t.eur)} (${t.nb} phare${t.nb > 1 ? 's' : ''})`, hors.length ? `Hors total : ${hors.join(', ')}.` : 'Tous les phares ont un prix.'];
}

// Quantité de phares par marque (ordre alphabétique), pour l'appli, le message et les PDF
export function qteParMarque(phares) {
  const m = new Map();
  for (const p of phares) {
    const nom = (String(p.marque || '').trim() || 'Sans marque').toUpperCase();
    const x = m.get(nom) || { nom, total: 0, modeles: 0, parModele: new Map() };
    x.total += qte(p);
    x.modeles += 1;
    // Quantité par modèle (toutes réf. et tous côtés du même modèle ensemble)
    const mod = String(p.modele || '').trim() || '—';
    const cle = mod.toLowerCase();
    const y = x.parModele.get(cle) || { nom: mod, total: 0 };
    y.total += qte(p);
    x.parModele.set(cle, y);
    m.set(nom, x);
  }
  return [...m.values()]
    .map((x) => ({ ...x, liste: [...x.parModele.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true })) }))
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}
const ligneParMarque = (phares) => `Par marque : ${qteParMarque(phares).map((x) => `${x.nom} ${x.total}`).join(' · ')}`;

export function texteListe(phares, avecRef = true, total = null, ref = '') {
  const lignes = [`France Bumper — commande phares${ref ? ` — Réf. ${ref}` : ''} — ${new Date().toLocaleDateString('fr-FR')}`, ligneParMarque(phares), ''];
  if (total) lignes.push(...lignesTotal(total), '');
  phares.forEach((p, i) => {
    const titre = [p.marque, p.modele].filter(Boolean).join(' ');
    const details = [p.annees, libelleCote(p.cote), p.type_eclairage].filter(Boolean).join(' · ');
    const quantite = `Quantité : ${qte(p)}`;
    lignes.push(`${i + 1}. ${titre}`, `   ${details}`, avecRef ? `   Réf. ${p.ref_oe || '—'} — ${quantite}` : `   ${quantite}`, '');
  });
  if (total) lignes.push('————', ...lignesTotal(total));
  return lignes.join('\n').trim();
}

async function partagerListe(phares, setEtat, avecRef = true, total = null, ref = '') {
  const texte = texteListe(phares, avecRef, total, ref);
  setEtat('Préparation des photos…');
  const fichiers = [];
  // Toutes les photos de chaque phare (face, arrière, fiche…), numérotées 1a, 1b, 1c…
  for (const [i, p] of phares.entries()) {
    const chemins = [...(p.photos || []), ...(p.photos_fiche || [])];
    for (const [j, chemin] of chemins.entries()) {
      setEtat(`Préparation des photos… phare ${i + 1} / ${phares.length}`);
      try {
        const b = await (await fetch(srcPhoto(chemin))).blob();
        const lettre = chemins.length > 1 ? String.fromCharCode(97 + (j % 26)) : '';
        const nomPhoto = avecRef ? `${i + 1}${lettre}-${p.marque}-${p.ref_oe || ''}.jpg` : `${i + 1}${lettre}-${p.marque}.jpg`;
        fichiers.push(new File([b], nomPhoto.replace(/[^\w.-]+/g, '-'), { type: 'image/jpeg' }));
      } catch {
        /* photo indisponible */
      }
    }
  }
  setEtat('');
  return { fichiers, texte, titre: 'Commande phares', pdf: false };
}

// PDF de la commande pour le fournisseur : photo + modèle, années, côté, techno, réf., quantité. Ni liens.
// Prix d'achat (€ et ¥) seulement si le patron active « Mettre les prix dans le PDF ».
// Charge une photo pour le PDF : essaie la copie en mémoire, puis le réseau, puis une simple balise image
async function chargerImage(url) {
  for (const u of [url, url + (url.includes('?') ? '&' : '?') + 'pdf=' + Date.now()]) {
    try {
      const r = await fetch(u, { cache: u === url ? 'default' : 'no-store' });
      if (!r.ok) continue;
      const b = await r.blob();
      if (!b.size) continue;
      return await createImageBitmap(b);
    } catch {
      /* on essaie autrement */
    }
  }
  return await new Promise((ok, ko) => {
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.onload = () => ok(i);
    i.onerror = () => ko(new Error('photo illisible'));
    i.src = url + (url.includes('?') ? '&' : '?') + 'img=' + Date.now();
  });
}

async function imageEnDataUrl(chemin, max = 700) {
  const bitmap = await chargerImage(srcPhoto(chemin));
  const largeurImg = bitmap.width || bitmap.naturalWidth;
  const hauteurImg = bitmap.height || bitmap.naturalHeight;
  const k = Math.min(1, max / Math.max(largeurImg, hauteurImg));
  const c = document.createElement('canvas');
  c.width = Math.round(largeurImg * k);
  c.height = Math.round(hauteurImg * k);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  return { data: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height };
}

// Nombres pour le PDF : espaces normales (la police du PDF n'affiche pas les espaces fines)
const nbPdf = (n, dec) =>
  new Intl.NumberFormat('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(n).replace(/[\u202f\u00a0]/g, ' ');
const eurPdf = (n) => `${nbPdf(n, 2)} €`;
const yuanPdf = (n) => `${nbPdf(n, Number.isInteger(Number(n)) ? 0 : 2)} ¥`;

// Prix unitaire d'une ligne en ¥ et en € : la monnaie manquante est calculée avec notre taux (jamais comptée à 0)
function prixLigne(pv) {
  const taux = notreTaux(changesEnCache())?.EUR?.taux || tauxEnCache()?.CNY || null;
  if (!pv || (pv.prix_achat == null && pv.prix_achat_rmb == null)) return null;
  const rmb = pv.prix_achat_rmb != null ? Number(pv.prix_achat_rmb) : taux ? Number(pv.prix_achat) * taux : null;
  const eur = pv.prix_achat != null ? Number(pv.prix_achat) : taux ? Number(pv.prix_achat_rmb) / taux : null;
  return { rmb, eur };
}

// Fin du PDF avec prix : total de la commande, acomptes versés (onglet Acomptes) et reste à payer.
// acompte : { versements: [{ date, montant_rmb, montant_eur, note }] } ou null. nouvellePage() ajoute une page et renvoie le y de départ.
function blocFinancier(doc, { y, L, H, m, tot, nbPhares, nbRefs, acompte, nouvellePage }) {
  const vs = [...(acompte?.versements || [])].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.cree_le || '') < String(b.cree_le || '') ? -1 : 1));
  const hTotal = 30;
  const hAcomptes = acompte ? 14 + (vs.length + 1) * 6.5 + 4 : 0;
  const hReste = 50;
  const besoin = hTotal + hAcomptes + hReste;
  // Jamais coupé entre deux pages : page à part si ça ne tient pas
  if (y + besoin > H - 10) y = nouvellePage();
  const w = L - 2 * m;
  const fmtR = (v) => (v == null ? '—' : yuanPdf(Math.round(v * 100) / 100));
  const fmtE = (v) => (v == null ? '— (taux manquant)' : eurPdf(v));
  // 1. Montant total de la commande
  y += 4;
  doc.setDrawColor(201, 42, 42);
  doc.setLineWidth(0.6);
  doc.line(m, y, L - m, y);
  doc.setLineWidth(0.2);
  y += 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(17, 17, 17);
  doc.text('Montant total de la commande', m, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(70, 70, 70);
  doc.text(`${nbPhares} phare${nbPhares > 1 ? 's' : ''} · ${nbRefs} référence${nbRefs > 1 ? 's' : ''}`, L - m, y, { align: 'right' });
  y += 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(17, 17, 17);
  doc.text(fmtR(tot?.yuan), m, y);
  doc.text(fmtE(tot?.eur), L - m, y, { align: 'right' });
  y += 5;
  const [, ligneHors] = lignesTotal(tot);
  if (ligneHors) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(120, 120, 120);
    doc.text(doc.splitTextToSize(ligneHors, w)[0], m, y);
  }
  y += 4;
  // 2. Acomptes versés
  let versR = 0;
  let versE = 0;
  let eManque = false;
  if (acompte) {
    y += 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(17, 17, 17);
    doc.text('Acomptes versés', m, y);
    y += 3;
    const cols = { n: m, date: m + 12, mode: m + 40, rmb: L - m - 48, eur: L - m };
    doc.setFillColor(235, 235, 235);
    doc.rect(m, y, w, 6, 'F');
    doc.setFontSize(8.5);
    doc.text('N°', cols.n + 1, y + 4.2);
    doc.text('Date', cols.date, y + 4.2);
    doc.text('Mode de paiement / libellé', cols.mode, y + 4.2);
    doc.text('RMB', cols.rmb, y + 4.2, { align: 'right' });
    doc.text('EUR', cols.eur - 1, y + 4.2, { align: 'right' });
    y += 6;
    doc.setFont('helvetica', 'normal');
    if (!vs.length) {
      doc.setTextColor(120, 120, 120);
      doc.text('Aucun acompte versé pour cette commande.', m + 1, y + 4.5);
      y += 6.5;
    }
    for (const [i, v] of vs.entries()) {
      if (i % 2) {
        doc.setFillColor(248, 248, 248);
        doc.rect(m, y, w, 6.5, 'F');
      }
      const r = v.montant_rmb != null ? Number(v.montant_rmb) : null;
      const e = v.montant_eur != null ? Number(v.montant_eur) : null;
      if (r != null) versR += r;
      if (e != null) versE += e;
      else eManque = true;
      doc.setTextColor(17, 17, 17);
      doc.text(String(i + 1), cols.n + 1, y + 4.5);
      doc.text(new Date(`${v.date}T12:00:00`).toLocaleDateString('fr-FR'), cols.date, y + 4.5);
      doc.text(doc.splitTextToSize(v.note || 'Acompte', cols.rmb - cols.mode - 26)[0], cols.mode, y + 4.5);
      doc.text(r != null ? fmtR(r) : '—', cols.rmb, y + 4.5, { align: 'right' });
      doc.text(e != null ? eurPdf(e) : '—', cols.eur - 1, y + 4.5, { align: 'right' });
      y += 6.5;
    }
    doc.setDrawColor(17, 17, 17);
    doc.line(m, y, L - m, y);
    doc.setFont('helvetica', 'bold');
    doc.text('Total versé', cols.date, y + 4.5);
    doc.text(fmtR(versR), cols.rmb, y + 4.5, { align: 'right' });
    doc.text(eurPdf(versE) + (eManque ? ' *' : ''), cols.eur - 1, y + 4.5, { align: 'right' });
    y += 8;
  }
  // 3. Récapitulatif financier et reste à payer
  const totR = tot?.yuan ?? null;
  const totE = tot?.eur ?? null;
  const resteR = totR != null ? totR - versR : null;
  const resteE = totE != null ? totE - versE : null;
  y += 2;
  doc.setDrawColor(201, 42, 42);
  doc.setLineWidth(0.5);
  doc.roundedRect(m, y, w, hReste - 4, 2, 2, 'S');
  doc.setLineWidth(0.2);
  const xr = L - m - 52;
  const xe = L - m - 4;
  let yy = y + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(120, 120, 120);
  doc.text('RMB', xr, yy, { align: 'right' });
  doc.text('EUR', xe, yy, { align: 'right' });
  yy += 6;
  doc.setFontSize(10);
  doc.setTextColor(17, 17, 17);
  doc.setFont('helvetica', 'normal');
  doc.text('Total commande', m + 4, yy);
  doc.text(fmtR(totR), xr, yy, { align: 'right' });
  doc.text(totE != null ? eurPdf(totE) : '—', xe, yy, { align: 'right' });
  yy += 6;
  doc.text('Total des acomptes versés', m + 4, yy);
  doc.text(fmtR(versR), xr, yy, { align: 'right' });
  doc.text(eurPdf(versE), xe, yy, { align: 'right' });
  yy += 9;
  const solde = resteR != null && Math.abs(resteR) < 0.5;
  const trop = resteR != null && resteR < -0.5;
  doc.setFont('helvetica', 'bold');
  if (solde) {
    doc.setFontSize(15);
    doc.setTextColor(43, 138, 62);
    doc.text('COMMANDE SOLDÉE', m + 4, yy);
  } else {
    doc.setFontSize(14);
    doc.setTextColor(201, 42, 42);
    doc.text(trop ? 'TROP-PERÇU' : 'RESTE À PAYER', m + 4, yy);
    doc.setFontSize(15);
    doc.text(resteR == null ? '—' : fmtR(Math.abs(resteR)), xr, yy, { align: 'right' });
    doc.text(resteE == null ? '—' : eurPdf(Math.abs(resteE)), xe, yy, { align: 'right' });
  }
  // Barre de progression (part réglée, calculée en RMB)
  const part = totR ? Math.max(0, Math.min(1, versR / totR)) : 0;
  yy += 5;
  const bw = w - 8;
  doc.setFillColor(235, 235, 235);
  doc.roundedRect(m + 4, yy, bw, 3.5, 1.5, 1.5, 'F');
  if (part > 0) {
    if (solde || trop) doc.setFillColor(43, 138, 62);
    else doc.setFillColor(201, 42, 42);
    doc.roundedRect(m + 4, yy, Math.max(3, bw * part), 3.5, 1.5, 1.5, 'F');
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(90, 90, 90);
  doc.text(`${totR ? Math.round((versR / totR) * 100) : 0} % réglé${eManque ? ' · * certains acomptes n’ont pas de montant en €' : ''}`, m + 4, yy + 7.5);
  return y + hReste;
}

async function listePdf(phares, setEtat, avecRef = true, prix = null, totalSeul = null, ref = '', acompte = null) {
  try {
    setEtat('Création du PDF…');
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const L = 210;
    const H = 297;
    const marge = 12;
    const date = new Date().toLocaleDateString('fr-FR');
    const total = phares.reduce((n, p) => n + qte(p), 0);
    const entete = (page) => {
      doc.setFillColor(17, 17, 17);
      doc.rect(0, 0, L, 18, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      doc.setTextColor(224, 58, 58);
      doc.text('FRANCE', marge, 12);
      doc.setTextColor(255, 255, 255);
      doc.text('BUMPER', marge + doc.getTextWidth('FRANCE ') + 1, 12);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.text(`Commande phares${prix ? ' avec prix' : ''}${ref ? ` — Réf. ${ref}` : ''} — ${date} — page ${page}`, L - marge, 12, { align: 'right' });
    };
    let page = 1;
    entete(page);
    doc.setTextColor(17, 17, 17);
    doc.setFontSize(11);
    doc.text(`${total} phare${total > 1 ? 's' : ''} à commander (${phares.length} modèle${phares.length > 1 ? 's' : ''})`, marge, 27);
    doc.setFontSize(9);
    doc.setTextColor(70, 70, 70);
    const lpm = doc.splitTextToSize(ligneParMarque(phares), L - 2 * marge);
    doc.text(lpm, marge, 32);
    const dec = lpm.length * 4.5;
    doc.setFontSize(11);
    doc.setTextColor(17, 17, 17);
    let y = 32 + dec;
    // Total en ¥ et en € : avec les prix, ou quand l'interrupteur « Prix total » est activé
    const tot = prix ? totalPrix(phares, prix) : totalSeul;
    const [ligneTotal, ligneHors] = lignesTotal(tot);
    if (tot) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(201, 42, 42);
      doc.text(ligneTotal, marge, 33 + dec);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(90, 90, 90);
      doc.text(ligneHors, marge, 38 + dec);
      y = 43 + dec;
    }
    const cote = 42; // taille d'une photo
    const parLigne = 4; // photos par ligne
    for (const [i, p] of phares.entries()) {
      setEtat(`Création du PDF… ${i + 1} / ${phares.length}`);
      const chemins = [...(p.photos || []), ...(p.photos_fiche || [])];
      const nbLignes = Math.max(1, Math.ceil(chemins.length / parLigne));
      const pv = prix ? prix[p.id] : null;
      const lignePrix = prix ? 7 : 0;
      const hBloc = 26 + lignePrix + nbLignes * (cote + 6) + 4;
      if (y + hBloc > H - 10) {
        doc.addPage();
        page += 1;
        entete(page);
        y = 24;
      }
      doc.setDrawColor(220, 220, 220);
      doc.roundedRect(marge, y, L - 2 * marge, hBloc - 4, 2, 2, 'S');
      const x = marge + 4;
      const largeur = L - 2 * marge - 8;
      // En-tête du bloc : modèle, détails, réf. et quantité
      doc.setTextColor(17, 17, 17);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(doc.splitTextToSize(`${i + 1}. ${[p.marque, p.modele].filter(Boolean).join(' ')}`, largeur - 40)[0], x, y + 7);
      doc.setTextColor(201, 42, 42);
      doc.text(`Quantité : ${qte(p)}`, L - marge - 4, y + 7, { align: 'right' });
      doc.setTextColor(17, 17, 17);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      const details = [p.annees ? `Années : ${p.annees}` : null, `Côté : ${libelleCote(p.cote)}`, p.type_eclairage ? `Technologie : ${p.type_eclairage}` : null]
        .filter(Boolean)
        .join('   ·   ');
      doc.text(doc.splitTextToSize(details, largeur)[0], x, y + 13);
      if (avecRef) {
        doc.setFont('helvetica', 'bold');
        doc.text(`Réf. ${p.ref_oe || '—'}`, x, y + 19);
      }
      if (prix) {
        // Prix unitaire à gauche, prix total de la ligne (unitaire × quantité) en gras à droite, en ¥ et en €
        const q = qte(p);
        const u = prixLigne(pv);
        const yP = y + 19 + (avecRef ? 6 : 0);
        const deux = (r, e) => `${r != null ? yuanPdf(Math.round(r * 100) / 100) : '— ¥'}  ·  ${e != null ? eurPdf(e) : '€ : taux manquant'}`;
        doc.setFontSize(10);
        doc.setTextColor(201, 42, 42);
        if (u) {
          doc.setFont('helvetica', 'normal');
          doc.text(`Prix unitaire : ${deux(u.rmb, u.eur)}`, x, yP);
          doc.setFont('helvetica', 'bold');
          doc.text(`Prix total : ${deux(u.rmb != null ? u.rmb * q : null, u.eur != null ? u.eur * q : null)}`, x + largeur, yP, { align: 'right' });
        } else {
          doc.setFont('helvetica', 'bold');
          doc.text(doc.splitTextToSize(pv?.prix_achat_variantes ? `Prix : ${pv.prix_achat_variantes}` : 'Prix : —', largeur)[0], x, yP);
        }
        doc.setTextColor(17, 17, 17);
      }
      // Toutes les photos du phare, avec leur légende (face, arrière, fiche…)
      const yPhotos = y + 23 + lignePrix;
      if (!chemins.length) {
        doc.setFillColor(245, 245, 245);
        doc.rect(x, yPhotos, cote, cote, 'F');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(150, 150, 150);
        doc.text('Pas de photo', x + cote / 2, yPhotos + cote / 2, { align: 'center' });
      }
      for (const [j, chemin] of chemins.entries()) {
        const px = x + (j % parLigne) * (cote + 4);
        const py = yPhotos + Math.floor(j / parLigne) * (cote + 6);
        try {
          const im = await imageEnDataUrl(chemin);
          const k = Math.min(cote / im.w, cote / im.h);
          const w = im.w * k;
          const h = im.h * k;
          doc.addImage(im.data, 'JPEG', px + (cote - w) / 2, py + (cote - h) / 2, w, h);
        } catch {
          doc.setFillColor(245, 245, 245);
          doc.rect(px, py, cote, cote, 'F');
        }
        const legende = p.photos_legendes?.[chemin];
        if (legende) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.5);
          doc.setTextColor(90, 90, 90);
          doc.text(doc.splitTextToSize(legende, cote)[0], px + cote / 2, py + cote + 3.5, { align: 'center' });
        }
      }
      y += hBloc;
    }
    if (prix) {
      // Récapitulatif des quantités par marque et par modèle (2 colonnes)
      const recap = qteParMarque(phares);
      const hl = 4.6;
      const colL = (L - 2 * marge - 6) / 2;
      if (y + 20 > H - marge) {
        doc.addPage();
        page += 1;
        entete(page);
        y = 22;
      }
      y += 6;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(17, 17, 17);
      doc.text('Quantité par marque et par modèle', marge, y);
      y += 6;
      let col = 0;
      let yCol = y;
      let yMax = y;
      for (const r of recap) {
        for (const [k, t] of [[r.nom, r.total], ...r.liste.map((z) => [z.nom, z.total])].entries()) {
          if (y + hl > H - marge) {
            if (col === 0) {
              col = 1;
              y = yCol;
            } else {
              doc.addPage();
              page += 1;
              entete(page);
              col = 0;
              y = 24;
              yCol = 24;
              yMax = 24;
            }
          }
          const xx = marge + col * (colL + 6);
          doc.setFont('helvetica', k === 0 ? 'bold' : 'normal');
          doc.setFontSize(k === 0 ? 9.5 : 8.5);
          doc.setTextColor(17, 17, 17);
          if (k === 0) {
            doc.setFillColor(235, 235, 235);
            doc.rect(xx, y - 3.4, colL, hl, 'F');
          }
          doc.text(doc.splitTextToSize(k === 0 ? String(t[0]) : `   ${t[0]}`, colL - 12)[0], xx + 1, y);
          doc.text(String(t[1]), xx + colL - 1, y, { align: 'right' });
          y += hl;
          yMax = Math.max(yMax, y);
        }
      }
      y = yMax;
      blocFinancier(doc, {
        y,
        L,
        H,
        m: marge,
        tot,
        nbPhares: total,
        nbRefs: phares.length,
        acompte,
        nouvellePage: () => {
          doc.addPage();
          page += 1;
          entete(page);
          return 22;
        }
      });
    } else if (tot) {
      // Rappel du total en bas de la dernière page
      if (y + 16 > H - marge) {
        doc.addPage();
        page += 1;
        entete(page);
        y = 26;
      }
      doc.setDrawColor(201, 42, 42);
      doc.line(marge, y + 2, L - marge, y + 2);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(201, 42, 42);
      doc.text(ligneTotal, marge, y + 9);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(90, 90, 90);
      doc.text(ligneHors, marge, y + 14);
    }
    const blob = doc.output('blob');
    const nom = `France-Bumper-commande-phares-${ref ? `${ref}-` : ''}${prix ? 'avec-prix-' : ''}${date.replace(/\//g, '-')}.pdf`;
    const fichier = new File([blob], nom, { type: 'application/pdf' });
    setEtat('');
    return { fichiers: [fichier], texte: null, titre: nom, pdf: true };
  } catch (e) {
    setEtat('');
    if (rechargerApresMiseAJour(e)) return null;
    window.alert(`Le PDF n'a pas pu être créé : ${e.message || e}`);
    return null;
  }
}

// PDF « à imprimer » : un tableau, une ligne par modèle, 10 pages au maximum.
// Avec une petite photo quand la liste tient en 10 pages comme ça, sinon sans photo (lignes plus fines).
async function listePdfImpression(phares, setEtat, avecRef = true, prix = null, totalSeul = null, ref = '', acompte = null) {
  try {
    setEtat('Création du PDF à imprimer…');
    const { jsPDF } = await import('jspdf');
    const L = 210;
    const H = 297;
    const m = 10;
    const date = new Date().toLocaleDateString('fr-FR');
    const total = phares.reduce((n, p) => n + qte(p), 0);
    const tot = prix ? totalPrix(phares, prix) : totalSeul;
    const [ligneTotal] = lignesTotal(tot);
    const hautTableau = 22; // début du tableau sous l'en-tête (pages 2 et +)
    const utile = H - 8 - hautTableau - 6;
    // Choix de la hauteur de ligne pour tenir en 10 pages
    const PAGES = 10;
    // Place gardée pour le récapitulatif par marque et par modèle (sur 2 colonnes, à la fin)
    const nbRecap = qteParMarque(phares).reduce((n, x) => n + 1 + x.liste.length, 0);
    const hRecap = Math.ceil(nbRecap / 2) * 4.2 + 16;
    const place = (h) => Math.floor(utile / h) * PAGES - Math.ceil(hRecap / h) - 3;
    let hLigne = 17; // avec photo
    let photo = true;
    if (phares.length > place(hLigne)) {
      photo = false;
      hLigne = 8.5;
      if (phares.length > place(hLigne)) hLigne = Math.max(4.5, (utile * PAGES - hRecap - 20) / (phares.length + 8));
    }
    // Dessin du PDF ; si ça dépasse quand même 10 pages, on recommence avec des lignes plus fines (sans photo)
    const dessiner = async (hLigne, photo) => {
    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    const fs = hLigne >= 8 ? 8.5 : 7;
    // Colonnes
    const cN = 9;
    const cPhoto = photo ? 17 : 0;
    const cRef = avecRef ? (prix ? 30 : 38) : 0;
    const cQte = prix ? 10 : 13;
    const cPU = prix ? 27 : 0; // prix unitaire
    const cPT = prix ? 30 : 0; // prix total de la ligne
    const cPrix = cPU + cPT;
    const cModele = L - 2 * m - cN - cPhoto - cRef - cQte - cPrix;
    const xs = { n: m, photo: m + cN, modele: m + cN + cPhoto, ref: m + cN + cPhoto + cModele, qte: m + cN + cPhoto + cModele + cRef, prix: m + cN + cPhoto + cModele + cRef + cQte };
    xs.pu = xs.prix;
    xs.pt = xs.prix + cPU;
    let page = 1;
    const entete = () => {
      doc.setFillColor(17, 17, 17);
      doc.rect(0, 0, L, 14, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(224, 58, 58);
      doc.text('FRANCE', m, 9.5);
      doc.setTextColor(255, 255, 255);
      doc.text('BUMPER', m + doc.getTextWidth('FRANCE ') + 1, 9.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(`Commande phares${prix ? ' avec prix' : ''}${ref ? ` — Réf. ${ref}` : ''} — ${date} — page ${page}`, L - m, 9.5, { align: 'right' });
    };
    const titres = (y) => {
      doc.setFillColor(235, 235, 235);
      doc.rect(m, y, L - 2 * m, 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(17, 17, 17);
      doc.text('N°', xs.n + 1, y + 4.2);
      if (photo) doc.text('Photo', xs.photo + 1, y + 4.2);
      doc.text('Modèle · années · côté · technologie', xs.modele + 1, y + 4.2);
      if (avecRef) doc.text('Réf.', xs.ref + 1, y + 4.2);
      doc.text('Qté', xs.qte + cQte - 1, y + 4.2, { align: 'right' });
      if (prix) {
        doc.text('Prix unitaire', xs.pu + cPU - 1, y + 4.2, { align: 'right' });
        doc.text('Prix total', xs.pt + cPT - 1, y + 4.2, { align: 'right' });
      }
      return y + 6;
    };
    entete();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(17, 17, 17);
    doc.text(`${total} phare${total > 1 ? 's' : ''} à commander (${phares.length} modèle${phares.length > 1 ? 's' : ''})`, m, 20);
    if (tot && ligneTotal) {
      doc.setTextColor(201, 42, 42);
      doc.text(ligneTotal, L - m, 20, { align: 'right' });
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(70, 70, 70);
    const lpm = doc.splitTextToSize(ligneParMarque(phares), L - 2 * m);
    doc.text(lpm, m, 25);
    let y = titres(24 + lpm.length * 4);
    for (const [i, p] of phares.entries()) {
      setEtat(`Création du PDF à imprimer… ${i + 1} / ${phares.length}`);
      if (y + hLigne > H - 8) {
        doc.addPage();
        page += 1;
        entete();
        y = titres(17);
      }
      if (i % 2) {
        doc.setFillColor(248, 248, 248);
        doc.rect(m, y, L - 2 * m, hLigne, 'F');
      }
      const mil = y + hLigne / 2 + 1.2;
      doc.setTextColor(17, 17, 17);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(fs);
      doc.text(String(i + 1), xs.n + 1, mil);
      const nom = [p.marque, p.modele].filter(Boolean).join(' ');
      const det = [p.annees, libelleCote(p.cote), p.type_eclairage].filter(Boolean).join(' · ');
      if (photo) {
        const chemin = [...(p.photos || []), ...(p.photos_fiche || [])][0];
        if (chemin) {
          try {
            const im = await imageEnDataUrl(chemin, 220);
            const c = hLigne - 2;
            const k = Math.min(c / im.w, c / im.h);
            doc.addImage(im.data, 'JPEG', xs.photo + 1 + (c - im.w * k) / 2, y + 1 + (c - im.h * k) / 2, im.w * k, im.h * k);
          } catch {
            /* photo illisible : la ligne reste sans photo */
          }
        }
        doc.text(doc.splitTextToSize(nom, cModele - 2)[0], xs.modele + 1, y + hLigne / 2 - 1);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(fs - 0.5);
        doc.setTextColor(70, 70, 70);
        doc.text(doc.splitTextToSize(det, cModele - 2)[0] || '', xs.modele + 1, y + hLigne / 2 + 3.5);
      } else {
        doc.text(doc.splitTextToSize(`${nom}${det ? ` — ${det}` : ''}`, cModele - 2)[0], xs.modele + 1, mil);
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(fs);
      doc.setTextColor(17, 17, 17);
      if (avecRef) doc.text(doc.splitTextToSize(p.ref_oe || '—', cRef - 2)[0], xs.ref + 1, mil);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(201, 42, 42);
      doc.text(String(qte(p)), xs.qte + cQte - 1, mil, { align: 'right' });
      if (prix) {
        const pv = prix[p.id];
        const u = prixLigne(pv);
        const q = qte(p);
        const deuxLignes = hLigne >= 8;
        const ecrire = (r, e, xDroite, larg, gras) => {
          doc.setFont('helvetica', gras ? 'bold' : 'normal');
          doc.setTextColor(17, 17, 17);
          const tr = r != null ? yuanPdf(Math.round(r * 100) / 100) : '—';
          const te = e != null ? eurPdf(e) : '€ ?';
          if (deuxLignes) {
            doc.text(tr, xDroite, y + hLigne / 2 - 0.6, { align: 'right' });
            doc.setFontSize(fs - 0.5);
            doc.setTextColor(90, 90, 90);
            doc.text(te, xDroite, y + hLigne / 2 + 3.2, { align: 'right' });
            doc.setFontSize(fs);
          } else doc.text(doc.splitTextToSize(`${tr} · ${te}`, larg - 2)[0], xDroite, mil, { align: 'right' });
        };
        if (u) {
          ecrire(u.rmb, u.eur, xs.pu + cPU - 1, cPU, false);
          ecrire(u.rmb != null ? u.rmb * q : null, u.eur != null ? u.eur * q : null, xs.pt + cPT - 1, cPT, true);
        } else {
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(17, 17, 17);
          doc.text(doc.splitTextToSize(pv?.prix_achat_variantes || '—', cPU + cPT - 2)[0], xs.pt + cPT - 1, mil, { align: 'right' });
        }
      }
      doc.setDrawColor(225, 225, 225);
      doc.line(m, y + hLigne, L - m, y + hLigne);
      y += hLigne;
    }
    // Récapitulatif : quantité par marque et par modèle
    const recap = qteParMarque(phares);
    const nbL = recap.reduce((n, x) => n + 1 + x.liste.length, 0);
    const hl = 4.2;
    if (y + 14 + Math.min(nbL, 10) * hl > H - 8) {
      doc.addPage();
      page += 1;
      entete();
      y = 17;
    }
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(17, 17, 17);
    doc.text('Quantité par marque et par modèle', m, y);
    y += 5;
    const colL = (L - 2 * m - 6) / 2;
    let col = 0;
    let yCol = y;
    for (const x of recap) {
      for (const [k, t] of [[x.nom, x.total], ...x.liste.map((z) => [z.nom, z.total])].entries()) {
        if (y + hl > H - 8) {
          if (col === 0) {
            col = 1;
            y = yCol;
          } else {
            doc.addPage();
            page += 1;
            entete();
            col = 0;
            y = 20;
            yCol = 20;
          }
        }
        const xx = m + col * (colL + 6);
        doc.setFont('helvetica', k === 0 ? 'bold' : 'normal');
        doc.setFontSize(k === 0 ? 9 : 8);
        doc.setTextColor(17, 17, 17);
        if (k === 0) {
          doc.setFillColor(235, 235, 235);
          doc.rect(xx, y - 3.2, colL, hl, 'F');
        }
        doc.text(doc.splitTextToSize(k === 0 ? String(t[0]) : `   ${t[0]}`, colL - 12)[0], xx + 1, y);
        doc.text(String(t[1]), xx + colL - 1, y, { align: 'right' });
        y += hl;
      }
    }
    pagesTableau = doc.getNumberOfPages();
    if (prix) {
      blocFinancier(doc, {
        y: y + 2,
        L,
        H,
        m,
        tot,
        nbPhares: total,
        nbRefs: phares.length,
        acompte,
        nouvellePage: () => {
          doc.addPage();
          page += 1;
          entete();
          return 20;
        }
      });
    }
    return doc;
    };
    let pagesTableau = 0;
    let doc = await dessiner(hLigne, photo);
    // Le récapitulatif financier peut avoir sa propre page en plus des 10 pages du tableau
    for (let essai = 0; essai < 5 && pagesTableau > PAGES; essai++) {
      photo = false;
      hLigne = Math.max(4.2, Math.min(hLigne, 8.5) * 0.85);
      doc = await dessiner(hLigne, photo);
    }
    const nom = `France-Bumper-commande-phares-a-imprimer-${ref ? `${ref}-` : ''}${prix ? 'avec-prix-' : ''}${date.replace(/\//g, '-')}.pdf`;
    const fichier = new File([doc.output('blob')], nom, { type: 'application/pdf' });
    setEtat('');
    return { fichiers: [fichier], texte: null, titre: nom, pdf: true };
  } catch (e) {
    setEtat('');
    if (rechargerApresMiseAJour(e)) return null;
    window.alert(`Le PDF à imprimer n'a pas pu être créé : ${e.message || e}`);
    return null;
  }
}

// Envoi par le menu Partager (WhatsApp, WeChat…). Appelé directement par l'appui sur « Envoyer » :
// l'iPhone refuse d'ouvrir le partage si on a attendu la préparation (photos, PDF) entre l'appui et l'envoi.
export async function envoyerPret(pret) {
  try {
    if (pret.fichiers.length && navigator.canShare?.({ files: pret.fichiers })) {
      await navigator.share(pret.texte ? { files: pret.fichiers, text: pret.texte } : { files: pret.fichiers, title: pret.titre });
      return true;
    }
    if (!pret.pdf && navigator.share) {
      await navigator.share({ text: pret.texte });
      return true;
    }
  } catch (e) {
    if (e?.name === 'AbortError') return false;
  }
  if (pret.pdf) {
    const url = URL.createObjectURL(pret.fichiers[0]);
    const a = document.createElement('a');
    a.href = url;
    a.download = pret.titre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    setTimeout(() => window.alert(`PDF enregistré dans tes Téléchargements (« ${pret.titre} »).\n\nPour l'envoyer par WeChat : ouvre WeChat sur l'ordinateur, ouvre la discussion du fournisseur et glisse le fichier dedans.`), 400);
    return true;
  }
  try {
    await navigator.clipboard.writeText(pret.texte);
    window.alert('Liste copiée.\n\nOuvre WeChat, va dans la discussion du fournisseur et colle (⌘ + V sur Mac, appui long › Coller sur téléphone).');
  } catch {
    window.prompt('Copie cette liste :', pret.texte);
  }
  return true;
}

// Prix d'un phare dans une liste envoyée : unité, sous-total, ou « pas de prix »
function LignePrix({ pv, q }) {
  const rmb = pv?.prix_achat_rmb != null ? Number(pv.prix_achat_rmb) : null;
  const eur = pv?.prix_achat != null ? Number(pv.prix_achat) : null;
  if (rmb == null && eur == null)
    return (
      <div style={{ marginTop: 4 }}>
        <span className="pastille" style={{ background: '#fff3bf', color: '#7a5d00', fontWeight: 700 }}>
          {pv?.prix_achat_variantes ? `Plusieurs prix : ${pv.prix_achat_variantes}` : 'Pas de prix'}
        </span>
      </div>
    );
  const unite = [rmb != null ? yuanTexte(rmb) : null, eur != null ? `${fmtN(eur)} €` : null].filter(Boolean).join(' · ');
  const sous = [rmb != null ? yuanTexte(rmb * q) : null, eur != null ? `${fmtN(eur * q)} €` : null].filter(Boolean).join(' · ');
  return (
    <div style={{ fontSize: 13, marginTop: 4 }}>
      <div>
        Prix : <strong>{unite}</strong>
        {pv?.propre ? <span style={{ color: 'var(--texte-2)' }}> (prix de cette liste)</span> : null}
      </div>
      {q > 1 && (
        <div>
          × {q} = <strong>{sous}</strong>
        </div>
      )}
    </div>
  );
}

function EditeurPrix({ pv, patron, enBase, onAnnuler, onEnregistrer }) {
  const [rmb, setRmb] = useState(pv?.prix_achat_rmb != null ? String(pv.prix_achat_rmb) : '');
  const [eur, setEur] = useState(pv?.prix_achat != null ? String(pv.prix_achat) : '');
  const [aussiBase, setAussiBase] = useState(patron && enBase);
  const [occupe, setOccupe] = useState(false);
  return (
    <div className="bloc" style={{ margin: '0 0 8px', borderColor: 'var(--rouge, #c92a2a)' }}>
      <DeuxMontants
        rmb={rmb}
        eur={eur}
        labelRmb="Prix à l’unité en ¥"
        labelEur="Prix à l’unité en €"
        onChange={(r, e) => {
          setRmb(r);
          setEur(e);
        }}
      />
      {patron && enBase && (
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, margin: '6px 0' }}>
          <input type="checkbox" checked={aussiBase} onChange={(e) => setAussiBase(e.target.checked)} style={{ width: 20, height: 20 }} />
          Mettre aussi ce prix dans la fiche du phare (base)
        </label>
      )}
      <div className="deux">
        <button type="button" className="btn" onClick={onAnnuler}>
          Annuler
        </button>
        <button
          type="button"
          className="btn btn-rouge"
          disabled={occupe}
          onClick={async () => {
            setOccupe(true);
            await onEnregistrer(rmb, eur, aussiBase);
            setOccupe(false);
          }}
        >
          {occupe ? '…' : 'Enregistrer le prix'}
        </button>
      </div>
    </div>
  );
}

function EditeurRefs({ valeur, patron, enBase, onAnnuler, onEnregistrer }) {
  const [refs, setRefs] = useState(valeur || '');
  const [aussiBase, setAussiBase] = useState(patron && enBase);
  const [occupe, setOccupe] = useState(false);
  return (
    <div className="bloc" style={{ margin: '0 0 8px', borderColor: 'var(--rouge, #c92a2a)' }}>
      <ChampRefs label="Réf. (une ou plusieurs)" valeur={valeur} onChange={setRefs} />
      {patron && enBase && (
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, margin: '6px 0' }}>
          <input type="checkbox" checked={aussiBase} onChange={(e) => setAussiBase(e.target.checked)} style={{ width: 20, height: 20 }} />
          Mettre aussi ces réf. dans la fiche du phare (base)
        </label>
      )}
      <div className="deux">
        <button type="button" className="btn" onClick={onAnnuler}>
          Annuler
        </button>
        <button
          type="button"
          className="btn btn-rouge"
          disabled={occupe}
          onClick={async () => {
            setOccupe(true);
            await onEnregistrer(refs.trim(), aussiBase);
            setOccupe(false);
          }}
        >
          {occupe ? '…' : 'Enregistrer les réf.'}
        </button>
      </div>
    </div>
  );
}
