// Erreur « morceau de l'appli introuvable » après une mise à jour (ancienne version encore ouverte)
export function estErreurMiseAJour(e) {
  const m = String(e?.message || e || '');
  return /Importing a module script failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Unable to preload CSS/i.test(m);
}

// Recharge l'appli (nouvelle version) au plus une fois par minute ; renvoie true si c'était bien ce cas
export function rechargerApresMiseAJour(e) {
  if (!estErreurMiseAJour(e)) return false;
  const cle = 'recharge-mise-a-jour';
  let dernier = 0;
  try {
    dernier = Number(sessionStorage.getItem(cle) || 0);
    if (Date.now() - dernier < 60000) return false;
    sessionStorage.setItem(cle, String(Date.now()));
  } catch {
    /* rien */
  }
  window.alert("L'appli vient d'être mise à jour : elle va se recharger.\n\nRefais ensuite ta manipulation (PDF, liste…).");
  window.location.reload();
  return true;
}
