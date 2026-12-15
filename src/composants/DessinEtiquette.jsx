// Dessin d'une étiquette en SVG (unités = millimètres).
// Sert à l'écran (aperçu, éditeur) et à l'impression (même dessin, converti en image).
import { forwardRef } from 'react';
import { srcPhoto } from '../lib/donnees.jsx';
import { POLICE, barresCodeBarre, boiteElement, largeurMaxTexte, zoneCodeBarre, cheminMatrice, contourGras, largeurTexte, matriceDataMatrix, niveauGras } from '../lib/etiquettes.js';

function Element({ el, images, impression, tous }) {
  if (el.type === 'texte') {
    const t = Number(el.t) || 3;
    const base = el.y + t * 0.8;
    const contour = contourGras(el);
    // Serré s'il mord sur un code ou un logo placé à sa droite
    const lim = tous ? largeurMaxTexte(el, tous) : null;
    return (
      <g>
        <text
          x={el.x}
          y={base}
          textLength={lim ? lim - contour : undefined}
          lengthAdjust={lim ? 'spacingAndGlyphs' : undefined}
          fontSize={t}
          fontFamily={POLICE}
          fontWeight={niveauGras(el) ? 700 : 400}
          fill="#000"
          stroke={contour ? '#000' : undefined}
          strokeWidth={contour || undefined}
          strokeLinejoin={contour ? 'round' : undefined}
          style={{ whiteSpace: 'pre' }}
        >
          {el.texte}
        </text>
        {el.barre && <line x1={el.x - t * 0.1} y1={base - t * 0.32} x2={el.x + (lim || largeurTexte(el)) + t * 0.1} y2={base - t * 0.32} stroke="#000" strokeWidth={Math.max(0.15, t * 0.08)} />}
      </g>
    );
  }
  if (el.type === 'datamatrix') {
    const m = el.contenu ? matriceDataMatrix(el.contenu, el.rect) : null;
    if (!m) {
      if (impression) return null;
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.l} height={el.l} fill="rgba(240,240,240,0.45)" stroke="#999" strokeWidth={0.2} strokeDasharray="0.8 0.6" />
          <text x={el.x + el.l / 2} y={el.y + el.l / 2 + el.l * 0.15} fontSize={el.l * 0.45} textAnchor="middle" fontFamily={POLICE} fill="#999">
            ?
          </text>
        </g>
      );
    }
    const k = el.l / m.l;
    return <path d={cheminMatrice(m)} transform={`translate(${el.x} ${el.y}) scale(${k})`} fill="#000" shapeRendering="crispEdges" />;
  }
  if (el.type === 'codebarre') {
    const b = el.contenu ? barresCodeBarre(el.contenu, el.format) : null;
    if (!b) {
      if (impression) return null;
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.l} height={el.h} fill="rgba(240,240,240,0.55)" stroke="#999" strokeWidth={0.2} strokeDasharray="0.8 0.6" />
          <text x={el.x + el.l / 2} y={el.y + el.h / 2 + 1} fontSize={Math.min(3, el.h * 0.5)} textAnchor="middle" fontFamily={POLICE} fill="#888">
            code-barres ?
          </text>
        </g>
      );
    }
    const k = el.l / b.total;
    let x = 0;
    let d = '';
    b.sbs.forEach((w, i) => {
      if (i % 2 === 0) d += `M${x} 0h${w}v1h${-w}z`;
      x += w;
    });
    const z = zoneCodeBarre(el, tous);
    return <path d={d} transform={`translate(${el.x} ${z.y}) scale(${k} ${z.h})`} fill="#000" shapeRendering="crispEdges" />;
  }
  if (el.type === 'emark') {
    const d = Number(el.d) || 6;
    const ep = d * 0.07;
    const cx = el.x + d / 2;
    const cy = el.y + d / 2;
    return (
      <g>
        <circle cx={cx} cy={cy} r={d / 2 - ep / 2} fill="none" stroke="#000" strokeWidth={ep} />
        <text x={el.num ? cx - d * 0.1 : cx} y={cy + d * 0.19} fontSize={d * 0.52} fontFamily={POLICE} fontWeight={700} textAnchor="middle" fill="#000">
          E
        </text>
        {el.num && (
          <text x={cx + d * 0.2} y={cy + d * 0.24} fontSize={d * 0.3} fontFamily={POLICE} textAnchor="middle" fill="#000">
            {el.num}
          </text>
        )}
      </g>
    );
  }
  if (el.type === 'cadre') {
    return <rect x={el.x} y={el.y} width={el.l} height={el.h} rx={el.r || 0} fill="none" stroke="#000" strokeWidth={el.ep || 0.3} />;
  }
  if (el.type === 'image') {
    const src = el.chemin ? images?.[el.chemin] || srcPhoto(el.chemin) : null;
    if (!src) {
      if (impression) return null;
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.l} height={el.h} fill="#f2f2f2" stroke="#999" strokeWidth={0.2} strokeDasharray="0.8 0.6" />
          <text x={el.x + el.l / 2} y={el.y + el.h / 2 + 1} fontSize={Math.min(2.6, el.h * 0.4)} textAnchor="middle" fontFamily={POLICE} fill="#999">
            logo
          </text>
        </g>
      );
    }
    return <image href={src} x={el.x} y={el.y} width={el.l} height={el.h} preserveAspectRatio="none" />;
  }
  return null;
}

// et : étiquette ; images : { chemin: dataUrl } (impression) ; calque : photo d'origine affichée en transparence
const DessinEtiquette = forwardRef(function DessinEtiquette(
  { et, images, calque, opaciteCalque = 0.35, selection, impression, largeurPx, hauteurPx, className, onFond, onElementDown },
  ref
) {
  const W = Number(et.largeur_mm) || 90;
  const H = Number(et.hauteur_mm) || 25;
  const el = (et.elements || []).find((x) => x.id === selection);
  const b = el ? boiteElement(el) : null;
  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${W} ${H}`}
      width={largeurPx}
      height={hauteurPx}
      className={className}
      role="img"
      aria-label={`Étiquette ${[et.marque, et.modele, et.ref].filter(Boolean).join(' ')}`}
      style={impression ? undefined : { touchAction: onElementDown ? 'none' : undefined }}
    >
      <rect x={0} y={0} width={W} height={H} fill="#fff" onPointerDown={onFond} />
      {calque && !impression && <image href={calque} x={0} y={0} width={W} height={H} preserveAspectRatio="none" opacity={opaciteCalque} style={{ pointerEvents: 'none' }} />}
      {(et.elements || []).map((x) => (
        <Element key={x.id} el={x} images={images} impression={impression} tous={et.elements} />
      ))}
      {onElementDown &&
        (et.elements || []).map((x) => {
          const bx = boiteElement(x);
          return (
            <rect
              key={`zone-${x.id}`}
              x={bx.x - 0.6}
              y={bx.y - 0.6}
              width={bx.l + 1.2}
              height={bx.h + 1.2}
              fill="transparent"
              stroke="none"
              style={{ cursor: 'move' }}
              onPointerDown={(e) => onElementDown(e, x)}
            />
          );
        })}
      {b && !impression && (
        <rect x={b.x - 0.4} y={b.y - 0.4} width={b.l + 0.8} height={b.h + 0.8} fill="none" stroke="#ce333c" strokeWidth={0.3} strokeDasharray="1 0.6" style={{ pointerEvents: 'none' }} />
      )}
    </svg>
  );
});

export default DessinEtiquette;

// SVG prêt à imprimer (texte), avec les images intégrées
export async function svgImpression(et, images) {
  const { renderToStaticMarkup } = await import('react-dom/server');
  return renderToStaticMarkup(<DessinEtiquette et={et} images={images} impression />);
}
