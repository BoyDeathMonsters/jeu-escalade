import { COLOR_INFO, type GradeColor } from '../sim/grades';
import type { HoldType } from '../sim/holds';

const DARK = '#1f2430';

/**
 * Silhouette de prise vue de face, dessinée en mètres (w = largeur du modèle), centrée sur la vis.
 * À placer dans un <g> déjà mis à l'échelle.
 */
export function HoldShape({ type, w, color, opacity = 1 }: { type: HoldType; w: number; color: GradeColor; opacity?: number }) {
  const fill = COLOR_INFO[color].hex;
  const stroke = color === 'noir' ? '#8a8a94' : 'rgba(0,0,0,.45)';
  const common = { fill, stroke, 'stroke-width': 1.2, 'vector-effect': 'non-scaling-stroke', opacity } as const;
  const lip = (y: number, half = 0.38) => (
    <line x1={-half * w} y1={y} x2={half * w} y2={y} stroke={DARK} stroke-width={2} vector-effect="non-scaling-stroke" opacity={0.55 * opacity} />
  );
  switch (type) {
    case 'bac':
      return <g><rect x={-w / 2} y={-0.33 * w} width={w} height={0.66 * w} rx={0.25 * w} {...common} />{lip(-0.18 * w)}</g>;
    case 'inversee':
      return <g><rect x={-w / 2} y={-0.33 * w} width={w} height={0.66 * w} rx={0.25 * w} {...common} />{lip(0.18 * w)}</g>;
    case 'laterale':
      return (
        <g>
          <rect x={-0.33 * w} y={-w / 2} width={0.66 * w} height={w} rx={0.25 * w} {...common} />
          <line x1={-0.18 * w} y1={-0.38 * w} x2={-0.18 * w} y2={0.38 * w} stroke={DARK} stroke-width={2} vector-effect="non-scaling-stroke" opacity={0.55 * opacity} />
        </g>
      );
    case 'reglette':
      return <g><rect x={-w / 2} y={-0.17 * w} width={w} height={0.34 * w} rx={0.08 * w} {...common} />{lip(-0.1 * w, 0.45)}</g>;
    case 'pince':
      return <rect x={-0.2 * w} y={-w / 2} width={0.4 * w} height={w} rx={0.18 * w} {...common} />;
    case 'plat':
      return <ellipse rx={0.5 * w} ry={0.38 * w} {...common} />;
    case 'bidoigt':
      return <g><ellipse rx={0.5 * w} ry={0.42 * w} {...common} /><ellipse rx={0.22 * w} ry={0.1 * w} fill="#141414" opacity={opacity} /></g>;
    case 'mono':
      return <g><circle r={0.5 * w} {...common} /><circle r={0.11 * w} fill="#141414" opacity={opacity} /></g>;
    case 'macro': {
      const pts = [[0.5, 0], [0.36, 0.3], [0.05, 0.42], [-0.3, 0.34], [-0.5, 0.05], [-0.38, -0.3], [-0.05, -0.42], [0.32, -0.33]];
      return <polygon points={pts.map(([x, y]) => `${x! * w},${y! * w}`).join(' ')} {...common} />;
    }
    case 'pied': {
      const pts = [[0.5, 0.05], [0.15, 0.4], [-0.35, 0.3], [-0.5, -0.1], [-0.1, -0.4], [0.35, -0.3]];
      return <polygon points={pts.map(([x, y]) => `${x! * w},${y! * w}`).join(' ')} {...common} />;
    }
  }
}

/** Petite icône de prise pour les listes (taille fixe, forme à l'échelle de son type). */
export function HoldIcon({ type, color, size = 30 }: { type: HoldType; color: GradeColor; size?: number }) {
  const w = type === 'pied' ? 0.55 : type === 'reglette' ? 0.95 : 0.85;
  return (
    <svg width={size} height={size} viewBox="-0.5 -0.5 1 1" class="hold-icon" aria-hidden="true">
      <HoldShape type={type} w={w} color={color} />
    </svg>
  );
}
