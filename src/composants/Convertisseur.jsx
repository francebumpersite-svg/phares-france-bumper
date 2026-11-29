import { useEffect, useMemo, useState } from 'react';
import { useDonnees } from '../lib/donnees.jsx';
import {
  DEVISES,
  ajouterChange,
  changesEnCache,
  chargerChanges,
  dateTaux,
  notreTaux,
  supprimerChange,
  tableEffective,
  tauxEnCache,
  tauxTous,
  yuanPar
} from '../lib/taux.js';

const lire = (v) => {
  if (v == null || v === '') return null;
  const n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

function format(n, dec) {
  if (n == null || !Number.isFinite(n)) return '—';
  return new Intl.NumberFormat('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(n);
}
const DEV = Object.fromEntries(DEVISES.map((d) => [d.code, d]));
const jour = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' });
};

// Écart entre notre taux et l'officiel (en % : positif = on a eu moins de ¥ que l'officiel)
function ecart(reel, officiel) {
  if (!reel || !officiel) return null;
  return ((officiel - reel) / officiel) * 100;
}
function Ecart({ v }) {
  if (v == null) return null;
  const bon = v <= 2;
  const moyen = v > 2 && v <= 5;
  return (
    <span className={bon ? 'ecart bon' : moyen ? 'ecart moyen' : 'ecart cher'}>
      {v <= 0 ? `+${format(-v, 1)} % mieux que l'officiel` : `−${format(v, 1)} % vs officiel`}
    </span>
  );
}

// Taux officiel « ¥ pour 1 unité » à partir de la table 1 € = x
const yuanOfficiel = (t, code) => (t?.CNY && t?.[code] ? t.CNY / t[code] : null);

// Petite pastille dans la bande noire
export function PastilleTaux({ onOuvrir }) {
  const [t, setT] = useState(() => tauxEnCache());
  const [ch, setCh] = useState(() => changesEnCache());
  useEffect(() => {
    let actif = true;
    tauxTous().then((x) => actif && x && setT(x));
    chargerChanges().then((x) => actif && setCh(x));
    const maj = () => setCh(changesEnCache());
    window.addEventListener('changes-maj', maj);
    return () => {
      actif = false;
      window.removeEventListener('changes-maj', maj);
    };
  }, []);
  const notre = notreTaux(ch);
  return (
    <button type="button" className="bande-taux" onClick={onOuvrir} aria-label="Ouvrir le convertisseur et le carnet des changes">
      <span className="bande-taux-icone" aria-hidden="true">
        ⇄
      </span>
      <span className="bande-taux-texte">
        {notre.EUR ? (
          <>
            <strong>1 € = {format(notre.EUR.taux, 2)} ¥</strong>
            <span> notre taux{t?.CNY ? ` · officiel ${format(t.CNY, 2)}` : ''}</span>
          </>
        ) : t?.CNY ? (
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

function FormChange({ officiel, onFini }) {
  const [donne, setDonne] = useState('');
  const [devD, setDevD] = useState('EUR');
  const [recu, setRecu] = useState('');
  const [devR, setDevR] = useState('CNY');
  const [lieu, setLieu] = useState('');
  const [msg, setMsg] = useState('');
  const [occupe, setOccupe] = useState(false);
  const a = lire(donne);
  const b = lire(recu);
  const taux = a && b ? b / a : null; // 1 devD = taux devR
  const tauxOff = officiel?.[devD] && officiel?.[devR] ? officiel[devR] / officiel[devD] : null;
  const e = taux && tauxOff ? ((tauxOff - taux) / tauxOff) * 100 : null;
  const choix = (val, set, exclu) => (
    <div className="conv-mini-choix">
      {DEVISES.filter((d) => d.code !== exclu).map((d) => (
        <button key={d.code} type="button" className={val === d.code ? 'mini on' : 'mini'} onClick={() => set(d.code)}>
          {d.drapeau} {d.symbole}
        </button>
      ))}
    </div>
  );
  return (
    <div className="carnet-form">
      <div className="carnet-etape">
        <span className="carnet-num">1</span> Ce que tu as <strong>donné</strong>
      </div>
      {choix(devD, (c) => (setDevD(c), c === devR && setDevR(c === 'CNY' ? 'EUR' : 'CNY')), null)}
      <input className="carnet-champ" value={donne} onChange={(e2) => setDonne(e2.target.value)} inputMode="decimal" placeholder={`Ex. 1000 ${DEV[devD].symbole}`} aria-label="Montant donné" />
      <div className="carnet-etape">
        <span className="carnet-num">2</span> Ce que tu as <strong>reçu</strong>
      </div>
      {choix(devR, setDevR, devD)}
      <input className="carnet-champ" value={recu} onChange={(e2) => setRecu(e2.target.value)} inputMode="decimal" placeholder={`Ex. 7650 ${DEV[devR].symbole}`} aria-label="Montant reçu" />
      <input className="carnet-champ petit" value={lieu} onChange={(e2) => setLieu(e2.target.value)} placeholder="Où ? (banque, bureau de change, Alipay…) — facultatif" aria-label="Lieu du change" />
      {taux != null && (
        <div className="carnet-resultat">
          <div>
            Ton taux : <strong>1 {DEV[devD].symbole} = {format(taux, devR === 'IDR' ? 2 : 4)} {DEV[devR].symbole}</strong>
          </div>
          {e != null && <Ecart v={e} />}
        </div>
      )}
      {msg && <div className="aide">{msg}</div>}
      <div className="carnet-boutons">
        <button type="button" className="conv-maj" onClick={onFini}>
          Annuler
        </button>
        <button
          type="button"
          className="carnet-ok"
          disabled={!taux || occupe}
          onClick={async () => {
            setOccupe(true);
            setMsg('');
            try {
              const officielY = devD === 'CNY' || devR === 'CNY' ? yuanOfficiel(officiel, devD !== 'CNY' ? devD : devR) : null;
              await ajouterChange({
                donne_montant: a,
                donne_devise: devD,
                recu_montant: b,
                recu_devise: devR,
                taux_officiel: officielY,
                lieu: lieu.trim() || null
              });
              onFini(true);
            } catch (err) {
              setMsg(`Pas enregistré : ${err.message}`);
            } finally {
              setOccupe(false);
            }
          }}
        >
          {occupe ? '…' : 'Enregistrer le change'}
        </button>
      </div>
    </div>
  );
}

export function Convertisseur({ onFermer }) {
  const d = useDonnees();
  const [officiel, setOfficiel] = useState(() => tauxEnCache());
  const [changes, setChanges] = useState(() => changesEnCache());
  const [chargement, setChargement] = useState(false);
  const [source, setSource] = useState('CNY');
  const [montant, setMontant] = useState('1000');
  const [mode, setMode] = useState('notre');
  const [form, setForm] = useState(false);

  const recharger = async (forcer) => {
    setChargement(true);
    const [x, c] = await Promise.all([tauxTous(forcer), chargerChanges()]);
    if (x) setOfficiel(x);
    setChanges(c);
    window.dispatchEvent(new Event('changes-maj'));
    setChargement(false);
  };
  useEffect(() => {
    recharger(false);
  }, []);

  const notre = useMemo(() => notreTaux(changes), [changes]);
  const aNotre = Object.keys(notre).length > 0;
  const t = mode === 'notre' && aNotre ? tableEffective(officiel, notre) : officiel;
  const valeur = lire(montant);
  const dev = DEV[source];
  const enEuro = valeur != null && t?.[source] ? valeur / t[source] : null;
  const autres = DEVISES.filter((x) => x.code !== source);
  const nomDe = (id) => d.equipe?.find((p) => p.id === id)?.nom || '—';
  const moi = d.profil?.id;
  const patron = !!d.profil?.est_patron;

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
          <div className="conv-mode" role="tablist" aria-label="Quel taux utiliser">
            <button type="button" role="tab" aria-selected={mode === 'notre'} className={mode === 'notre' ? 'on' : ''} onClick={() => setMode('notre')}>
              Notre taux
            </button>
            <button type="button" role="tab" aria-selected={mode === 'officiel'} className={mode === 'officiel' ? 'on' : ''} onClick={() => setMode('officiel')}>
              Taux officiel
            </button>
          </div>
          {mode === 'notre' && !aNotre && <div className="conv-sous">Aucun change noté pour l'instant : c'est le taux officiel qui est utilisé.</div>}
          <div className="conv-choix" role="tablist" aria-label="Devise de départ">
            {DEVISES.map((x) => (
              <button
                key={x.code}
                type="button"
                role="tab"
                aria-selected={source === x.code}
                className={source === x.code ? 'conv-puce on' : 'conv-puce'}
                onClick={() => setSource(x.code)}
              >
                <span aria-hidden="true">{x.drapeau}</span> {x.code}
              </button>
            ))}
          </div>
          <label className="conv-saisie">
            <span className="conv-symbole">{dev.symbole}</span>
            <input value={montant} onChange={(e) => setMontant(e.target.value)} inputMode="decimal" aria-label={`Montant en ${dev.nom}`} onFocus={(e) => e.target.select()} />
          </label>
          <div className="conv-sous">{dev.nom}</div>
        </div>

        <div className="conv-liste">
          {autres.map((x) => {
            const v = enEuro != null && t?.[x.code] ? enEuro * t[x.code] : null;
            const unite = t?.[source] && t?.[x.code] ? t[x.code] / t[source] : null;
            const estNotre = mode === 'notre' && (t?.notre?.[x.code] || t?.notre?.[source] || ((x.code === 'CNY' || source === 'CNY') && t?.notre?.EUR && (x.code === 'EUR' || source === 'EUR')));
            return (
              <div key={x.code} className={x.code === 'EUR' ? 'conv-ligne euro' : 'conv-ligne'}>
                <div className="conv-drapeau" aria-hidden="true">
                  {x.drapeau}
                </div>
                <div className="conv-infos">
                  <div className="conv-nom">{x.nom}</div>
                  <div className="conv-unite">
                    1 {dev.symbole} = {unite != null ? format(unite, x.code === 'IDR' ? 2 : 4) : '—'} {x.symbole}
                    {estNotre && <span className="tag-notre">notre taux</span>}
                  </div>
                </div>
                <div className="conv-valeur">
                  {format(v, x.dec)} <span>{x.symbole}</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="conv-pied">
          <span>
            {officiel?.date ? `Officiel du ${dateTaux(officiel.date)} · ${officiel.source === 'BCE' ? 'Banque centrale européenne' : officiel.source}` : 'Taux officiel indisponible'}
            {officiel?.MAD ? ' · dirham : open.er-api.com' : ''}
          </span>
          <button type="button" className="conv-maj" onClick={() => recharger(true)} disabled={chargement}>
            {chargement ? '…' : 'Mettre à jour'}
          </button>
        </div>

        <div className="carnet">
          <div className="carnet-tete">
            <div>
              <div className="carnet-titre">Carnet des changes</div>
              <div className="carnet-aide">À chaque change, note ce que tu as donné et reçu : le dernier change devient « notre taux ».</div>
            </div>
          </div>
          {form ? (
            <FormChange
              officiel={officiel}
              onFini={(ok) => {
                setForm(false);
                if (ok) recharger(false);
              }}
            />
          ) : (
            <button type="button" className="carnet-ajout" onClick={() => setForm(true)}>
              + J'ai changé de l'argent
            </button>
          )}
          {changes.length > 0 && (
            <div className="carnet-liste">
              {changes.slice(0, 30).map((ch) => {
                const y = yuanPar(ch);
                const off = ch.taux_officiel ? Number(ch.taux_officiel) : null;
                const e = y && off ? ecart(y.taux, off) : null;
                return (
                  <div key={ch.id} className="carnet-ligne">
                    <div className="carnet-l1">
                      <strong>
                        {format(Number(ch.donne_montant), DEV[ch.donne_devise].dec)} {DEV[ch.donne_devise].symbole} → {format(Number(ch.recu_montant), DEV[ch.recu_devise].dec)} {DEV[ch.recu_devise].symbole}
                      </strong>
                      {(ch.par === moi || patron) && (
                        <button
                          type="button"
                          className="carnet-suppr"
                          aria-label="Supprimer ce change"
                          onClick={async () => {
                            if (!window.confirm('Supprimer ce change du carnet ?')) return;
                            try {
                              await supprimerChange(ch.id);
                              recharger(false);
                            } catch (err) {
                              window.alert(err.message);
                            }
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                    <div className="carnet-l2">
                      {y ? `1 ${DEV[y.devise].symbole} = ${format(y.taux, 4)} ¥` : `1 ${DEV[ch.donne_devise].symbole} = ${format(Number(ch.recu_montant) / Number(ch.donne_montant), 4)} ${DEV[ch.recu_devise].symbole}`}
                      {e != null && <Ecart v={e} />}
                    </div>
                    <div className="carnet-l3">
                      {jour(ch.cree_le)} · {nomDe(ch.par)}
                      {ch.lieu ? ` · ${ch.lieu}` : ''}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
