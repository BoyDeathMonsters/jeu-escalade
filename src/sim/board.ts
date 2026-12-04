import { ANNEXES } from './annexes';
import type { Rect, Rot, Wall, Zone } from './building';
import { zoneLayout } from './furniture';
import { createRng, nextFloat, nextInt } from './rng';
import type { GameState } from './state';

/**
 * Board LED (7.4) : un pan d'entraînement à inclinaison réglable, couvert de prises lumineuses.
 * Au boîtier, un grimpeur choisit l'angle et tire un bloc au hasard : les LED s'allument.
 * Ce module est partagé par la simulation (essais), le rendu (panneau, LED) et l'animation des grimpeurs.
 */
export interface BoardDef {
  widthM: number;
  lengthM: number;
  kickerM: number;
  angles: number[];
  cols: number;
  rows: number;
}

export interface BoardState {
  angle: number;
  /** Graine du bloc affiché (les LED). */
  problem: number;
}

/** Emprise de l'objet « board » : structure à l'arrière, panneau, puis les tapis devant. */
export const BOARD_W = 3.9;
export const BOARD_D = 4.6;
/** Pied du panneau, depuis l'arrière de l'emprise. */
export const BOARD_FOOT_BACK = 0.6;

export function boardDef(type: string): BoardDef | null {
  return (ANNEXES[type] as { board?: BoardDef } | undefined)?.board ?? null;
}

export function boardState(zone: Zone): BoardState {
  return zone.board ?? { angle: 40, problem: 1 };
}

/** Où est posé le panneau : centre de l'emprise et orientation. */
export function boardPlacement(state: GameState, zone: Zone): { x: number; z: number; facing: number; rot: Rot } | null {
  const it = zoneLayout(state, zone).items.find((i) => i.prefab === 'board');
  if (!it) return null;
  const rot = ((((Math.round(it.facing / (Math.PI / 2)) % 4) + 4) % 4) as Rot);
  return { x: it.x, z: it.z, facing: it.facing, rot };
}

/** Un « pan » virtuel identique au panneau : pied de 30 cm puis la planche inclinée. */
export function boardWall(state: GameState, zone: Zone): Wall | null {
  const def = boardDef(zone.type);
  const at = boardPlacement(state, zone);
  if (!def || !at) return null;
  const v = -BOARD_D / 2 + BOARD_FOOT_BACK;
  const fx = Math.round(Math.sin(at.facing));
  const fz = Math.round(Math.cos(at.facing));
  return {
    id: -zone.id,
    name: 'Board',
    x: at.x + fx * v,
    z: at.z + fz * v,
    rot: at.rot,
    width: def.widthM,
    segments: [
      { length: def.kickerM, angle: 0 },
      { length: def.lengthM, angle: boardState(zone).angle },
    ],
    mats: true,
    builtDay: 0,
    wallCostCents: 0,
    matsCostCents: 0,
  };
}

/** Tapis devant le panneau (on y marche 30 cm plus haut). */
export function boardMatsRect(state: GameState, zone: Zone): Rect | null {
  const at = boardPlacement(state, zone);
  if (!at) return null;
  const v0 = -BOARD_D / 2 + BOARD_FOOT_BACK;
  const v1 = BOARD_D / 2;
  const fx = Math.round(Math.sin(at.facing));
  const fz = Math.round(Math.cos(at.facing));
  const tx = fz;
  const tz = -fx;
  const xs: number[] = [];
  const zs: number[] = [];
  for (const u of [-BOARD_W / 2, BOARD_W / 2])
    for (const v of [v0, v1]) {
      xs.push(at.x + tx * u + fx * v);
      zs.push(at.z + tz * u + fz * v);
    }
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

/** Position (u le long de la largeur, s le long de la planche) de chaque prise lumineuse. */
export function boardGrid(def: BoardDef): { u: number; s: number }[] {
  const out: { u: number; s: number }[] = [];
  for (let r = 0; r < def.rows; r++)
    for (let c = 0; c < def.cols; c++) {
      const u = -def.widthM / 2 + 0.2 + (c + (r % 2) * 0.5) * ((def.widthM - 0.5) / def.cols);
      const s = 0.15 + r * ((def.lengthM - 0.35) / (def.rows - 1));
      out.push({ u, s });
    }
  return out;
}

export interface BoardProblem {
  start: number[];
  hands: number[];
  top: number;
  feet: number[];
}

/** Un bloc tiré au hasard (déterministe pour une graine) : départ en bas, une main par rangée ou deux, top en haut. */
export function boardProblem(def: BoardDef, seed: number): BoardProblem {
  const r = createRng(seed * 7919 + 17);
  const idx = (row: number, col: number) => row * def.cols + Math.max(0, Math.min(def.cols - 1, col));
  let col = nextInt(r, 2, def.cols - 3);
  const startRow = nextInt(r, 2, 3);
  const start = [idx(startRow, col)];
  if (nextFloat(r) < 0.5) start.push(idx(startRow, col + (nextFloat(r) < 0.5 ? -1 : 1)));
  const hands: number[] = [];
  for (let row = startRow + nextInt(r, 1, 2); row < def.rows - 1; row += nextInt(r, 1, 2)) {
    col += nextInt(r, -3, 3);
    col = Math.max(0, Math.min(def.cols - 1, col));
    hands.push(idx(row, col));
  }
  const top = idx(def.rows - 1, Math.max(1, Math.min(def.cols - 2, col + nextInt(r, -1, 1))));
  const feet: number[] = [];
  for (let k = 0; k < 4; k++) feet.push(idx(nextInt(r, 0, 2), nextInt(r, 1, def.cols - 2)));
  return { start, hands, top, feet: [...new Set(feet)].filter((f) => !start.includes(f)) };
}

/** Difficulté d'un bloc de board (indice Font) : plus c'est raide, plus c'est dur. */
export function boardGrade(angle: number, seed: number): number {
  const r = createRng(seed * 31 + 5);
  return 3 + (angle - 20) / 5 + nextFloat(r) * 3;
}

/** Angle choisi au boîtier selon le niveau du grimpeur. */
export function pickAngle(def: BoardDef, level: number, x: number): number {
  const wanted = 20 + Math.max(0, level - 3) * 4 + (x - 0.5) * 10;
  return def.angles.reduce((best, a) => (Math.abs(a - wanted) < Math.abs(best - wanted) ? a : best), def.angles[0]!);
}
