import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { appelFonction, configOk, supabase } from './lib/supabase.js';
import { DonneesProvider, useDonnees } from './lib/donnees.jsx';
import { dateHeure } from './lib/outils.js';
import { Feuille, Icone } from './composants/ui.jsx';
import Connexion from './ecrans/Connexion.jsx';
import ACommander from './ecrans/ACommander.jsx';
import Base from './ecrans/Base.jsx';
import Fournisseurs from './ecrans/Fournisseurs.jsx';
import Peinture from './ecrans/Peinture.jsx';
import ChiffreAffaires from './ecrans/ChiffreAffaires.jsx';
import { Ruptures, MeilleuresVentes } from './ecrans/Shopify.jsx';
import Nouveautes from './composants/Nouveautes.jsx';
import { PartagePhotosSite } from './ecrans/PhotosAPrendre.jsx';
import Dropshipping, { VueChine } from './ecrans/Dropshipping.jsx';
import Retours from './ecrans/Retours.jsx';
import Acomptes from './ecrans/Acomptes.jsx';
import PareChocs from './ecrans/PareChocs.jsx';
import Enlevements from './ecrans/Enlevements.jsx';
import Transport from './ecrans/Transport.jsx';
import ListeSmain from './ecrans/ListeSmain.jsx';
import VenteVendeur from './ecrans/VenteVendeur.jsx';
import Reglages from './ecrans/Reglages.jsx';
import Homologation from './ecrans/Homologation.jsx';
import Commande2 from './ecrans/Commande2.jsx';
// Chargé seulement à l'ouverture de l'onglet (codes carrés : bibliothèque lourde)
const Etiquettes = lazy(() => import('./ecrans/Etiquettes.jsx'));
import PartageRecu, { lirePartage } from './composants/PartageRecu.jsx';
import { Convertisseur, PastilleTaux } from './composants/Convertisseur.jsx';
import RemonterHaut from './composants/RemonterHaut.jsx';

export default function App() {
  const [session, setSession] = useState(undefined);

  useEffect(() => {
    if (!configOk) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!configOk) {
    return (
      <div style={{ padding: 24 }}>
        <h1>Configuration manquante</h1>
        <p>Les adresses de la base de données ne sont pas renseignées (VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY).</p>
      </div>
    );
  }
  if (session === undefined) return <p style={{ padding: 16 }}>Chargement…</p>;
  if (!session) return <Connexion />;
  return (
    <DonneesProvider session={session}>
      <Coque />
    </DonneesProvider>
  );
}

// Une couleur par onglet, pour les reconnaître d'un coup d'œil (texte blanc ou foncé selon la couleur)
const COULEURS = {
  etiquettes: '#1f8a3b',
  enlevements: '#1c64d1',
  transport: '#e64980',
  commande: '#f76707',
  commande2: '#8d3b12',
  a_commander: '#7048e8',
  dropshipping: '#74c0fc',
  base: '#862e9c',
  base2: '#0ca678',
  ruptures: '#212529',
  meilleures_ventes: '#94d82d',
  non_compatibles: '#868e96',
  retours: '#ffa8a8',
  peinture: '#fcc419',
  chiffre: '#c5a572',
  pare_chocs: '#1098ad',
  acomptes: '#5c3d2e',
  liste_smain: '#b197fc',
  homologation: '#1a237e',
  vente: '#20c997',
  reglages: '#adb5bd'
};
const texteSur = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.62 ? '#111' : '#fff';
};

const ONGLETS = [
  { id: 'vente', label: "J'ai vendu un phare" },
  { id: 'a_commander', label: 'À commander' },
  { id: 'dropshipping', label: 'Dropshipping' },
  { id: 'base', label: 'Base Chine' },
  { id: 'base2', label: 'Base 2' },
  { id: 'commande', label: 'Commande phare' },
  { id: 'ruptures', label: 'Rupture phares' },
  { id: 'meilleures_ventes', label: 'Meilleures ventes phares site' },
  { id: 'non_compatibles', label: 'Non compatibles' },
  { id: 'retours', label: 'Retours client' },
  { id: 'peinture', label: 'Peinture' }
];

function Coque() {
  const d = useDonnees();
  const { profil, reglages, pret, enLigne, file, erreur, setErreur, synchro } = d;
  const role = profil?.role;
  const [onglet, setOnglet] = useState(null);
  const [menu, setMenu] = useState(false);
  const [conv, setConv] = useState(false);
  const [partage, setPartage] = useState(null);
  const [infoPartage, setInfoPartage] = useState('');
  const [forcerNouv, setForcerNouv] = useState(false);
  const [partageSite, setPartageSite] = useState(null);

  const acces = !!profil?.acces_fournisseurs;
  const patron = role === 'admin' && !!profil?.est_patron;
  const onglets = useMemo(() => {
    let base = ongletsDuRole();
    const ajouter = (o) => {
      const i = base.findIndex((x) => x.id === 'reglages');
      base = i < 0 ? [...base, o] : [...base.slice(0, i), o, ...base.slice(i)];
    };
    // Fournisseurs : en premier, bien visible (rouge)
    if (acces) base = [{ id: 'fournisseurs', label: 'Fournisseurs', vedette: true }, ...base];
    // Chiffre d'affaires : seulement le patron
    if (patron) ajouter({ id: 'chiffre', label: "Chiffre d'affaires" });
    // Commande pare-chocs (Chine) : administrateurs et Moussa
    if (role === 'admin' || role === 'chine') ajouter({ id: 'pare_chocs', label: 'Commande pare-chocs' });
    // Acomptes fournisseurs : le patron et Moussa (rôle chine)
    if (patron || role === 'chine') ajouter({ id: 'acomptes', label: 'Acomptes' });
    // Transport (prix, poids, volume, transporteur, RIB, suivi, photos, versements) : le patron et Moussa
    if (patron || role === 'chine') ajouter({ id: 'transport', label: 'Transport', classe: 'onglet-rose' });
    // Liste Smain : phares avant / feux arrière pris par Smain (le patron et Moussa)
    if (patron || role === 'chine') ajouter({ id: 'liste_smain', label: 'Liste Smain' });
    // Homologation phares : pour tout le monde (aussi Moussa)
    if (base.length) ajouter({ id: 'homologation', label: 'Homologation phares' });
    // Étiquettes de phares : administrateur, vendeurs, lecture seule (pas le collègue en Chine)
    if (['admin', 'vendeur', 'lecteur'].includes(role)) ajouter({ id: 'etiquettes', label: 'Étiquettes', classe: 'onglet-vert' });
    // Enlèvement pare-choc (bleu) : enlèvements chez VSI, Chimirec… (quantités par semaine)
    if (['admin', 'vendeur', 'lecteur'].includes(role)) ajouter({ id: 'enlevements', label: 'Enlèvement pare-choc', classe: 'onglet-bleu' });
    // Commande 2 : seulement les phares des listes envoyées, à contrôler un par un
    if (['admin', 'chine', 'lecteur'].includes(role)) ajouter({ id: 'commande2', label: 'Commande 2' });
    // Ordre voulu en tête : Fournisseurs, Étiquettes, Commande phare, Commande 2, puis le reste
    const tete = ['fournisseurs', 'etiquettes', 'enlevements', 'commande', 'commande2'].map((id) => base.find((o) => o.id === id)).filter(Boolean);
    base = [...tete, ...base.filter((o) => !tete.includes(o))];
    return base;
  }, [role, reglages, acces, patron]);

  // Appui sur la notification de 18 h 30 : ouvre l'onglet Chiffre d'affaires
  useEffect(() => {
    // Notification « Photos à prendre » : onglet Dropshipping, sous-onglet Photos
    const ouvrirPhotos = () => {
      try {
        sessionStorage.setItem('vue-dropshipping', 'photos');
      } catch {
        /* rien */
      }
      setOnglet(role === 'chine' ? 'chine' : 'dropshipping');
      window.dispatchEvent(new Event('vue-photos'));
    };
    if (window.location.hash === '#photos') {
      if (role) ouvrirPhotos();
    } else if (window.location.hash === '#nouveautes') setForcerNouv(true);
    else if (['#chiffre', '#enlevements'].includes(window.location.hash)) setOnglet(window.location.hash.slice(1));
    const surMessage = (e) => e.data?.type === 'ouvrir-onglet' && (e.data.onglet === 'photos' ? ouvrirPhotos() : e.data.onglet === 'nouveautes' ? setForcerNouv(true) : setOnglet(e.data.onglet));
    navigator.serviceWorker?.addEventListener('message', surMessage);
    // Depuis l'appli elle-même (ex. « Créer l'acompte » dans Listes envoyées)
    const surEvenement = (e) => e.detail && (e.detail === 'photos' ? ouvrirPhotos() : setOnglet(e.detail));
    window.addEventListener('ouvrir-onglet', surEvenement);
    return () => {
      navigator.serviceWorker?.removeEventListener('message', surMessage);
      window.removeEventListener('ouvrir-onglet', surEvenement);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  function ongletsDuRole() {
    if (role === 'admin') return [...ONGLETS.filter((o) => o.id !== 'vente'), { id: 'reglages', label: 'Réglages' }];
    if (role === 'lecteur') return ONGLETS.filter((o) => o.id !== 'vente');
    if (role === 'chine')
      return [
        { id: 'commande', label: 'Commande phare' },
        { id: 'chine', label: 'Dropshipping' },
        { id: 'base', label: 'Base Chine' },
        { id: 'base2', label: 'Base 2' },
        { id: 'non_compatibles', label: 'Non compatibles' },
        { id: 'retours', label: 'Retours client' }
      ];
    if (role === 'vendeur') {
      const ok = reglages?.onglets_vendeur || {};
      return ONGLETS.filter((o) => o.id === 'vente' || ok[o.id]);
    }
    return [];
  }

  const compte = useMemo(
    () => ({
      a_commander: d.phares.filter((p) => p.statut === 'a_commander').length + (role === 'admin' || role === 'lecteur' ? d.ventes.filter((v) => v.statut === 'en_attente').length : 0),
      dropshipping: d.dropship.filter((x) => ['a_commander', 'commande', 'expedie'].includes(x.statut)).length,
      chine: d.chine.filter((x) => ['a_commander', 'commande'].includes(x.statut)).length,
      ruptures: new Set(d.shopify.filter((s) => (s.stock ?? 0) <= 0).map((s) => s.product_id)).size,
      non_compatibles: d.phares.filter((p) => p.non_compatible).length,
      commande: d.phares.filter((p) => p.en_commande && (p.base2 || p.chine !== false)).length,
      retours: d.retours.filter((r) => r.statut === 'ouvert').length,
      peinture: d.peintures.filter((p) => p.statut === 'a_peindre').reduce((n, p) => n + (p.quantite || 1), 0)
    }),
    [d.phares, d.ventes, d.dropship, d.shopify, d.retours, d.chine, d.peintures, role]
  );

  // L'admin déclenche une synchro Shopify si la dernière date de plus de 2 h
  // (la toute première synchro enregistre aussi la mise à jour automatique toutes les heures)
  const derniere = synchro?.derniere;
  useEffect(() => {
    if (role !== 'admin' || !enLigne || !synchro) return;
    if (derniere && Date.now() - new Date(derniere).getTime() < 2 * 3600 * 1000) return;
    let annule = false;
    appelFonction('sync-shopify', {})
      .catch(() => {})
      .finally(() => !annule && d.recharger());
    return () => {
      annule = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, enLigne, derniere, !!synchro]);

  const actif = onglets.find((o) => o.id === onglet) ? onglet : onglets[0]?.id;

  // Catalogue reçu par « Partager vers Phares » (Android)
  useEffect(() => {
    if (!acces || !/[?&]partage=1/.test(window.location.search)) return;
    lirePartage().then((p) => p && setPartage(p));
  }, [acces]);
  // Moussa : photos partagées vers l'appli (Android) → « Photos pour le site » d'une demande
  useEffect(() => {
    if (role !== 'chine' || !/[?&]partage=1/.test(window.location.search)) return;
    lirePartage().then((p) => p?.fichiers?.length && setPartageSite(p.fichiers));
  }, [role]);
  if (!pret) return <p style={{ padding: 16 }}>Chargement…</p>;
  if (!profil) {
    return (
      <div style={{ padding: 24, display: 'grid', gap: 12 }}>
        <p>{enLigne ? 'Ce compte n’a pas accès à l’appli ou a été bloqué.' : 'Pas de réseau : connecte-toi une première fois avec internet.'}</p>
        <button className="btn" onClick={() => supabase.auth.signOut()}>
          Se déconnecter
        </button>
      </div>
    );
  }

  // Taux du jour + convertisseur : seulement le patron et le collègue en Chine
  const voitTaux = !!profil.est_patron || role === 'chine';
  const libRole = { admin: 'Administrateur', vendeur: profil.nom, chine: `${profil.nom} · Chine`, lecteur: `${profil.nom} · Lecture seule` }[role];

  return (
    <div className="app">
      <header className="top">
        <div style={{ minWidth: 0 }}>
          <div className="marque-fb">
            <span>FRANCE</span> BUMPER
          </div>
          <div className="sous-titre">Phares · {libRole}</div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div className="etat">
            <span className={enLigne ? 'pill-etat ok' : 'pill-etat'}>
              {enLigne ? <Icone.enLigne /> : <Icone.horsLigne />}
              {enLigne ? 'En ligne' : 'Hors connexion'}
            </span>
            {file.length > 0 ? (
              <small>{file.length} envoi{file.length > 1 ? 's' : ''} en attente</small>
            ) : role !== 'chine' ? (
              <small>Stock Shopify : {dateHeure(synchro?.derniere)}</small>
            ) : null}
          </div>
          <button type="button" className="btn-icone" onClick={() => setMenu(true)} aria-label="Mon compte">
            <Icone.reglages />
          </button>
        </div>
        {voitTaux && <PastilleTaux onOuvrir={() => setConv(true)} />}
      </header>
      {conv && <Convertisseur onFermer={() => setConv(false)} />}
      {partage && (
        <PartageRecu
          partage={partage}
          onFini={(m) => {
            setPartage(null);
            setInfoPartage(m);
            if (m) setOnglet('fournisseurs');
          }}
        />
      )}
      {partageSite && (
        <PartagePhotosSite
          fichiers={partageSite}
          onFini={(m) => {
            setPartageSite(null);
            caches.delete('partage-recu').catch(() => {});
            try {
              window.history.replaceState(null, '', window.location.pathname);
            } catch {
              /* rien */
            }
            if (m) {
              setInfoPartage(m);
              window.dispatchEvent(new CustomEvent('ouvrir-onglet', { detail: 'photos' }));
            }
          }}
        />
      )}
      {infoPartage && (
        <div className="bandeau ok" onClick={() => setInfoPartage('')}>
          {infoPartage}
        </div>
      )}

      {(
        <div className="collant">
          <nav className="onglets" role="tablist" aria-label="Onglets">
            {onglets.map((o) => (
              <button key={o.id} type="button" role="tab" className={['onglet', o.vedette ? 'onglet-vedette' : '', !o.vedette && COULEURS[o.id] ? 'onglet-couleur' : o.classe || ''].filter(Boolean).join(' ')} style={!o.vedette && COULEURS[o.id] ? { '--c': COULEURS[o.id], '--t': texteSur(COULEURS[o.id]) } : undefined} aria-selected={actif === o.id} onClick={() => { setOnglet(o.id); window.scrollTo(0, 0); }}>
                {o.label}
                {compte[o.id] > 0 && <span className="n">{compte[o.id]}</span>}
              </button>
            ))}
          </nav>
        </div>
      )}

      <RemonterHaut />

      {erreur && (
        <div style={{ padding: '0 16px' }}>
          <div className="bandeau erreur">
            <span>{erreur}</span>
            <button type="button" onClick={() => setErreur(null)} aria-label="Fermer le message">
              ×
            </button>
          </div>
        </div>
      )}

      {actif === 'chine' && <VueChine />}
      {actif === 'fournisseurs' && <Fournisseurs />}
      {actif === 'chiffre' && patron && <ChiffreAffaires />}
      {actif === 'peinture' && <Peinture />}
      {actif === 'vente' && <VenteVendeur />}
      {actif === 'a_commander' && <ACommander />}
      {actif === 'dropshipping' && <Dropshipping />}
      {actif === 'base' && <Base mode="base" />}
      {actif === 'base2' && <Base mode="base2" />}
      {actif === 'commande' && <Base mode="commande" />}
      {actif === 'commande2' && <Commande2 />}
      {actif === 'non_compatibles' && <Base mode="non_compatibles" />}
      {actif === 'ruptures' && <Ruptures />}
      {actif === 'meilleures_ventes' && <MeilleuresVentes />}
      {actif === 'retours' && <Retours />}
      {actif === 'acomptes' && (patron || role === 'chine') && <Acomptes />}
      {actif === 'transport' && (patron || role === 'chine') && <Transport />}
      {actif === 'liste_smain' && (patron || role === 'chine') && <ListeSmain />}
      {actif === 'enlevements' && ['admin', 'vendeur', 'lecteur'].includes(role) && <Enlevements />}
      {actif === 'pare_chocs' && (role === 'admin' || role === 'chine') && <PareChocs />}
      {actif === 'homologation' && <Homologation />}
      {actif === 'etiquettes' && (
        <Suspense fallback={<p style={{ padding: 16 }}>Chargement…</p>}>
          <Etiquettes />
        </Suspense>
      )}
      {actif === 'reglages' && <Reglages />}

      <Nouveautes
        userId={profil?.id}
        role={role}
        actif={!!role && !patron}
        forcer={forcerNouv}
        onForcerFini={() => setForcerNouv(false)}
        onOuvrir={(o) => window.dispatchEvent(new CustomEvent('ouvrir-onglet', { detail: o }))}
      />

      {menu && (
        <Feuille titre="Mon compte" onFermer={() => setMenu(false)}>
          <div className="bloc">
            <div>
              <div className="lab">Connecté</div>
              <div className="val">
                {profil.nom} ({profil.identifiant})
              </div>
            </div>
            <div className="details">
              {enLigne ? 'En ligne' : 'Hors connexion'} · {file.length} envoi(s) en attente
            </div>
          </div>
          <button type="button" className="btn" onClick={() => { d.recharger(); setMenu(false); }} disabled={!enLigne}>
            Rafraîchir les données
          </button>
          <button
            type="button"
            className="btn"
            disabled={!enLigne}
            onClick={async () => {
              try {
                const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
                await Promise.all(regs.map((r) => r.unregister()));
                const cles = (await caches?.keys?.()) || [];
                await Promise.all(cles.filter((c) => !/photos|images/.test(c)).map((c) => caches.delete(c)));
              } catch {
                /* rien */
              }
              window.location.reload();
            }}
          >
            Mettre à jour l'appli
          </button>
          <div className="aide" style={{ textAlign: 'center' }}>Version du {__VERSION__}</div>
          <button
            type="button"
            className="btn btn-danger"
            onClick={async () => {
              if (file.length && !window.confirm('Des envois sont encore en attente. Te déconnecter quand même ? Ils seront perdus.')) return;
              await supabase.auth.signOut();
            }}
          >
            Se déconnecter
          </button>
        </Feuille>
      )}
    </div>
  );
}
