// Flèche ronde en bas à droite : apparaît quand on est descendu dans une liste, remonte tout en haut d'un geste.
import { useEffect, useState } from 'react';

export default function RemonterHaut() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const verifier = () => setVisible(window.scrollY > 600);
    verifier();
    window.addEventListener('scroll', verifier, { passive: true });
    return () => window.removeEventListener('scroll', verifier);
  }, []);
  if (!visible) return null;
  return (
    <button type="button" className="haut-page" aria-label="Remonter en haut de la liste" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
        <path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
