// Catalogue reçu par « Partager vers Phares » (Android) : on choisit le fournisseur et on le range.
import { useEffect, useMemo, useState } from 'react';
import { useDonnees } from '../lib/donnees.jsx';
import { normaliser, premierLien } from '../lib/outils.js';
import { Champ, Feuille } from './ui.jsx';

export async function lirePartage() {
  try {
    const cache = await caches.open('partage-recu');
    const r = await cache.match('./partage-recu/info');
    if (!r) return null;
    const info = await r.json();
    const fichiers = [];
    for (const f of info.fichiers || []) {
      const rep = await cache.match(f.cle);
      if (rep) fichiers.push(new File([await rep.blob()], f.nom, { type: f.type || rep.headers.get('Content-Type') || '' }));
    }
    return { ...info, fichiers, lienTrouve: premierLien([info.lien, info.texte, info.titre].filter(Boolean).join(' ')) };
  } catch {
    return null;
  }
}

async function viderPartage() {
  try {
    await caches.delete('partage-recu');
  } catch {
    /* rien */
  }
}

export default function PartageRecu({ partage, onFini }) {
  const d = useDonnees();
  const [q, setQ] = useState('');
  const [nouveau, setNouveau] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [msg, setMsg] = useState('');
  const liste = useMemo(() => {
    const n = normaliser(q);
    return (d.fournisseurs || [])
      .filter((f) => !n || normaliser([f.nom, f.nom_chinois, f.ville, f.contact_nom].join(' ')).includes(n))
      .slice(0, 40);
  }, [d.fournisseurs, q]);

  useEffect(() => {
    try {
      window.history.replaceState(null, '', window.location.pathname);
    } catch {
      /* rien */
    }
  }, []);

  const ranger = async (f) => {
    setOccupe(true);
    setMsg('');
    try {
      const prets = [];
      for (const fi of partage.fichiers) prets.push(await d.preparerFichier(fi));
      const ligne = {
        ...f,
        catalogue: [...(f.catalogue || []), ...prets.map((r) => ({ chemin: r.chemin, type: r.type, nom: r.nom }))],
        catalogue_lien: f.catalogue_lien || partage.lienTrouve || null
      };
      await d.enregistrerFournisseur(ligne, prets.map((r) => r.op));
      await viderPartage();
      onFini(`Rangé dans ${ligne.nom} ✓`);
    } catch (e) {
      setMsg(`Pas rangé : ${e.message}`);
    } finally {
      setOccupe(false);
    }
  };

  const nb = partage.fichiers.length;
  return (
    <Feuille
      titre="Catalogue reçu"
      onFermer={async () => {
        await viderPartage();
        onFini('');
      }}
    >
      <div className="bloc">
        <div>
          <strong>{nb ? `${nb} fichier${nb > 1 ? 's' : ''}` : 'Aucun fichier'}</strong>
          {partage.lienTrouve ? ` · lien : ${partage.lienTrouve}` : ''}
        </div>
        {partage.fichiers.slice(0, 6).map((f) => (
          <div key={f.name} className="aide" style={{ margin: 0 }}>
            {/pdf/i.test(f.type) || /\.pdf$/i.test(f.name) ? '📄' : '🖼️'} {f.name}
          </div>
        ))}
      </div>
      <div className="lab">À quel fournisseur ?</div>
      <Champ label="Chercher">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, ville…" />
      </Champ>
      <div className="liste-choix">
        {liste.map((f) => (
          <button key={f.id} type="button" className="choix-fourn" disabled={occupe} onClick={() => ranger(f)}>
            <strong>{f.nom}</strong>
            <span>{[f.ville, f.salon].filter(Boolean).join(' · ')}</span>
          </button>
        ))}
        {!liste.length && <div className="aide">Aucun fournisseur trouvé.</div>}
      </div>
      <div className="lab">Ou nouveau fournisseur</div>
      <div className="avec-bouton">
        <input value={nouveau} onChange={(e) => setNouveau(e.target.value)} placeholder="Nom du fournisseur" />
        <button type="button" className="petit-bouton" disabled={!nouveau.trim() || occupe} onClick={() => ranger({ nom: nouveau.trim(), categories: [], photos: [], catalogue: [] })}>
          Créer
        </button>
      </div>
      {occupe && <div className="aide">Rangement…</div>}
      {msg && <div className="aide">{msg}</div>}
    </Feuille>
  );
}
