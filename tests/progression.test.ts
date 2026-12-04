import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ANNEXES } from '../src/sim/annexes';
import { autoSetBloc } from '../src/sim/autoSetter';
import { wallCosts, zoneCost, type WallSpec, type ZoneSpec } from '../src/sim/building';
import { installSystems } from '../src/sim/clientSystem';
import { openBlocs } from '../src/sim/clients';
import { TimeDriver } from '../src/sim/driver';
import { monthlyRunningCosts } from '../src/sim/economy';
import { EXTENSIONS } from '../src/sim/extension';
import { Game } from '../src/sim/game';
import type { GradeColor } from '../src/sim/grades';
import { PACKS, stockOf } from '../src/sim/holds';
import { meanAgeDays } from '../src/sim/upkeep';

/**
 * Rythme de progression (demande du joueur) : un joueur automatique raisonnable part d'une partie neuve
 * (difficulté normale) et développe sa salle. On note le jour de chaque étape, pour juger si c'est
 * trop long avec des prix réalistes (1 jour de jeu = 1 jour réel à ×1).
 * Le rapport est écrit dans docs/progression.md.
 */

const BRIEF: GradeColor[] = ['jaune', 'jaune', 'vert', 'vert', 'vert', 'bleu', 'bleu', 'bleu', 'rouge', 'rouge', 'noir', 'violet'];

interface Step {
  name: string;
  cost: () => number;
  done: (g: Game) => boolean;
  run: (g: Game) => boolean;
}

function play(days: number, seed = 2026) {
  const game = installSystems(Game.create(seed, { day: 0, minute: 8 * 60 }, 'normal'));
  const s = game.state;
  const driver = new TimeDriver(game, 60_000);
  const milestones: { day: number; text: string; money: number }[] = [];
  const mark = (text: string) => {
    if (!milestones.some((m) => m.text === text)) milestones.push({ day: s.time.day, text, money: s.gym.money });
  };
  const RESERVE = () => Math.max(1_500_000, monthlyRunningCosts(s) * 0.6);
  const ok = (r: { ok: boolean }) => r.ok;

  const wall = (x: number, z: number, segments: WallSpec['segments'], width = 8): WallSpec => ({ x, z, rot: 0, width, segments, mats: true });
  const WALLS: { spec: WallSpec; name: string }[] = [
    { name: '1er pan (vertical 8 m)', spec: wall(4.5, 0.5, [{ length: 4.2, angle: 0 }]) },
    { name: '2e pan (dévers 30°, 8 m)', spec: wall(14, 0.5, [{ length: 1.8, angle: 0 }, { length: 2.8, angle: 30 }]) },
    { name: '3e pan (grotte, après agrandissement)', spec: wall(25, 0.5, [{ length: 1.5, angle: 0 }, { length: 2.5, angle: 45 }, { length: 1.2, angle: 90 }], 8) },
    { name: '4e pan (dalle 10°, 2e agrandissement)', spec: wall(35, 1.5, [{ length: 4.2, angle: -10 }], 8) },
  ];
  const zone = (type: string, x: number, z: number, w: number, d: number): ZoneSpec => ({ type, x, z, w, d });
  const ZONES: { name: string; spec: ZoneSpec; needWide?: boolean }[] = [
    { name: 'Coin repos', spec: zone('repos', 12.5, 6, 3, 2) },
    { name: 'Vestiaires', spec: zone('vestiaire', 16, 6, 3.5, 3) },
    { name: 'Café', spec: zone('cafe', 0, 8, 4.5, 4.5) },
    { name: 'Boutique', spec: zone('boutique', 12.5, 8.5, 3, 2.5) },
    { name: 'Crossfit / muscu', spec: zone('crossfit', 4.5, 8, 4, 4.5) },
    { name: 'Board LED', spec: zone('board', 21, 6, 4.5, 5), needWide: true },
    { name: 'Sauna', spec: zone('sauna', 25.5, 8, 2.5, 3), needWide: true },
    { name: 'Salle de yoga', spec: zone('yoga', 31, 9, 4, 3.5), needWide: true },
    { name: 'Espace kids', spec: zone('kids', 8.5, 9, 3, 3.5) },
  ];

  const hasWall = (i: number) => s.gym.walls.length > i;
  /** Remplit chaque pan ouvert de blocs (prises achetées au besoin) jusqu'à ce qu'il n'y ait plus de place. */
  const setBlocs = () => {
    for (const w of s.gym.walls.filter((x) => !x.closed && !s.jobs.some((j) => j.wallId === x.id))) {
      for (let n = 0; n < 20; n++) {
        const color = BRIEF[s.gym.blocs.filter((x) => x.wallId === w.id).length % BRIEF.length]!;
        if (stockOf(s.gym.holdStock, 'bac-m', color) + stockOf(s.gym.holdStock, 'reg-m', color) < 4) {
          const packs = color === 'jaune' || color === 'vert' ? ['pack-bacs', 'pack-pieds'] : color === 'noir' || color === 'violet' ? ['pack-expert', 'pack-pieds'] : ['pack-mixte', 'pack-pieds'];
          for (const p of packs) {
            if (s.gym.money - PACKS.find((x) => x.id === p)!.priceCents < RESERVE()) return;
            game.dispatch({ type: 'buyPack', pack: p, color });
          }
        }
        if (!autoSetBloc(game, w.id, color, 0.6, 'varie').ok) break;
      }
    }
  };

  const steps: Step[] = [
    ...WALLS.map((w, i) => ({
      name: w.name,
      cost: () => wallCosts(w.spec).wall + wallCosts(w.spec).mats,
      done: () => hasWall(i),
      run: (g: Game) => (i < 2 || s.building.widthM > 10 + i * 10 - 1) && ok(g.dispatch({ type: 'buildWall', spec: w.spec })),
    })),
    ...ZONES.map((z) => ({
      name: z.name,
      cost: () => zoneCost(z.spec),
      done: () => s.gym.zones.some((x) => x.type === z.spec.type),
      run: (g: Game) => (!z.needWide || s.building.widthM > z.spec.x + z.spec.w) && ok(g.dispatch({ type: 'buildZone', spec: z.spec })),
    })),
    {
      name: 'Agrandissement (+10 m)',
      cost: () => EXTENSIONS[0]!.costCents,
      done: () => !!s.building.extension || (s.building.extensionsDone ?? []).includes('est'),
      run: (g: Game) => s.gym.zones.filter((z) => z.type in ANNEXES).length >= 3 && ok(g.dispatch({ type: 'extendBuilding', id: 'est' })),
    },
    {
      name: '2e agrandissement (+10 m)',
      cost: () => EXTENSIONS[1]!.costCents,
      done: () => (s.building.extensionsDone ?? []).includes('est2') || s.building.extension?.id === 'est2',
      run: (g: Game) => (s.building.extensionsDone ?? []).includes('est') && s.gym.walls.length >= 3 && ok(g.dispatch({ type: 'extendBuilding', id: 'est2' })),
    },
  ];

  // Jour 0 : accueil + premier pan + blocs (comme un vrai joueur)
  game.dispatch({ type: 'buildZone', spec: zone('accueil', 15.5, 10.5, 4, 1.5) });
  game.dispatch({ type: 'buildWall', spec: WALLS[0]!.spec });
  setBlocs();
  mark('Salle ouverte (accueil, 1 pan)');

  const weekly: { week: number; money: number; visitors: number; members: number; blocs: number; age: number }[] = [];
  for (let d = 0; d < days; d++) {
    driver.catchUp(24 * 60 * 60_000);
    game.takeAbsenceReport();
    const t = s.time;
    // Décisions du matin : réparer les prises tournées/cassées, laver, compléter les blocs
    for (const b of s.gym.blocs.filter((x) => x.incident)) game.dispatch({ type: 'fixBloc', id: b.id });
    game.dispatch({ type: 'washHolds' });
    setBlocs();
    if (openBlocs(s).length >= 30) mark('30 blocs ouverts');
    for (const st of steps) {
      if (st.done(game)) continue;
      if (s.gym.money - st.cost() < RESERVE()) break; // on attend d'avoir les moyens de la prochaine étape
      if (st.run(game)) mark(st.name);
      else continue;
    }
    // Un ouvreur dès qu'il y a 2 pans, puis un secteur renouvelé chaque lundi
    const setters = s.staff.employees.filter((e) => e.role === 'ouvreur');
    if (hasWall(1) && !setters.length) {
      const c = s.staff.candidates.find((x) => x.role === 'ouvreur');
      if (c && game.dispatch({ type: 'hire', candidateId: c.id }).ok) mark('1er ouvreur embauché');
    }
    if (t.day % 7 === 0 && setters.length && !s.jobs.length) {
      const old = s.gym.walls.filter((w) => !w.closed).sort((a, b) => (meanAgeDays(s, b.id) ?? 0) - (meanAgeDays(s, a.id) ?? 0))[0];
      if (old && (meanAgeDays(s, old.id) ?? 0) > 21) {
        const n = s.gym.blocs.filter((b) => b.wallId === old.id).length;
        game.dispatch({ type: 'startJob', wallId: old.id, colors: BRIEF.slice(0, Math.max(6, n)), setterIds: [setters[0]!.id], rush: false, style: 'varie', strip: true });
      }
    }
    if ((s.building.extensionsDone ?? []).includes('est')) mark('Agrandissement terminé');
    if ((s.building.extensionsDone ?? []).includes('est2')) mark('2e agrandissement terminé');
    if (s.finance.members.length >= 100) mark('100 abonnés');
    if (s.finance.members.length >= 250) mark('250 abonnés');
    if (Object.keys(ANNEXES).every((id) => s.gym.zones.some((z) => z.type === id))) mark('Toutes les annexes');
    if (t.day % 7 === 6)
      weekly.push({
        week: Math.floor(t.day / 7) + 1,
        money: s.gym.money,
        visitors: s.stats.weeks[s.stats.weeks.length - 1]?.visitors ?? 0,
        members: s.finance.members.length,
        blocs: openBlocs(s).length,
        age: meanAgeDays(s) ?? 0,
      });
  }
  return { milestones, weekly, game };
}

const eur = (c: number) => `${Math.round(c / 100).toLocaleString('fr-FR')} €`;

describe('Rythme de progression (prix réalistes)', () => {
  it('un joueur raisonnable développe sa salle : jalons et trésorerie notés dans docs/progression.md', () => {
    const DAYS = Number(process.env.PROGRESSION_DAYS ?? 120);
    const { milestones, weekly } = play(DAYS);
    const lines = [
      `# Rythme de progression (joueur automatique, difficulté normale, ${DAYS} jours)`,
      '',
      '1 jour de jeu = 1 jour réel à ×1. Le joueur garde une réserve de trésorerie (≈ 3 semaines de charges) avant chaque dépense, remplit ses pans, répare les prises, lave, embauche un ouvreur et renouvelle un secteur par semaine.',
      '',
      'Régénérer : `npx vitest run tests/progression.test.ts` (PROGRESSION_DAYS=200 pour aller plus loin).',
      '',
      '| Jour | Étape | Trésorerie |',
      '|---|---|---|',
      ...milestones.map((m) => `| ${m.day} | ${m.text} | ${eur(m.money)} |`),
      '',
      '| Semaine | Trésorerie | Entrées / sem. | Abonnés | Blocs ouverts | Âge moyen des blocs |',
      '|---|---|---|---|---|---|',
      ...weekly.map((w) => `| ${w.week} | ${eur(w.money)} | ${w.visitors} | ${w.members} | ${w.blocs} | ${(w.age / 7).toFixed(1)} sem. |`),
      '',
    ];
    writeFileSync('docs/progression.md', lines.join('\n'));
    // Garde-fous de rythme (réglage de décembre 2026) : la salle se développe en semaines, pas en mois
    const day = (t: string) => milestones.find((m) => m.text === t)?.day ?? Infinity;
    expect(day('Salle ouverte (accueil, 1 pan)')).toBe(0);
    expect(day('Café')).toBeLessThanOrEqual(14);
    expect(day('Agrandissement (+10 m)')).toBeLessThanOrEqual(30);
    expect(day('2e agrandissement terminé')).toBeLessThanOrEqual(100);
  }, 120_000);
});

export { play };
