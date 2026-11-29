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
