import { useEffect, useMemo, useState } from 'react';
import { DEVISES, dateTaux, tauxEnCache, tauxTous } from '../lib/taux.js';

const lire = (v) => {
  const n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

function format(n, dec) {
  if (n == null || !Number.isFinite(n)) return '—';
  return new Intl.NumberFormat('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(n);
}

// Petite pastille dans la bande noire : « 1 € = 7,29 ¥ »
export function PastilleTaux({ onOuvrir }) {
  const [t, setT] = useState(() => tauxEnCache());
  useEffect(() => {
    let actif = true;
    tauxTous().then((x) => actif && x && setT(x));
    return () => {
      actif = false;
    };
  }, []);
  return (
    <button type="button" className="bande-taux" onClick={onOuvrir} aria-label="Ouvrir le convertisseur de devises">
      <span className="bande-taux-icone" aria-hidden="true">
        ⇄
      </span>
      <span className="bande-taux-texte">
        {t?.CNY ? (
          <>
            <strong>1 € = {format(t.CNY, 2)} ¥</strong>
            {t.USD && <span> · 1 $ = {format(t.CNY / t.USD, 2)} ¥</span>}
          </>
        ) : (
          <strong>Taux du jour…</strong>
        )}
      </span>
      <span className="bande-taux-cta">Convertir ›</span>
    </button>
  );
}

export function Convertisseur({ onFermer }) {
  const [t, setT] = useState(() => tauxEnCache());
  const [chargement, setChargement] = useState(false);
  const [source, setSource] = useState('CNY');
  const [montant, setMontant] = useState('1000');

  const recharger = async (forcer) => {
    setChargement(true);
    const x = await tauxTous(forcer);
    if (x) setT(x);
    setChargement(false);
  };
  useEffect(() => {
    recharger(false);
  }, []);

  const valeur = lire(montant);
  const dev = DEVISES.find((d) => d.code === source);
  const enEuro = valeur != null && t?.[source] ? valeur / t[source] : null;
  const autres = useMemo(() => DEVISES.filter((d) => d.code !== source), [source]);

  return (
    <div className="voile conv-voile" onClick={onFermer}>
      <div className="conv" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Convertisseur de devises">
        <div className="conv-haut">
          <div className="conv-titre">
            <span>Convertisseur</span>
            <button type="button" className="conv-fermer" onClick={onFermer} aria-label="Fermer">
              ✕
            </button>
          </div>
          <div className="conv-choix" role="tablist" aria-label="Devise de départ">
            {DEVISES.map((d) => (
              <button
                key={d.code}
                type="button"
                role="tab"
                aria-selected={source === d.code}
                className={source === d.code ? 'conv-puce on' : 'conv-puce'}
                onClick={() => setSource(d.code)}
              >
                <span aria-hidden="true">{d.drapeau}</span> {d.code}
              </button>
            ))}
          </div>
          <label className="conv-saisie">
            <span className="conv-symbole">{dev.symbole}</span>
            <input
              value={montant}
              onChange={(e) => setMontant(e.target.value)}
              inputMode="decimal"
              aria-label={`Montant en ${dev.nom}`}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <div className="conv-sous">{dev.nom}</div>
        </div>

        <div className="conv-liste">
          {autres.map((d) => {
            const v = enEuro != null && t?.[d.code] ? enEuro * t[d.code] : null;
            const unite = t?.[source] && t?.[d.code] ? t[d.code] / t[source] : null;
            return (
              <div key={d.code} className={d.code === 'EUR' ? 'conv-ligne euro' : 'conv-ligne'}>
                <div className="conv-drapeau" aria-hidden="true">
                  {d.drapeau}
                </div>
                <div className="conv-infos">
                  <div className="conv-nom">{d.nom}</div>
                  <div className="conv-unite">
                    1 {dev.symbole} = {unite != null ? format(unite, d.code === 'IDR' ? 2 : 4) : '—'} {d.symbole}
                  </div>
                </div>
                <div className="conv-valeur">
                  {format(v, d.dec)} <span>{d.symbole}</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="conv-pied">
          <span>
            {t?.date ? `Taux du ${dateTaux(t.date)} · ${t.source === 'BCE' ? 'Banque centrale européenne' : t.source}` : 'Taux indisponible'}
            {t?.MAD ? ' · dirham : open.er-api.com' : ''}
          </span>
          <button type="button" className="conv-maj" onClick={() => recharger(true)} disabled={chargement}>
            {chargement ? '…' : 'Mettre à jour'}
          </button>
        </div>
      </div>
    </div>
  );
}
