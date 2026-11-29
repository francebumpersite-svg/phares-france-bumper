// Taux de change euro → yuan (CNY), source Banque centrale européenne (via frankfurter.dev).
// Gardé en mémoire sur l'appareil : si le réseau ne répond pas, on reprend le dernier taux connu.
const CLE = 'taux-eur-cny';
const SIX_HEURES = 6 * 3600 * 1000;

function lireCache() {
  try {
    return JSON.parse(localStorage.getItem(CLE) || 'null');
  } catch {
    return null;
  }
}

async function chercher(url, lire) {
  const ctrl = new AbortController();
  const minuteur = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if (!r.ok) return null;
    return lire(await r.json());
  } catch {
    return null;
  } finally {
    clearTimeout(minuteur);
  }
}

export async function tauxEurCny() {
  const cache = lireCache();
  if (cache && Date.now() - cache.lu < SIX_HEURES) return cache;
  const t =
    (await chercher('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=CNY', (j) =>
      j?.rates?.CNY ? { taux: Number(j.rates.CNY), date: j.date, source: 'BCE' } : null
    )) ||
    (await chercher('https://open.er-api.com/v6/latest/EUR', (j) =>
      j?.rates?.CNY ? { taux: Number(j.rates.CNY), date: (j.time_last_update_utc || '').slice(5, 16), source: 'ER-API' } : null
    ));
  if (t) {
    const val = { ...t, lu: Date.now() };
    try {
      localStorage.setItem(CLE, JSON.stringify(val));
    } catch {
      /* rien */
    }
    return val;
  }
  return cache; // dernier taux connu (peut être null)
}

export function dateTaux(d) {
  if (!d) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : d;
}

// Tous les taux pour le convertisseur (base 1 € ). BCE pour ¥, $ et roupie ; le dirham vient
// d'open.er-api.com car la BCE ne le publie pas.
const CLE_TOUS = 'taux-convertisseur';
export const DEVISES = [
  { code: 'CNY', nom: 'Yuan (renminbi)', symbole: '¥', drapeau: '🇨🇳', dec: 2 },
  { code: 'EUR', nom: 'Euro', symbole: '€', drapeau: '🇪🇺', dec: 2 },
  { code: 'USD', nom: 'Dollar américain', symbole: '$', drapeau: '🇺🇸', dec: 2 },
  { code: 'MAD', nom: 'Dirham marocain', symbole: 'DH', drapeau: '🇲🇦', dec: 2 },
  { code: 'IDR', nom: 'Roupie indonésienne', symbole: 'Rp', drapeau: '🇮🇩', dec: 0 }
];

export function tauxEnCache() {
  try {
    return JSON.parse(localStorage.getItem(CLE_TOUS) || 'null');
  } catch {
    return null;
  }
}

export async function tauxTous(forcer = false) {
  const cache = tauxEnCache();
  if (!forcer && cache && Date.now() - cache.lu < SIX_HEURES) return cache;
  const bce = await chercher('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=CNY,USD,IDR', (j) =>
    j?.rates?.CNY ? { CNY: j.rates.CNY, USD: j.rates.USD, IDR: j.rates.IDR, date: j.date } : null
  );
  const er = await chercher('https://open.er-api.com/v6/latest/EUR', (j) =>
    j?.rates?.MAD ? { CNY: j.rates.CNY, USD: j.rates.USD, IDR: j.rates.IDR, MAD: j.rates.MAD, maj: j.time_last_update_unix } : null
  );
  if (!bce && !er) return cache;
  const t = {
    EUR: 1,
    CNY: bce?.CNY ?? er?.CNY ?? cache?.CNY,
    USD: bce?.USD ?? er?.USD ?? cache?.USD,
    IDR: bce?.IDR ?? er?.IDR ?? cache?.IDR,
    MAD: er?.MAD ?? cache?.MAD,
    date: bce?.date ?? (er?.maj ? new Date(er.maj * 1000).toISOString().slice(0, 10) : cache?.date),
    source: bce ? 'BCE' : 'open.er-api',
    lu: Date.now()
  };
  try {
    localStorage.setItem(CLE_TOUS, JSON.stringify(t));
  } catch {
    /* rien */
  }
  return t;
}
