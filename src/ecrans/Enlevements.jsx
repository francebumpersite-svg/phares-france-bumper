// Onglet « Enlèvement pare-choc » : Mehdi note chaque enlèvement chez un fournisseur (VSI, Chimirec…)
// avec la date (aujourd'hui par défaut) et les quantités de pare-chocs, phares, capots et ailes.
// Le patron voit combien a été récupéré chaque semaine, au total et par fournisseur.
import { useEffect, useMemo, useState } from 'react';
import { useDonnees } from '../lib/donnees.jsx';
import { appelFonction, supabase } from '../lib/supabase.js';
import { Champ, Feuille, Segments, Vide } from '../composants/ui.jsx';

const FOURNISSEURS = ['VSI', 'Chimirec'];
const PIECES = [
  ['pare_chocs', 'Pare-chocs'],
  ['phares', 'Phares'],
  ['capots', 'Capots'],
  ['ailes', 'Ailes']
];
const BLEU = '#1c64d1';

const aujourdhui = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const maintenant = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const hhmm = (h) => (h ? String(h).slice(0, 5).replace(':', 'h') : '');
const jjmm = (iso) => {
  const [a, m, j] = iso.split('-');
  return `${j}/${m}/${a}`;
};
const jourSemaine = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long' });
// Lundi de la semaine d'une date (AAAA-MM-JJ)
function lundi(iso) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function dimanche(lundiIso) {
  const d = new Date(`${lundiIso}T12:00:00`);
  d.setDate(d.getDate() + 6);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}
const vide = () => ({ pare_chocs: 0, phares: 0, capots: 0, ailes: 0 });
const somme = (lignes) => lignes.reduce((t, l) => ({ pare_chocs: t.pare_chocs + l.pare_chocs, phares: t.phares + l.phares, capots: t.capots + l.capots, ailes: t.ailes + l.ailes }), vide());
const texteQtes = (q) =>
  PIECES.filter(([k]) => q[k] > 0)
    .map(([k, l]) => `${q[k]} ${l.toLowerCase()}`)
    .join(' · ') || 'rien';

export default function Enlevements() {
  const d = useDonnees();
  const role = d.profil?.role;
  const peutAjouter = role === 'admin' || role === 'vendeur';
  const [lignes, setLignes] = useState(null);
  const [erreur, setErreur] = useState('');
  const [fiche, setFiche] = useState(null); // {} = nouvel enlèvement, sinon la ligne à modifier
  const [filtre, setFiltre] = useState(''); // '' = tous les fournisseurs
  const [envoi, setEnvoi] = useState(null); // enlèvement dont on envoie le récap au fournisseur

  async function charger() {
    const { data, error } = await supabase
      .from('enlevements')
      .select('*')
      .order('date', { ascending: false })
      .order('heure', { ascending: false, nullsFirst: false })
      .order('cree_le', { ascending: false })
      .limit(1000);
    if (error) return setErreur(error.message);
    setErreur('');
    setLignes(data || []);
  }
  useEffect(() => {
    charger();
  }, []);

  const fournisseurs = useMemo(() => [...new Set([...FOURNISSEURS, ...(lignes || []).map((l) => l.fournisseur)])], [lignes]);
  const vues = useMemo(() => (lignes || []).filter((l) => !filtre || l.fournisseur === filtre), [lignes, filtre]);

  // Regroupement par semaine (lundi → dimanche), la plus récente en premier
  const semaines = useMemo(() => {
    const m = new Map();
    for (const l of vues) {
      const k = lundi(l.date);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(l);
    }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [vues]);

  const cetteSemaine = lundi(aujourdhui());
  const totalSemaine = somme(vues.filter((l) => lundi(l.date) === cetteSemaine));

  return (
    <>
      <main>
        {erreur && <div className="bandeau erreur">Chargement impossible : {erreur}</div>}

        <div className="bloc" style={{ marginBottom: 12, borderColor: BLEU }}>
          <div className="lab" style={{ marginTop: 0, color: BLEU }}>
            Cette semaine (du {jjmm(cetteSemaine).slice(0, 5)} au {dimanche(cetteSemaine)}){filtre ? ` · ${filtre}` : ''}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6, textAlign: 'center' }}>
            {PIECES.map(([k, l]) => (
              <div key={k}>
                <div style={{ fontSize: 26, fontWeight: 900, color: BLEU }}>{totalSemaine[k]}</div>
                <div style={{ fontSize: 12, color: 'var(--texte-2)' }}>{l}</div>
              </div>
            ))}
          </div>
        </div>

        {peutAjouter && (
          <button type="button" className="btn btn-plein" style={{ background: BLEU, borderColor: BLEU, color: '#fff', marginBottom: 12 }} onClick={() => setFiche({})}>
            + Nouvel enlèvement
          </button>
        )}

        {fournisseurs.length > 1 && (
          <div className="puces" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
            <button type="button" className={!filtre ? 'puce on' : 'puce'} onClick={() => setFiltre('')}>
              Tous
            </button>
            {fournisseurs.map((f) => (
              <button key={f} type="button" className={filtre === f ? 'puce on' : 'puce'} onClick={() => setFiltre(f)}>
                {f}
              </button>
            ))}
          </div>
        )}

        {lignes && !vues.length && (
          <Vide titre="Aucun enlèvement" texte={peutAjouter ? 'Appuie sur « + Nouvel enlèvement » après chaque passage chez un fournisseur.' : 'Les enlèvements notés apparaîtront ici.'} />
        )}

        {semaines.map(([lun, ls]) => {
          const t = somme(ls);
          const parFourn = fournisseurs.map((f) => [f, somme(ls.filter((l) => l.fournisseur === f))]).filter(([, q]) => PIECES.some(([k]) => q[k] > 0));
          return (
            <div key={lun} className="bloc" style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                <strong style={{ color: BLEU }}>
                  Semaine du {jjmm(lun).slice(0, 5)} au {dimanche(lun)}
                </strong>
                <span style={{ fontSize: 13, color: 'var(--texte-2)' }}>
                  {ls.length} enlèvement{ls.length > 1 ? 's' : ''}
                </span>
              </div>
              <div style={{ fontWeight: 800, margin: '4px 0' }}>Total : {texteQtes(t)}</div>
              {!filtre && parFourn.length > 1 && (
                <div style={{ fontSize: 13, color: 'var(--texte-2)', marginBottom: 6 }}>
                  {parFourn.map(([f, q]) => (
                    <div key={f}>
                      {f} : {texteQtes(q)}
                    </div>
                  ))}
                </div>
              )}
              <div className="liste" style={{ gap: 6 }}>
                {ls.map((l) => (
                  <button type="button" key={l.id} className="carte" style={{ textAlign: 'left', width: '100%' }} onClick={() => setFiche(l)}>
                    <div className="corps">
                      <div className="titre">
                        {jourSemaine(l.date)} {jjmm(l.date)}
                        {l.heure ? ` à ${hhmm(l.heure)}` : ''} · {l.fournisseur}
                      </div>
                      <div style={{ fontSize: 14, marginTop: 2 }}>{texteQtes(l)}</div>
                      <div style={{ fontSize: 12, color: 'var(--texte-2)', marginTop: 2 }}>
                        {l.par_nom ? `Par ${l.par_nom}` : ''}
                        {l.note ? ` · ${l.note}` : ''}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </main>

      {fiche && (
        <FicheEnlevement
          l={fiche}
          fournisseurs={fournisseurs}
          monNom={d.profil?.nom || ''}
          peutModifier={!fiche.id || role === 'admin' || fiche.par === d.profil?.id}
          onFermer={() => setFiche(null)}
          onFait={(ligne) => {
            setFiche(null);
            charger();
            if (ligne) setEnvoi(ligne);
          }}
          onEnvoyer={(ligne) => {
            setFiche(null);
            setEnvoi(ligne);
          }}
        />
      )}
      {envoi && <EnvoiFournisseur e={envoi} monNom={d.profil?.nom || ''} peutEcrire={peutAjouter} onFermer={() => setEnvoi(null)} />}
    </>
  );
}

function FicheEnlevement({ l, fournisseurs, monNom, peutModifier, onFermer, onFait, onEnvoyer }) {
  const nouveau = !l.id;
  const [x, setX] = useState(() => ({ date: aujourdhui(), heure: maintenant(), fournisseur: 'VSI', ...vide(), note: '', ...l, ...(l.heure ? { heure: String(l.heure).slice(0, 5) } : {}) }));
  const [autre, setAutre] = useState(!fournisseurs.includes(l.fournisseur || 'VSI') ? l.fournisseur : '');
  const [occupe, setOccupe] = useState(false);
  const choix = fournisseurs.includes(x.fournisseur) && !autre ? x.fournisseur : 'autre';

  const qte = (k, delta) => setX((y) => ({ ...y, [k]: Math.max(0, (Number(y[k]) || 0) + delta) }));

  async function enregistrer() {
    const fournisseur = choix === 'autre' ? autre.trim() : x.fournisseur;
    if (!fournisseur) return window.alert('Choisis le fournisseur.');
    if (!PIECES.some(([k]) => Number(x[k]) > 0)) return window.alert('Mets au moins une quantité.');
    setOccupe(true);
    const ligne = {
      date: x.date || aujourdhui(),
      heure: x.heure || null,
      fournisseur,
      pare_chocs: Number(x.pare_chocs) || 0,
      phares: Number(x.phares) || 0,
      capots: Number(x.capots) || 0,
      ailes: Number(x.ailes) || 0,
      note: x.note?.trim() || null
    };
    const res = nouveau
      ? await supabase
          .from('enlevements')
          .insert({ ...ligne, par_nom: monNom || null })
          .select('*')
          .single()
      : await supabase.from('enlevements').update(ligne).eq('id', l.id);
    setOccupe(false);
    if (res.error) return window.alert(`Enregistrement impossible : ${res.error.message}`);
    // Prévient le patron sur son téléphone (notification)
    if (nouveau && res.data?.id) appelFonction('notif-enlevement', { id: res.data.id }).catch(() => {});
    // Nouvel enlèvement : on propose tout de suite d'envoyer le récap au fournisseur
    onFait(nouveau ? res.data : null);
  }

  async function supprimer() {
    if (!window.confirm('Supprimer cet enlèvement ?')) return;
    const { error } = await supabase.from('enlevements').delete().eq('id', l.id);
    if (error) return window.alert(`Suppression impossible : ${error.message}`);
    onFait();
  }

  return (
    <Feuille
      titre={nouveau ? 'Nouvel enlèvement' : 'Enlèvement'}
      onFermer={onFermer}
      pied={
        peutModifier ? (
          <button type="button" className="btn btn-plein" style={{ background: BLEU, borderColor: BLEU, color: '#fff' }} onClick={enregistrer} disabled={occupe}>
            {occupe ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        ) : null
      }
    >
      <div className="deux">
        <Champ label="Date (aujourd’hui par défaut)">
          <input type="date" value={x.date} onChange={(e) => setX((y) => ({ ...y, date: e.target.value }))} disabled={!peutModifier} />
        </Champ>
        <Champ label="Heure (maintenant par défaut)">
          <input type="time" value={x.heure || ''} onChange={(e) => setX((y) => ({ ...y, heure: e.target.value }))} disabled={!peutModifier} />
        </Champ>
      </div>

      <div className="lab">Fournisseur</div>
      <Segments
        valeur={choix}
        onChange={(v) => {
          if (!peutModifier) return;
          if (v === 'autre') setAutre(autre || ' ');
          else {
            setAutre('');
            setX((y) => ({ ...y, fournisseur: v }));
          }
        }}
        options={[...fournisseurs.map((f) => [f, f]), ['autre', 'Autre']]}
      />
      {choix === 'autre' && (
        <Champ label="Nom du fournisseur">
          <input value={autre.trimStart()} onChange={(e) => setAutre(e.target.value)} placeholder="Ex. un autre casse" disabled={!peutModifier} />
        </Champ>
      )}

      <div className="lab">Quantités récupérées</div>
      <div className="aide" style={{ marginTop: 0 }}>
        Tape le nombre dans la case, ou utilise − et +.
      </div>
      {PIECES.map(([k, lib]) => (
        <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--bord, #eee)' }}>
          <span style={{ flex: 1, fontSize: 16, fontWeight: 700 }}>{lib}</span>
          <button type="button" className="btn" style={{ height: 40, width: 44, padding: 0, fontSize: 20 }} onClick={() => qte(k, -1)} disabled={!peutModifier} aria-label={`${lib} moins un`}>
            −
          </button>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            aria-label={`Quantité de ${lib.toLowerCase()}`}
            style={{ width: 84, height: 44, textAlign: 'center', fontSize: 20, fontWeight: 800, border: `2px solid ${BLEU}`, borderRadius: 10 }}
            value={x[k]}
            disabled={!peutModifier}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              const v = e.target.value
                .replace(/\D/g, '')
                .replace(/^0+(?=\d)/, '')
                .slice(0, 4);
              setX((y) => ({ ...y, [k]: v }));
            }}
            onBlur={() => setX((y) => ({ ...y, [k]: y[k] === '' ? 0 : Number(y[k]) }))}
          />
          <button type="button" className="btn" style={{ height: 40, width: 44, padding: 0, fontSize: 20 }} onClick={() => qte(k, 1)} disabled={!peutModifier} aria-label={`${lib} plus un`}>
            +
          </button>
        </div>
      ))}

      <Champ label="Note (facultatif)">
        <input value={x.note || ''} onChange={(e) => setX((y) => ({ ...y, note: e.target.value }))} disabled={!peutModifier} />
      </Champ>
      {!nouveau && l.par_nom && <div className="aide">Noté par {l.par_nom}</div>}
      {!nouveau && (
        <button type="button" className="btn btn-plein" style={{ marginTop: 10, background: '#25d366', borderColor: '#25d366', color: '#fff' }} onClick={() => onEnvoyer(l)}>
          📤 Envoyer le récap au fournisseur
        </button>
      )}
      {!nouveau && peutModifier && (
        <button type="button" className="btn btn-danger btn-plein" style={{ marginTop: 10 }} onClick={supprimer}>
          Supprimer cet enlèvement
        </button>
      )}
    </Feuille>
  );
}

// Récap envoyé au fournisseur après l'enlèvement (WhatsApp ou SMS), message prêt
function messageFournisseur(e, nom) {
  const [a, m, j] = String(e.date).split('-');
  const jour = new Date(`${e.date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long' });
  const heure = e.heure ? ` à ${String(e.heure).slice(0, 5).replace(':', 'h')}` : '';
  const lignes = PIECES.filter(([k]) => Number(e[k]) > 0).map(([k, lib]) => `- ${lib} : ${e[k]}`);
  const total = PIECES.reduce((t, [k]) => t + (Number(e[k]) || 0), 0);
  return [
    `Bonjour ${e.fournisseur},`,
    '',
    `France Bumper (Taverny) : enlèvement effectué le ${jour} ${j}/${m}/${a}${heure}.`,
    '',
    'Pièces récupérées :',
    ...lignes,
    `Total : ${total} pièce${total > 1 ? 's' : ''}`,
    '',
    `Récupéré par : ${e.par_nom || nom || 'France Bumper'}`,
    '',
    'Merci et bonne journée.',
    'France Bumper'
  ].join('\n');
}
// 06 12 34 56 78 → 33612345678 (format international demandé par WhatsApp)
function numeroWhatsapp(t) {
  let n = String(t || '').replace(/[^\d+]/g, '');
  if (n.startsWith('+')) n = n.slice(1);
  else if (n.startsWith('00')) n = n.slice(2);
  else if (n.startsWith('0') && n.length === 10) n = `33${n.slice(1)}`;
  return n.replace(/\D/g, '');
}

function EnvoiFournisseur({ e, monNom, peutEcrire, onFermer }) {
  const [tel, setTel] = useState('');
  const [telSauve, setTelSauve] = useState('');
  const [texte, setTexte] = useState(() => messageFournisseur(e, monNom));
  useEffect(() => {
    supabase
      .from('enlevement_fournisseurs')
      .select('telephone')
      .eq('nom', e.fournisseur)
      .maybeSingle()
      .then(({ data }) => {
        setTel(data?.telephone || '');
        setTelSauve(data?.telephone || '');
      });
  }, [e.fournisseur]);

  async function garderNumero() {
    if (!peutEcrire || tel.trim() === telSauve) return;
    const { error } = await supabase.from('enlevement_fournisseurs').upsert({ nom: e.fournisseur, telephone: tel.trim() || null, maj: new Date().toISOString() });
    if (!error) setTelSauve(tel.trim());
  }

  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const ouvrir = async (url) => {
    await garderNumero();
    window.location.href = url;
  };
  const wa = () => {
    const n = numeroWhatsapp(tel);
    ouvrir(n ? `https://wa.me/${n}?text=${encodeURIComponent(texte)}` : `https://wa.me/?text=${encodeURIComponent(texte)}`);
  };
  const sms = () => {
    const n = String(tel || '').replace(/[^\d+]/g, '');
    ouvrir(`sms:${n}${ios ? '&' : '?'}body=${encodeURIComponent(texte)}`);
  };

  return (
    <Feuille titre={`Prévenir ${e.fournisseur}`} onFermer={onFermer}>
      <div className="aide" style={{ marginTop: 0 }}>
        ✅ Enlèvement enregistré. Envoie le récap à <strong>{e.fournisseur}</strong> en un appui.
      </div>
      <Champ label={`Numéro de ${e.fournisseur} (gardé pour la prochaine fois)`}>
        <input type="tel" inputMode="tel" value={tel} onChange={(ev) => setTel(ev.target.value)} onBlur={garderNumero} placeholder="Ex. 06 12 34 56 78" disabled={!peutEcrire} />
      </Champ>
      <div className="deux" style={{ margin: '10px 0' }}>
        <button type="button" className="btn btn-plein" style={{ background: '#25d366', borderColor: '#25d366', color: '#fff', height: 52, fontSize: 17 }} onClick={wa}>
          WhatsApp
        </button>
        <button type="button" className="btn btn-plein" style={{ background: BLEU, borderColor: BLEU, color: '#fff', height: 52, fontSize: 17 }} onClick={sms}>
          SMS
        </button>
      </div>
      {!tel.trim() && <div className="aide">Sans numéro, WhatsApp et les Messages s’ouvrent et tu choisis le contact.</div>}
      <Champ label="Message (tu peux le modifier)">
        <textarea rows={12} value={texte} onChange={(ev) => setTexte(ev.target.value)} style={{ width: '100%', fontSize: 14 }} />
      </Champ>
    </Feuille>
  );
}
