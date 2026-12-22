// Données de l'appli + fonctionnement hors connexion.
// - Tout ce qui est lu est gardé dans le téléphone (IndexedDB) pour être consulté sans réseau.
// - Tout ce qui est ajouté/modifié part dans une file d'attente, envoyée dès que le réseau revient.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { get, set, del } from 'idb-keyval';
import { supabase, urlPhoto } from './supabase.js';
import { compresserPhoto, uid } from './outils.js';

const Ctx = createContext(null);
export const useDonnees = () => useContext(Ctx);

const VIDE = {
  profil: null,
  reglages: null,
  synchro: null,
  phares: [],
  prive: {},
  ventes: [],
  dropship: [],
  chine: [],
  retours: [],
  shopify: [],
  comptoir: {},
  equipe: [],
  fournisseurs: [],
  peintures: [],
  ventesPhares: [],
  etiquettes: []
};

// Historique des ventes de phares (peut dépasser 1000 lignes : lu par morceaux)
async function lireVentesPhares() {
  const tout = [];
  for (let i = 0; i < 50; i++) {
    const { data, error } = await supabase
      .from('ventes_phares')
      .select('line_key, commande, date_vente, product_id, titre, image, quantite, prix, pays, annulee')
      .order('date_vente', { ascending: false })
      .order('line_key')
      .range(i * 1000, i * 1000 + 999);
    if (error) throw error;
    tout.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return tout;
}

const CLE_CACHE = 'donnees-v1';
const CLE_FILE = 'file-attente-v1';

// Photos prises hors connexion : affichées depuis le téléphone en attendant l'envoi
const photosLocales = new Map();
export const srcPhoto = (chemin) => (chemin ? photosLocales.get(chemin) || urlPhoto(chemin) : null);

const estErreurReseau = (e) =>
  !navigator.onLine || /fetch|network|réseau|Load failed|timeout/i.test(String(e?.message ?? e));

export function DonneesProvider({ session, children }) {
  const [d, setD] = useState(VIDE);
  const [pret, setPret] = useState(false);
  const [enLigne, setEnLigne] = useState(navigator.onLine);
  const [file, setFile] = useState([]);
  const [erreur, setErreur] = useState(null);
  const [chargement, setChargement] = useState(false);
  const fileRef = useRef([]);
  const enCours = useRef(false);
  const userId = session?.user?.id;

  // --- file d'attente ---
  const enregistrerFile = useCallback(async (f) => {
    fileRef.current = f;
    setFile(f);
    await set(CLE_FILE, f);
  }, []);

  const vider = useCallback(async () => {
    if (enCours.current || !navigator.onLine) return;
    enCours.current = true;
    try {
      while (fileRef.current.length) {
        const op = fileRef.current[0];
        try {
          await executerOp(op);
        } catch (e) {
          if (estErreurReseau(e)) break;
          setErreur(`Un envoi a été refusé : ${e.message || e}`);
        }
        if (op.k === 'photo') {
          await del(`photo:${op.chemin}`);
        }
        await enregistrerFile(fileRef.current.slice(1));
      }
    } finally {
      enCours.current = false;
    }
  }, [enregistrerFile]);

  const ajouterOps = useCallback(
    async (ops) => {
      await enregistrerFile([...fileRef.current, ...ops]);
      vider();
    },
    [enregistrerFile, vider]
  );

  // --- lecture ---
  const recharger = useCallback(async () => {
    if (!userId) return;
    if (!navigator.onLine) return;
    setChargement(true);
    try {
      const { data: profil, error: eP } = await supabase.from('profils').select('*').eq('id', userId).maybeSingle();
      if (eP) throw eP;
      if (!profil) {
        setD((x) => ({ ...x, profil: null }));
        return;
      }
      const role = profil.role;
      const r = { ...VIDE, profil };
      const [reglages, synchro] = await Promise.all([
        supabase.from('reglages').select('*').eq('id', 1).maybeSingle(),
        supabase.from('synchro').select('*').eq('id', 1).maybeSingle()
      ]);
      r.reglages = reglages.data;
      r.synchro = synchro.data;

      if (role === 'admin' || role === 'vendeur' || role === 'lecteur') {
        const q = await Promise.all([
          supabase.from('phares').select('*').order('marque').limit(10000),
          supabase.rpc('phares_prive_visible'),
          supabase.from('ventes_declarees').select('*').order('created_at', { ascending: false }).limit(2000),
          supabase.from('dropship').select('*').order('created_at', { ascending: false }).limit(2000),
          supabase.from('retours').select('*').order('created_at', { ascending: false }).limit(2000),
          supabase.from('shopify_produits').select('*').limit(20000),
          supabase.rpc('comptoir_par_produit'),
          supabase.from('peintures').select('*').eq('annulee', false).order('date_commande', { ascending: false }).limit(3000)
        ]);
        const err = q.find((x) => x.error);
        if (err) throw err.error;
        r.phares = q[0].data;
        r.prive = Object.fromEntries((q[1].data || []).map((p) => [p.phare_id, p]));
        r.ventes = q[2].data;
        r.dropship = q[3].data;
        r.retours = q[4].data;
        r.shopify = q[5].data;
        r.comptoir = Object.fromEntries((q[6].data || []).map((c) => [c.shopify_product_id, Number(c.nb)]));
        r.peintures = q[7].data || [];
        try {
          const { data, error } = await supabase.from('etiquettes').select('*').order('marque').order('modele').limit(10000);
          if (error) throw error;
          r.etiquettes = data || [];
        } catch (e) {
          if (estErreurReseau(e)) throw e;
          r.etiquettes = []; // table pas encore créée : le reste de l'appli marche quand même
        }
        try {
          r.ventesPhares = await lireVentesPhares();
        } catch (e) {
          if (estErreurReseau(e)) throw e;
          r.ventesPhares = []; // table pas encore créée : on n'empêche pas le reste de l'appli de marcher
        }
      }
      if (role === 'admin') {
        const { data } = await supabase.from('profils').select('id, nom, identifiant, role, actif').order('created_at');
        r.equipe = data || [];
      }
      if (role === 'chine') {
        const [c1, c2, c3, c4] = await Promise.all([
          supabase.rpc('dropship_chine'),
          supabase.from('phares').select('*').order('marque').limit(10000),
          supabase.rpc('phares_prive_visible'),
          supabase.rpc('retours_chine')
        ]);
        const err = [c1, c2, c3, c4].find((x) => x.error);
        if (err) throw err.error;
        r.chine = c1.data;
        r.phares = c2.data;
        r.prive = Object.fromEntries((c3.data || []).map((p) => [p.phare_id, p]));
        r.retours = c4.data || [];
      }
      if (profil.acces_fournisseurs) {
        const { data, error } = await supabase.from('fournisseurs').select('*').order('created_at', { ascending: false }).limit(5000);
        if (error) throw error;
        r.fournisseurs = data || [];
      }
      setD(r);
      await set(`${CLE_CACHE}:${userId}`, r);
      prechargerPhotos(r);
      setErreur(null);
    } catch (e) {
      if (!estErreurReseau(e)) setErreur(e.message || String(e));
    } finally {
      setChargement(false);
    }
  }, [userId]);

  // Démarrage : cache du téléphone d'abord, puis réseau
  useEffect(() => {
    let fini = false;
    (async () => {
      const cache = await get(`${CLE_CACHE}:${userId}`);
      const f = (await get(CLE_FILE)) || [];
      for (const op of f) {
        if (op.k === 'photo') {
          const blob = await get(`photo:${op.chemin}`);
          if (blob) photosLocales.set(op.chemin, URL.createObjectURL(blob));
        }
      }
      if (fini) return;
      fileRef.current = f;
      setFile(f);
      if (cache) setD(cache);
      setPret(true);
      await vider();
      await recharger();
    })();
    return () => {
      fini = true;
    };
  }, [userId, recharger, vider]);

  useEffect(() => {
    const on = async () => {
      setEnLigne(true);
      await vider();
      recharger();
    };
    const off = () => setEnLigne(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    const t = setInterval(() => {
      if (navigator.onLine && fileRef.current.length) vider();
    }, 30000);
    const visible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        vider().then(recharger);
      }
    };
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      document.removeEventListener('visibilitychange', visible);
      clearInterval(t);
    };
  }, [vider, recharger]);

  // Mise à jour immédiate de l'écran (sans attendre le réseau) + sauvegarde dans le téléphone
  const modifierLocal = useCallback(
    (fn) => {
      setD((x) => {
        const n = fn(x);
        if (userId) set(`${CLE_CACHE}:${userId}`, n);
        return n;
      });
    },
    [userId]
  );

  // --- actions ---
  const actions = useMemo(() => {
    // Prépare une photo : gardée dans le téléphone, envoyée dès que possible
    async function preparerPhoto(fichier) {
      const blob = await compresserPhoto(fichier);
      const chemin = `${new Date().toISOString().slice(0, 7)}/${uid()}.jpg`;
      await set(`photo:${chemin}`, blob);
      photosLocales.set(chemin, URL.createObjectURL(blob));
      return { chemin, op: { k: 'photo', chemin } };
    }

    // Photo ou PDF (catalogue) : gardé dans le téléphone, envoyé dès que possible
    async function preparerFichier(fichier) {
      const estPdf = fichier.type === 'application/pdf' || /\.pdf$/i.test(fichier.name || '');
      if (!estPdf) {
        const r = await preparerPhoto(fichier);
        return { ...r, type: 'image', nom: fichier.name || '' };
      }
      const chemin = `fournisseurs/${new Date().toISOString().slice(0, 7)}/${uid()}.pdf`;
      await set(`photo:${chemin}`, fichier);
      photosLocales.set(chemin, URL.createObjectURL(fichier));
      return { chemin, type: 'pdf', nom: fichier.name || 'Catalogue.pdf', op: { k: 'photo', chemin, contentType: 'application/pdf' } };
    }

    // Image déjà prête (ex. logo recadré en PNG) : gardée dans le téléphone, envoyée dès que possible
    async function preparerBlob(blob, ext = 'png', type = 'image/png') {
      const chemin = `etiquettes/${new Date().toISOString().slice(0, 7)}/${uid()}.${ext}`;
      await set(`photo:${chemin}`, blob);
      photosLocales.set(chemin, URL.createObjectURL(blob));
      return { chemin, op: { k: 'photo', chemin, contentType: type } };
    }

    const listeMaj = (liste, ligne, cle = 'id') => {
      const i = liste.findIndex((x) => x[cle] === ligne[cle]);
      if (i < 0) return [ligne, ...liste];
      const n = liste.slice();
      n[i] = { ...n[i], ...ligne };
      return n;
    };

    return {
      preparerPhoto,
      preparerFichier,
      preparerBlob,

      async enregistrerEtiquette(e, opsImages = []) {
        const nouveau = !e.id;
        const maintenant = new Date().toISOString();
        const ligne = {
          ...e,
          id: e.id || uid(),
          updated_at: maintenant,
          ...(nouveau ? { created_at: maintenant, cree_par: userId } : {})
        };
        modifierLocal((x) => ({ ...x, etiquettes: listeMaj(x.etiquettes || [], ligne) }));
        if (nouveau) {
          await ajouterOps([...opsImages, { k: 'insert', table: 'etiquettes', ligne }]);
        } else {
          const { id, ...champs } = ligne;
          delete champs.created_at;
          delete champs.cree_par;
          await ajouterOps([...opsImages, { k: 'update', table: 'etiquettes', id, champs }]);
        }
        return ligne;
      },

      async supprimerEtiquette(id) {
        modifierLocal((x) => ({ ...x, etiquettes: (x.etiquettes || []).filter((e) => e.id !== id) }));
        await ajouterOps([{ k: 'delete', table: 'etiquettes', id }]);
      },

      async enregistrerFournisseur(f, opsFichiers = []) {
        const nouveau = !f.id;
        const maintenant = new Date().toISOString();
        const ligne = {
          ...f,
          id: f.id || uid(),
          updated_at: maintenant,
          ...(nouveau ? { created_at: maintenant, cree_par: userId } : {})
        };
        modifierLocal((x) => ({ ...x, fournisseurs: listeMaj(x.fournisseurs, ligne) }));
        if (nouveau) {
          await ajouterOps([...opsFichiers, { k: 'insert', table: 'fournisseurs', ligne }]);
        } else {
          const { id, ...champs } = ligne;
          delete champs.created_at;
          delete champs.cree_par;
          await ajouterOps([...opsFichiers, { k: 'update', table: 'fournisseurs', id, champs }]);
        }
        return ligne;
      },

      async supprimerFournisseur(id) {
        modifierLocal((x) => ({ ...x, fournisseurs: x.fournisseurs.filter((f) => f.id !== id) }));
        await ajouterOps([{ k: 'delete', table: 'fournisseurs', id }]);
      },

      // Prix d'achat changé par Moussa (rôle chine) ou l'admin depuis Commande phare :
      // seulement ¥, € et prix selon la version (jamais fournisseur, lien, vente ni marché)
      async majPrixAchat(phareId, { prix_achat_rmb, prix_achat, prix_achat_variantes }) {
        const args = { p_phare_id: phareId, p_prix_achat_rmb: prix_achat_rmb, p_prix_achat: prix_achat, p_prix_achat_variantes: prix_achat_variantes || null };
        const { error } = await supabase.rpc('chine_maj_prix', args);
        if (error) throw error;
        modifierLocal((x) => {
          const avant = x.prive?.[phareId] || { phare_id: phareId };
          const pv = { ...avant, prix_achat_rmb, prix_achat, prix_achat_variantes: prix_achat_variantes || null };
          pv.marge = pv.prix_vente != null && prix_achat != null ? pv.prix_vente - prix_achat : null;
          return { ...x, prive: { ...x.prive, [phareId]: pv } };
        });
      },

      async enregistrerPhare(phare, prive, opsPhotos = []) {
        const ligne = { ...phare, id: phare.id || uid(), updated_at: new Date().toISOString() };
        const ops = [...opsPhotos, { k: 'upsert', table: 'phares', ligne }];
        if (prive) {
          const p = { ...prive, phare_id: ligne.id, updated_at: new Date().toISOString() };
          delete p.marge;
          ops.push({ k: 'upsert', table: 'phares_prive', ligne: p });
        }
        modifierLocal((x) => ({
          ...x,
          phares: listeMaj(x.phares, ligne),
          prive: prive
            ? {
                ...x.prive,
                [ligne.id]: {
                  ...prive,
                  phare_id: ligne.id,
                  marge: prive.prix_vente != null && prive.prix_achat != null ? prive.prix_vente - prive.prix_achat : null
                }
              }
            : x.prive
        }));
        await ajouterOps(ops);
        return ligne;
      },

      async majPhares(ids, champs) {
        const maintenant = new Date().toISOString();
        modifierLocal((x) => ({
          ...x,
          phares: x.phares.map((p) => (ids.includes(p.id) ? { ...p, ...champs, updated_at: maintenant } : p))
        }));
        await ajouterOps(ids.map((id) => ({ k: 'update', table: 'phares', id, champs: { ...champs, updated_at: maintenant } })));
      },

      async supprimerPhares(ids) {
        modifierLocal((x) => ({ ...x, phares: x.phares.filter((p) => !ids.includes(p.id)) }));
        await ajouterOps(ids.map((id) => ({ k: 'delete', table: 'phares', id })));
      },

      async supprimerPhare(id) {
        modifierLocal((x) => ({ ...x, phares: x.phares.filter((p) => p.id !== id) }));
        await ajouterOps([{ k: 'delete', table: 'phares', id }]);
      },

      async importerPhares(lignes) {
        const ops = [];
        const nouveaux = [];
        const prives = {};
        for (const l of lignes) {
          const id = uid();
          const phare = { ...l.phare, id };
          nouveaux.push(phare);
          ops.push({ k: 'upsert', table: 'phares', ligne: phare });
          if (l.prive) {
            prives[id] = { ...l.prive, phare_id: id };
            ops.push({ k: 'upsert', table: 'phares_prive', ligne: { ...l.prive, phare_id: id } });
          }
        }
        modifierLocal((x) => ({ ...x, phares: [...nouveaux, ...x.phares], prive: { ...x.prive, ...prives } }));
        await ajouterOps(ops);
      },

      async declarerVente(vente, opPhoto) {
        const ligne = {
          ...vente,
          id: uid(),
          vendeur_id: userId,
          statut: 'en_attente',
          created_at: new Date().toISOString()
        };
        modifierLocal((x) => ({ ...x, ventes: [ligne, ...x.ventes] }));
        await ajouterOps([...(opPhoto ? [opPhoto] : []), { k: 'insert', table: 'ventes_declarees', ligne }]);
      },

      async majVente(id, champs) {
        modifierLocal((x) => ({ ...x, ventes: x.ventes.map((v) => (v.id === id ? { ...v, ...champs } : v)) }));
        await ajouterOps([{ k: 'update', table: 'ventes_declarees', id, champs }]);
      },

      async enregistrerDropship(drop, opsPhotos = []) {
        const nouveau = !drop.id;
        const ligne = {
          ...drop,
          id: drop.id || uid(),
          updated_at: new Date().toISOString(),
          ...(nouveau ? { created_at: new Date().toISOString(), cree_par: userId } : {})
        };
        modifierLocal((x) => ({ ...x, dropship: listeMaj(x.dropship, ligne) }));
        await ajouterOps([...opsPhotos, { k: 'upsert', table: 'dropship', ligne }]);
      },

      async majChine(id, statut, suivi) {
        modifierLocal((x) => ({ ...x, chine: x.chine.map((c) => (c.id === id ? { ...c, statut, suivi } : c)) }));
        await ajouterOps([{ k: 'rpc', fn: 'dropship_maj_chine', args: { p_id: id, p_statut: statut, p_suivi: suivi || null } }]);
      },

      async enregistrerRetour(retour, opsPhotos = []) {
        const nouveau = !retour.id;
        const ligne = {
          ...retour,
          id: retour.id || uid(),
          ...(nouveau ? { created_at: new Date().toISOString(), cree_par: userId } : {})
        };
        modifierLocal((x) => ({ ...x, retours: listeMaj(x.retours, ligne) }));
        if (nouveau) {
          await ajouterOps([...opsPhotos, { k: 'insert', table: 'retours', ligne }]);
        } else {
          const { id, ...champs } = ligne;
          delete champs.created_at;
          delete champs.cree_par;
          await ajouterOps([...opsPhotos, { k: 'update', table: 'retours', id, champs }]);
        }
      },

      async ajouterPeinture(p, opsPhotos = []) {
        const maintenant = new Date().toISOString();
        const ligne = { ...p, id: uid(), source: 'comptoir', statut: 'a_peindre', created_at: maintenant, updated_at: maintenant, cree_par: userId };
        modifierLocal((x) => ({ ...x, peintures: listeMaj(x.peintures, ligne) }));
        await ajouterOps([...opsPhotos, { k: 'insert', table: 'peintures', ligne }]);
      },

      async majPeinture(id, champs, opsPhotos = []) {
        const c = { ...champs, updated_at: new Date().toISOString() };
        modifierLocal((x) => ({ ...x, peintures: x.peintures.map((p) => (p.id === id ? { ...p, ...c } : p)) }));
        await ajouterOps([...opsPhotos, { k: 'update', table: 'peintures', id, champs: c }]);
      },

      async supprimerPeinture(id) {
        modifierLocal((x) => ({ ...x, peintures: x.peintures.filter((p) => p.id !== id) }));
        await ajouterOps([{ k: 'delete', table: 'peintures', id }]);
      },

      async enregistrerReglages(champs) {
        modifierLocal((x) => ({ ...x, reglages: { ...x.reglages, ...champs } }));
        await ajouterOps([{ k: 'update', table: 'reglages', id: 1, champs: { ...champs, updated_at: new Date().toISOString() } }]);
      }
    };
  }, [modifierLocal, ajouterOps, userId]);

  const valeur = { ...d, pret, enLigne, file, erreur, setErreur, chargement, recharger, ...actions };
  return <Ctx.Provider value={valeur}>{children}</Ctx.Provider>;
}

async function executerOp(op) {
  let res;
  if (op.k === 'photo') {
    const blob = await get(`photo:${op.chemin}`);
    if (!blob) return;
    res = await supabase.storage.from('photos').upload(op.chemin, blob, { contentType: op.contentType || 'image/jpeg' });
    if (res.error && /exist|duplicate/i.test(res.error.message || '')) return;
  } else if (op.k === 'insert') {
    res = await supabase.from(op.table).upsert(op.ligne, { ignoreDuplicates: true });
  } else if (op.k === 'upsert') {
    res = await supabase.from(op.table).upsert(op.ligne, op.table === 'phares_prive' ? { onConflict: 'phare_id' } : undefined);
  } else if (op.k === 'update') {
    res = await supabase.from(op.table).update(op.champs).eq('id', op.id);
  } else if (op.k === 'delete') {
    res = await supabase.from(op.table).delete().eq('id', op.id);
  } else if (op.k === 'rpc') {
    res = await supabase.rpc(op.fn, op.args);
  }
  if (res?.error) throw res.error;
}

// Télécharge les photos en arrière-plan pour les avoir hors connexion
let dejaPrecharge = new Set();
async function prechargerPhotos(r) {
  const urls = [];
  for (const p of r.phares) for (const c of [...(p.photos || []), ...(p.photos_fiche || [])]) urls.push(urlPhoto(c));
  for (const x of [...r.ventes, ...r.dropship, ...r.retours, ...r.chine, ...(r.peintures || [])]) if (x.photo) urls.push(urlPhoto(x.photo));
  for (const x of r.peintures || []) if (x.image) urls.push(x.image);
  for (const s of r.shopify) if (s.image) urls.push(s.image);
  for (const e of r.etiquettes || []) {
    if (e.photo_origine) urls.push(urlPhoto(e.photo_origine));
    for (const el of e.elements || []) if (el.chemin) urls.push(urlPhoto(el.chemin));
  }
  for (const f of r.fournisseurs || []) for (const c of [...(f.photos || []), ...(f.wechat_qr ? [f.wechat_qr] : []), ...(f.catalogue_qr ? [f.catalogue_qr] : []), ...(f.catalogue || []).map((x) => x.chemin)]) urls.push(urlPhoto(c));
  const aFaire = urls.filter((u) => u && !dejaPrecharge.has(u));
  for (const u of aFaire) {
    if (!navigator.onLine) return;
    dejaPrecharge.add(u);
    try {
      await fetch(u, { mode: u.includes('cdn.shopify.com') ? 'no-cors' : 'cors' });
    } catch {
      /* on réessaiera plus tard */
    }
  }
}
