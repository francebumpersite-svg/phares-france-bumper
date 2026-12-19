// « Nouveau dans l'appli » : explique à Moussa (et aux autres comptes visés) comment utiliser chaque changement.
// S'ouvre tout seul tant qu'une nouveauté n'a pas été lue (mémorisé dans le téléphone), ou depuis la notification.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { Feuille } from './ui.jsx';
import { ActiverNotif } from '../ecrans/PhotosAPrendre.jsx';

const CLE = 'nouveautes-vues';

export default function Nouveautes({ userId, role, actif, forcer, onForcerFini, onOuvrir }) {
  const [liste, setListe] = useState([]);
  const [ouvert, setOuvert] = useState(false);
  const cle = `${CLE}:${userId}`;

  const charger = useCallback(async () => {
    if (!actif || !userId) return;
    const { data } = await supabase.from('nouveautes').select('*').order('cree_le', { ascending: false }).limit(30);
    const toutes = (data || []).filter((n) => (n.roles || []).includes(role));
    let vues;
    try {
      vues = JSON.parse(localStorage.getItem(cle) || 'null');
    } catch {
      vues = null;
    }
    const pasLues = toutes.filter((n) => !(vues || []).includes(n.id));
    setListe(forcer ? toutes.slice(0, 10) : pasLues);
    if (pasLues.length || forcer) setOuvert(true);
  }, [actif, userId, role, cle, forcer]);

  useEffect(() => {
    charger();
    const f = () => document.visibilityState === 'visible' && charger();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [charger]);

  function fermer() {
    try {
      const vues = JSON.parse(localStorage.getItem(cle) || '[]') || [];
      localStorage.setItem(cle, JSON.stringify([...new Set([...vues, ...liste.map((n) => n.id)])].slice(-200)));
    } catch {
      /* rien */
    }
    setOuvert(false);
    onForcerFini?.();
  }

  if (!ouvert || !liste.length) return null;
  return (
    <Feuille
      titre="🆕 Nouveau dans l’appli"
      onFermer={fermer}
      pied={
        <button type="button" className="btn btn-rouge btn-plein" onClick={fermer}>
          J’ai compris
        </button>
      }
    >
      <ActiverNotif libelle="🔔 Recevoir une notification à chaque nouveauté" />
      <div style={{ display: 'grid', gap: 12 }}>
        {liste.map((n) => (
          <div key={n.id} className="bloc">
            <h4 style={{ fontSize: 17 }}>{n.titre}</h4>
            <div style={{ whiteSpace: 'pre-line', fontSize: 15, lineHeight: 1.45 }}>{n.texte}</div>
            <div className="details" style={{ marginTop: 6 }}>
              {new Date(n.cree_le).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })}
            </div>
            {n.onglet && (
              <button
                type="button"
                className="btn"
                style={{ marginTop: 8, width: '100%' }}
                onClick={() => {
                  fermer();
                  onOuvrir(n.onglet);
                }}
              >
                Ouvrir pour essayer →
              </button>
            )}
          </div>
        ))}
      </div>
    </Feuille>
  );
}
