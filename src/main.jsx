import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.jsx';
import { rechargerApresMiseAJour } from './lib/miseAJour.js';
import './styles.css';

registerSW({ immediate: true });

// Après une mise à jour de l'appli, une page restée ouverte peut chercher un morceau de l'ancienne
// version qui n'existe plus (« Importing a module script failed ») : on recharge l'appli une fois.
window.addEventListener('vite:preloadError', (e) => {
  if (rechargerApresMiseAJour(e.payload)) e.preventDefault();
});
window.addEventListener('unhandledrejection', (e) => {
  if (rechargerApresMiseAJour(e.reason)) e.preventDefault();
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
