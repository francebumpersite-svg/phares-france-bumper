// Flèches rondes en bas à droite : ↑ remonte tout en haut, ↓ descend tout en bas, d'un geste.
// Marchent sur la page et aussi dans les fenêtres (listes envoyées, fiches…) : on fait défiler ce qui est ouvert.
import { useEffect, useState } from 'react';

// Ce qui défile en ce moment : la dernière fenêtre ouverte, sinon la page
function zone() {
  const corps = [...document.querySelectorAll('.voile .feuille-corps')].pop();
  return corps && corps.scrollHeight > corps.clientHeight + 10 ? corps : null;
}
function position() {
  const z = zone();
  if (z) return { haut: z.scrollTop, bas: z.scrollHeight - z.clientHeight - z.scrollTop, fenetre: true };
  const doc = document.documentElement;
  return { haut: window.scrollY, bas: doc.scrollHeight - window.innerHeight - window.scrollY, fenetre: !!document.querySelector('.voile') };
}

// Hauteur de la barre fixée en bas de l'écran (boutons « Importer un PDF »…), pour placer les flèches au-dessus
function hauteurBarre() {
  const b = document.querySelector('.barre, .etq-pied');
  return b ? Math.round(b.getBoundingClientRect().height) : 0;
}

export default function RemonterHaut() {
  const [etat, setEtat] = useState({ haut: 0, bas: 0, fenetre: false, barre: 0 });
  useEffect(() => {
    let attente = 0;
    const verifier = () => {
      if (attente) return;
      attente = requestAnimationFrame(() => {
        attente = 0;
        const p = { ...position(), barre: hauteurBarre() };
        // La fin de la page passe au-dessus de la barre ET des flèches : rien n'est caché dessous
        document.documentElement.style.setProperty('--bas-page', `${Math.max(110, p.barre + 140)}px`);
        setEtat((e) =>
          (e.haut > 300) === (p.haut > 300) && (e.bas > 300) === (p.bas > 300) && e.fenetre === p.fenetre && e.barre === p.barre ? e : p
        );
      });
    };
    verifier();
    // « capture » : on entend aussi le défilement à l'intérieur des fenêtres
    document.addEventListener('scroll', verifier, { passive: true, capture: true });
    window.addEventListener('resize', verifier);
    const obs = new MutationObserver(verifier);
    obs.observe(document.body, { childList: true, subtree: true });
    return () => {
      document.removeEventListener('scroll', verifier, { capture: true });
      window.removeEventListener('resize', verifier);
      obs.disconnect();
      cancelAnimationFrame(attente);
    };
  }, []);

  const aller = (versBas) => {
    const z = zone();
    if (z) z.scrollTo({ top: versBas ? z.scrollHeight : 0, behavior: 'smooth' });
    else if (!document.querySelector('.voile')) window.scrollTo({ top: versBas ? document.documentElement.scrollHeight : 0, behavior: 'smooth' });
  };
  // Dans une fenêtre qui ne défile pas, rien à montrer
  if (etat.fenetre && !zone()) return null;
  const haut = etat.haut > 300;
  const bas = etat.bas > 300;
  if (!haut && !bas) return null;
  return (
    <div
      className={`fleches-page${etat.fenetre ? ' dans-fenetre' : ''}`}
      style={!etat.fenetre && etat.barre ? { bottom: `calc(${etat.barre + 12}px + env(safe-area-inset-bottom, 0px))` } : undefined}
    >
      {haut && (
        <button type="button" className="haut-page" aria-label="Remonter tout en haut" onClick={() => aller(false)}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
      {bas && (
        <button type="button" className="haut-page" aria-label="Descendre tout en bas" onClick={() => aller(true)}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <path d="M12 5v14M5 12l7 7 7-7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
    </div>
  );
}
