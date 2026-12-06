import { describe, expect, it } from 'vitest';
import { autoSetBloc } from '../src/sim/autoSetter';
import { installSystems } from '../src/sim/clientSystem';
import { openBlocs, trueGrade } from '../src/sim/clients';
import { TimeDriver } from '../src/sim/driver';
import { Game } from '../src/sim/game';
import { colorForGrade, colorRange, defaultGradeScale, type GradeColor } from '../src/sim/grades';
import { PACKS } from '../src/sim/holds';
import type { Bloc } from '../src/sim/setting';
import {
  accueilCoverage,
  dailySalaryCost,
  interimDayCost,
  resignChance,
  StaffSystem,
  type Employee,
} from '../src/sim/staff';
import { freshnessDemand, stockCount, UPKEEP, UpkeepSystem, wearAfterAttempt } from '../src/sim/upkeep';

const scale = defaultGradeScale();
const GRADES = [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 8, 8, 9, 10, 11, 12, 13];
const COLORS: GradeColor[] = ['jaune', 'vert', 'bleu', 'rouge', 'noir', 'violet'];

function ok(r: { ok: boolean; id?: number; reason?: string }): number {
  if (!r.ok) throw new Error(r.reason);
  return r.id as number;
}

/** Salle ouverte (accueil, 2 pans, 30 blocs posés au jour `setDay`), beaucoup de prises en stock. */
function gym({ seed = 3, day = 0, minute = 0, setDay = 0, blocs = true } = {}) {
  const game = installSystems(Game.create(seed, { day, minute }));
  const s = game.state;
  s.gym.money = 1e10;
  ok(game.dispatch({ type: 'buildZone', spec: { type: 'accueil', x: 14, z: 9, w: 3, d: 2 } }));
  const walls = [
    ok(game.dispatch({ type: 'buildWall', spec: { x: 4.5, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.2, angle: 0 }], mats: true } })),
    ok(game.dispatch({ type: 'buildWall', spec: { x: 14, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.8, angle: 30 }], mats: true } })),
  ];
  for (const c of COLORS) for (const p of PACKS) for (let i = 0; i < 2; i++) ok(game.dispatch({ type: 'buyPack', pack: p.id, color: c }));
  if (blocs)
    GRADES.forEach((g, i) => {
      const b: Bloc = { id: s.gym.nextId++, wallId: walls[i % 2]!, color: colorForGrade(scale, g), name: `B${i}`, status: 'open', setDay, gradeIdx: g, trueIdx: g };
      s.gym.blocs.push(b);
      // deux prises de main par bloc, pour l'usure et le démontage
      s.gym.holds.push({ id: s.gym.nextId++, model: 'bac-m', color: b.color, wallId: b.wallId, blocId: b.id, seg: 0, ix: i, iy: 4, rot: 0, role: 'start' });
      s.gym.holds.push({ id: s.gym.nextId++, model: 'bac-m', color: b.color, wallId: b.wallId, blocId: b.id, seg: 0, ix: i, iy: 12, rot: 0, role: 'top' });
    });
  game.bus.emit('setting:changed', { wallId: walls[0]! });
  return { game, walls };
}

const employee = (id: number, over: Partial<Employee> = {}): Employee => ({
  id,
  name: `E${id}`,
  role: 'ouvreur',
  skill: 0.7,
  speed: 10,
  style: 'varie',
  salaryMonthCents: 250000,
  hiredDay: 0,
  morale: 0.75,
  fatigue: 0,
  weekMinutes: 0,
  overtimeWeeks: 0,
  ...over,
});

function play(game: Game, days: number) {
  new TimeDriver(game, 60_000).catchUp(days * 1440 * 60_000);
  game.takeAbsenceReport();
}

describe('Ancienneté et rotation (6.1)', () => {
  it('une salle qui ne change pas attire moins et déçoit ; message de rotation chaque lundi', () => {
    const fresh = gym({ seed: 4, day: 0 });
    const stale = gym({ seed: 4, day: 0, setDay: -56 }); // blocs de 8 semaines
    expect(freshnessDemand(fresh.game.state)).toBe(1);
    expect(freshnessDemand(stale.game.state)).toBeLessThan(0.7);
    play(fresh.game, 6);
    play(stale.game, 6);
    const visitors = (g: Game) => g.state.stats.weeks.reduce((a, w) => a + w.visitors, 0);
    expect(visitors(stale.game) / visitors(fresh.game)).toBeLessThan(0.8);
    // Lundi 00:00 : le secteur le plus vieux est signalé
    play(stale.game, 1.01);
    const msg = stale.game.state.inbox.items.find((m) => /secteur à changer/.test(m.text));
    expect(msg?.text).toMatch(/Pan \d/);
    expect(msg?.level).toBe('warn');
  });
});

describe('Démontage et lavage (6.2)', () => {
  it('le pan est fermé pendant le démontage (durée calculée) ; les prises vont au stock « à laver »', () => {
    const { game, walls } = gym({ minute: 8 * 60 });
    const wall = walls[0]!;
    const holds = game.state.gym.holds.filter((h) => h.wallId === wall).length;
    ok(game.dispatch({ type: 'startJob', wallId: wall, colors: [], setterIds: [], rush: false, style: 'varie', strip: true }));
    expect(openBlocs(game.state).some((b) => b.wallId === wall)).toBe(false);
    const job = game.state.jobs[0]!;
    expect(job.stripLeftMin).toBe(holds * 1.5);
    // Le gérant démonte seul : 1 minute de travail par minute
    for (let i = 0; i < holds * 1.5 - 1; i++) game.tick();
    expect(game.state.gym.blocs.some((b) => b.wallId === wall)).toBe(true);
    game.tick();
    expect(game.state.gym.blocs.some((b) => b.wallId === wall)).toBe(false);
    expect(stockCount(game.state.gym.dirtyStock)).toBe(holds);
    expect(game.state.gym.walls.find((w) => w.id === wall)!.closed).toBe(true);
    // Lavage : propre le lendemain à 8 h
    const clean = stockCount(game.state.gym.holdStock);
    ok(game.dispatch({ type: 'washHolds' }));
    expect(stockCount(game.state.gym.dirtyStock)).toBe(0);
    play(game, 1);
    expect(stockCount(game.state.gym.holdStock)).toBe(clean + holds);
  });
});

describe('Usure et incidents (6.3)', () => {
  it('une prise très utilisée perd en adhérence : le bloc devient plus dur', () => {
    const { game } = gym();
    const b = game.state.gym.blocs[10]!;
    const before = trueGrade(b);
    UPKEEP.incidents.spunPerAttempt = 0;
    const saved = UPKEEP.incidents.brokenPerAttempt;
    UPKEEP.incidents.brokenPerAttempt = 0;
    for (let i = 0; i < 500; i++) wearAfterAttempt(game, b, 1);
    UPKEEP.incidents.spunPerAttempt = 0.0002;
    UPKEEP.incidents.brokenPerAttempt = saved;
    const h = game.state.gym.holds.find((x) => x.blocId === b.id)!;
    expect(h.wear).toBeGreaterThan(0.5);
    expect(trueGrade(b) - before).toBeGreaterThan(0.6);
  });

  it('une prise cassée génère un incident : bloc fermé, message, réparation avec le stock', () => {
    const { game } = gym();
    const b = game.state.gym.blocs[3]!;
    const saved = UPKEEP.incidents.brokenPerAttempt;
    UPKEEP.incidents.brokenPerAttempt = 1;
    expect(wearAfterAttempt(game, b, 1)).toBe('broken');
    UPKEEP.incidents.brokenPerAttempt = saved;
    expect(b.incident?.kind).toBe('broken');
    expect(openBlocs(game.state).includes(b)).toBe(false);
    expect(game.state.inbox.items[0]).toMatchObject({ level: 'danger', text: expect.stringMatching(/cassé/) });
    ok(game.dispatch({ type: 'fixBloc', id: b.id }));
    expect(b.incident).toBeNull();
    expect(openBlocs(game.state).includes(b)).toBe(true);
  });
});

describe('Recrutement et salaires (6.4)', () => {
  it('embaucher ajoute l’employé et son salaire aux charges ; l’accueil réduit l’intérim', () => {
    const { game } = gym({ blocs: false, minute: 60 });
    game.tick(); // premiers CV
    const st = game.state.staff;
    expect(st.candidates.length).toBeGreaterThanOrEqual(3);
    const interim0 = interimDayCost(game.state);
    st.candidates[0] = { ...st.candidates[0]!, role: 'accueil' };
    const c = st.candidates[0]!;
    ok(game.dispatch({ type: 'hire', candidateId: c.id }));
    expect(st.employees.map((e) => e.id)).toContain(c.id);
    expect(accueilCoverage(game.state)).toBeGreaterThan(0);
    expect(interimDayCost(game.state)).toBeLessThan(interim0);
    play(game, 1);
    const salaires = game.state.stats.weeks.reduce((a, w) => a + (w.ledger.salaires ?? 0), 0);
    expect(salaires).toBeLessThanOrEqual(-dailySalaryCost(c));
  });
});

describe('Ouverture déléguée (6.5)', () => {
  /** Part des blocs dont la difficulté réelle sort de la couleur affichée. */
  function gradingErrors(skill: number, seed: number) {
    let wrong = 0;
    let n = 0;
    for (let round = 0; round < 6; round++) {
      const { game, walls } = gym({ seed: seed + round, blocs: false });
      for (const color of ['jaune', 'vert', 'bleu', 'rouge', 'noir', 'vert', 'bleu']) {
        const r = autoSetBloc(game, walls[round % 2]!, color as GradeColor, skill, 'varie');
        if (!r.ok) continue;
        const b = game.state.gym.blocs.find((x) => x.id === r.id)!;
        const [lo, hi] = colorRange(scale, b.label ?? b.color);
        n++;
        if (b.trueIdx! < lo - 0.5 || b.trueIdx! > hi + 0.5) wrong++;
      }
    }
    return { rate: wrong / Math.max(1, n), n };
  }

  it('un ouvreur compétent cote juste ; un débutant se trompe plus souvent', () => {
    const pro = gradingErrors(0.95, 100);
    const rookie = gradingErrors(0.1, 100);
    expect(pro.n).toBeGreaterThan(30);
    expect(rookie.n).toBeGreaterThan(30);
    expect(pro.rate).toBeLessThan(0.2);
    expect(rookie.rate).toBeGreaterThan(pro.rate + 0.15);
  });

  it('un chantier démonte, ouvre le brief puis rouvre le pan', () => {
    const { game, walls } = gym({ minute: 6 * 60 });
    game.state.staff.employees.push(employee(9001, { speed: 12 }), employee(9002, { speed: 10 }));
    const wall = walls[0]!;
    ok(game.dispatch({ type: 'startJob', wallId: wall, colors: ['jaune', 'vert', 'vert', 'bleu', 'rouge'], setterIds: [9001, 9002], rush: false, style: 'varie', strip: true }));
    for (let i = 0; i < 2 * 1440 && game.state.jobs.length; i++) game.tick();
    expect(game.state.jobs).toEqual([]);
    const w = game.state.gym.walls.find((x) => x.id === wall)!;
    expect(w.closed).toBe(false);
    const fresh = game.state.gym.blocs.filter((b) => b.wallId === wall);
    expect(fresh.length).toBe(5);
    expect(fresh.every((b) => b.status === 'open' && b.setDay === game.state.time.day)).toBe(true);
  });
});

describe('Moral et démissions (6.6)', () => {
  it('des heures sup prolongées font monter le risque de démission', () => {
    const run = (rush: boolean) => {
      const g = new Game(Game.create(5, { day: 0, minute: 0 }).state);
      g.addSystem(new UpkeepSystem());
      g.addSystem(new StaffSystem());
      g.state.gym.money = 1e10;
      const ids = Array.from({ length: 30 }, (_, i) => 5000 + i);
      g.state.staff.employees = ids.map((id) => employee(id));
      // Un énorme chantier de démontage qui ne finit jamais
      g.state.jobs = [{ id: 1, wallId: -1, stripLeftMin: 1e9, blocs: [], done: 0, setterIds: ids, rush, style: 'varie', progress: 0, createdDay: 0 }];
      for (let i = 0; i < 4 * 7 * 1440; i++) g.tick();
      return { left: 30 - g.state.staff.employees.length, morale: g.state.staff.employees.reduce((a, e) => a + e.morale, 0) / Math.max(1, g.state.staff.employees.length) };
    };
    const normal = run(false);
    const rush = run(true);
    expect(rush.left).toBeGreaterThan(normal.left + 5);
    expect(resignChance({ morale: 0.2, fatigue: 1 })).toBeGreaterThan(5 * resignChance({ morale: 0.8, fatigue: 0 }));
    expect(normal.morale).toBeGreaterThan(0.7);
  });
});

describe('Formation des employés (12.14)', () => {
  it('une formation coûte de l’argent et du temps, puis l’employé progresse', () => {
    const game = installSystems(Game.create(9, { day: 0, minute: 8 * 60 }, 'normal', { mode: 'libre', budgetCents: 100_000_000 }));
    const s = game.state;
    s.staff.employees.push({ id: 999, name: 'Test T.', role: 'ouvreur', skill: 0.5, speed: 8, style: 'varie', salaryMonthCents: 200000, hiredDay: 0, morale: 0.7, fatigue: 0, weekMinutes: 0, overtimeWeeks: 0 });
    const e = s.staff.employees.find((x) => x.id === 999)!;
    const money = s.gym.money;
    expect(game.dispatch({ type: 'trainEmployee', employeeId: 999 }).ok).toBe(true);
    expect(s.gym.money).toBeLessThan(money);
    expect(game.dispatch({ type: 'trainEmployee', employeeId: 999 }).ok).toBe(false); // déjà en formation
    const driver = new TimeDriver(game, 60_000);
    driver.update(4 * 24 * 3600_000);
    expect(e.training).toBeNull();
    expect(e.skill).toBeCloseTo(0.6, 5);
    expect(e.speed).toBe(10);
  });
});
