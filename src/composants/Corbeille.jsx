// Corbeille des listes supprimées : on peut les remettre (ou les effacer pour de bon)
import { Feuille, Vide } from './ui.jsx';

const dateHeure = (iso) => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function Corbeille({ items, titre, details, nomPar, onRemettre, onEffacer, onFermer }) {
  return (
    <Feuille titre={`🗑️ Corbeille (${items.length})`} onFermer={onFermer}>
      <div className="aide" style={{ marginTop: 0 }}>
        Les listes supprimées restent ici. Appuie sur « Remettre » si tu l’as supprimée par erreur : elle revient avec tous ses phares, ses quantités et son acompte.
      </div>
      {!items.length && <Vide titre="Corbeille vide" texte="Aucune liste supprimée." />}
      <div className="liste">
        {items.map((x) => (
          <div key={x.id} className="carte" style={{ display: 'block' }}>
            <div className="titre">{titre(x)}</div>
            {details && <div style={{ fontSize: 13, color: 'var(--texte-2)', marginTop: 2 }}>{details(x)}</div>}
            <div style={{ fontSize: 12, color: 'var(--texte-2)', marginTop: 2 }}>
              Supprimée le {dateHeure(x.supprimee_le)}
              {nomPar && nomPar(x.supprimee_par) ? ` par ${nomPar(x.supprimee_par)}` : ''}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button type="button" className="btn btn-rouge" style={{ flex: 1, height: 40 }} onClick={() => onRemettre(x)}>
                ↩️ Remettre
              </button>
              {onEffacer && (
                <button type="button" className="btn btn-danger" style={{ height: 40, padding: '0 12px', fontSize: 13 }} onClick={() => onEffacer(x)}>
                  Effacer pour de bon
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </Feuille>
  );
}
