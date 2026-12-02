/**
 * Cotation : Fontainebleau en interne (indice 0 = « 3 »), couleurs affichées comme en salle.
 */

export const FONT_GRADES = ['3', '4', '4+', '5', '5+', '6A', '6A+', '6B', '6B+', '6C', '6C+', '7A', '7A+', '7B', '7B+', '7C', '7C+', '8A'] as const;
export const MAX_GRADE = FONT_GRADES.length - 1;

export type GradeColor = 'jaune' | 'vert' | 'bleu' | 'rouge' | 'noir' | 'violet' | 'blanc';
export const GRADE_COLORS: readonly GradeColor[] = ['jaune', 'vert', 'bleu', 'rouge', 'noir', 'violet', 'blanc'];

export const COLOR_INFO: Record<GradeColor, { label: string; hex: string }> = {
  jaune: { label: 'Jaune', hex: '#f2c230' },
  vert: { label: 'Vert', hex: '#3fae5a' },
  bleu: { label: 'Bleu', hex: '#2f7fd6' },
  rouge: { label: 'Rouge', hex: '#d6453d' },
  noir: { label: 'Noir', hex: '#2b2b30' },
  violet: { label: 'Violet', hex: '#8a4fc8' },
  blanc: { label: 'Blanc', hex: '#f1f1ee' },
};

/**
 * Échelle de couleurs : indice Font le plus haut de chaque couleur, croissant.
 * Défaut (section 5 du plan) : jaune ≤ 4, vert ≤ 5, bleu ≤ 6A, rouge ≤ 6B+, noir ≤ 7A, violet ≤ 7B+, blanc au-delà.
 */
export type GradeScale = Record<GradeColor, number>;
export function defaultGradeScale(): GradeScale {
  return { jaune: 1, vert: 3, bleu: 5, rouge: 8, noir: 11, violet: 14, blanc: MAX_GRADE };
}

export function gradeLabel(index: number): string {
  return FONT_GRADES[clampGrade(index)] as string;
}

export function clampGrade(x: number): number {
  return Math.max(0, Math.min(MAX_GRADE, Math.round(x)));
}

export function colorForGrade(scale: GradeScale, index: number): GradeColor {
  const i = clampGrade(index);
  return GRADE_COLORS.find((c) => i <= scale[c]) ?? 'blanc';
}

/** Tranche [min, max] d'indices d'une couleur. */
export function colorRange(scale: GradeScale, color: GradeColor): [number, number] {
  const k = GRADE_COLORS.indexOf(color);
  const prev = k > 0 ? scale[GRADE_COLORS[k - 1] as GradeColor] : -1;
  return [prev + 1, color === 'blanc' ? MAX_GRADE : scale[color]];
}

export function describeRange(scale: GradeScale, color: GradeColor): string {
  const [a, b] = colorRange(scale, color);
  if (a > b) return '—';
  if (color === 'blanc') return `${gradeLabel(a)} et +`;
  return a === b ? gradeLabel(a) : `${gradeLabel(a)} à ${gradeLabel(b)}`;
}

/** Une échelle valide est strictement croissante, chaque couleur ayant au moins un niveau. */
export function validateScale(scale: GradeScale): string | null {
  let prev = -1;
  for (const c of GRADE_COLORS) {
    const v = scale[c];
    if (!Number.isInteger(v) || v < 0 || v > MAX_GRADE) return `Tranche invalide pour ${COLOR_INFO[c].label}`;
    if (v <= prev) return `${COLOR_INFO[c].label} doit commencer au-dessus de la couleur précédente`;
    prev = v;
  }
  return scale.blanc === MAX_GRADE ? null : 'Le blanc doit aller jusqu’au plus haut niveau';
}
