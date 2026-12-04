import { describe, expect, it } from 'vitest';
import { TimeDriver } from '../src/sim/driver';
import { installSystems } from '../src/sim/clientSystem';
import {
  addReview,
  chooseBloc,
  gradeComplaint,
  initialReputation,
  pickProfile,
  PROFILE_IDS,
  PROFILES,
  rollLevel,
  successProbability,
  type ChoiceContext,
} from '../src/sim/clients';
import { Game } from '../src/sim/game';
import { colorForGrade, defaultGradeScale, type GradeColor } from '../src/sim/grades';
import { chance, createRng } from '../src/sim/rng';
import type { Bloc } from '../src/sim/setting';
import { dayOfWeek, MINUTES_PER_DAY } from '../src/sim/time';
import { wallMatsRect } from '../src/sim/building';

const scale = defaultGradeScale();

/** Salle de test : accueil, coin repos, 2 pans conformes et des blocs ouverts injectés directement. */
function testGym(grades: number[], { seed = 7, label }: { seed?: number; label?: GradeColor } = {}) {
  const game = installSystems(Game.create(seed, { day: 0, minute: 0 }));
  const s = game.state;
  s.gym.money = 1e9;
  s.agenda.nextAleaDay = 1e9; // pas d’imprévus : on compare la simulation des clients seule
  const ok = (r: { ok: boolean; id?: number }) => {
    if (!r.ok) throw new Error(JSON.stringify(r));
    return r.id as number;
  };
  ok(game.dispatch({ type: 'buildZone', spec: { type: 'accueil', x: 14, z: 9, w: 3, d: 2 } }));
  ok(game.dispatch({ type: 'buildZone', spec: { type: 'repos', x: 8, z: 9, w: 3, d: 2 } }));
  const walls = [
    ok(game.dispatch({ type: 'buildWall', spec: { x: 4.5, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.2, angle: 0 }], mats: true } })),
    ok(game.dispatch({ type: 'buildWall', spec: { x: 14, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.8, angle: 30 }], mats: true } })),
  ];
  grades.forEach((g, i) => {
    const b: Bloc = {
      id: s.gym.nextId++,
      wallId: walls[i % 2] as number,
      color: label ?? colorForGrade(scale, g),
      name: `B${i}`,
      status: 'open',
      setDay: 0,
      gradeIdx: g,
      trueIdx: g,
    };
    s.gym.blocs.push(b);
  });
  game.bus.emit('setting:changed', { wallId: walls[0] as number });
  return game;
}

/** 30 blocs répartis comme dans une vraie salle (beaucoup de faciles, peu de très durs). */
const TYPICAL = [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 8, 8, 9, 10, 11, 12, 13];

function run(game: Game, minutes: number) {
  for (let i = 0; i < minutes; i++) game.tick();
}

describe('Profils de clients (4.1)', () => {
  it('1 000 clients générés suivent la répartition attendue (±5 %)', () => {
    const r = createRng(3);
    const counts = Object.fromEntries(PROFILE_IDS.map((p) => [p, 0])) as Record<string, number>;
    const levels: number[] = [];
    const byProfile: Record<string, number[]> = {};
    for (let i = 0; i < 1000; i++) {
      const p = pickProfile(r);
      counts[p]!++;
      const lv = rollLevel(r, p);
      levels.push(lv);
      (byProfile[p] ??= []).push(lv);
    }
    for (const p of PROFILE_IDS.filter((x) => PROFILES[x].share > 0)) { // le crossfit n'arrive que par son annexe
      expect(counts[p]! / 1000, p).toBeGreaterThan(PROFILES[p].share - 0.05);
      expect(counts[p]! / 1000, p).toBeLessThan(PROFILES[p].share + 0.05);
      const mean = byProfile[p]!.reduce((a, b) => a + b, 0) / byProfile[p]!.length;
      expect(Math.abs(mean - PROFILES[p].levelMean), p).toBeLessThan(0.4);
    }
    // La majorité grimpe entre 4 et 6A ; peu dépassent 7A.
    expect(levels.filter((l) => l >= 0.5 && l <= 5.5).length / 1000).toBeGreaterThan(0.5);
    expect(levels.filter((l) => l > 11.5).length / 1000).toBeLessThan(0.05);
  });
});

describe('Arrivées selon l’heure et le jour (4.2)', () => {
  it('sur une semaine : pics de 18 h à 21 h en semaine, plus de monde le week-end', () => {
    const game = testGym(TYPICAL);
    run(game, 7 * MINUTES_PER_DAY);
    const days = game.state.stats.days.filter((d) => d.day < 7); // le jour 7 commence (charges de minuit)
    expect(days).toHaveLength(7);
    const weekday = days.filter((d) => dayOfWeek(d.day) < 5);
    const weekend = days.filter((d) => dayOfWeek(d.day) >= 5);
    const byHour = Array.from({ length: 13 }, (_, h) => weekday.reduce((a, d) => a + (d.visitorsByHour[h] ?? 0), 0));
    const peak = byHour.indexOf(Math.max(...byHour));
    expect(peak + 10).toBeGreaterThanOrEqual(18);
    expect(peak + 10).toBeLessThanOrEqual(20);
    const avg = (ds: typeof days) => ds.reduce((a, d) => a + d.entries, 0) / ds.length;
    expect(avg(weekend)).toBeGreaterThan(avg(weekday));
    expect(avg(weekday)).toBeGreaterThan(60);
  });

  it('pas de clients tant que la salle ne peut pas ouvrir (sans accueil ni bloc)', () => {
    const game = installSystems(Game.create(1, { day: 0, minute: 600 }));
    run(game, 600);
    expect(game.state.stats.days.reduce((a, d) => a + d.entries, 0)).toBe(0);
  });
});

describe('Choix d’un bloc (4.4)', () => {
  const bloc = (id: number, grade: number, setDay = 30): Bloc => ({
    id,
    wallId: 1,
    color: colorForGrade(scale, grade),
    name: `B${id}`,
    status: 'open',
    setDay,
    gradeIdx: grade,
    trueIdx: grade,
  });
  const ctx: ChoiceContext = { scale, day: 30, walls: new Map(), busy: new Map() };
  const beginner = { level: 3, profile: 'debutant' as const, sends: [], tries: {} };

  it('un débutant ne choisit jamais un 7A', () => {
    const r = createRng(9);
    const blocs = [bloc(1, 11), bloc(2, 3), bloc(3, 4)];
    for (let i = 0; i < 1000; i++) expect(chooseBloc(r, beginner, blocs, ctx, false)?.id).not.toBe(1);
    expect(chooseBloc(r, beginner, [bloc(1, 11)], ctx, false)).toBeNull();
  });

  it('un bloc récent est plus choisi qu’un vieux bloc de même niveau', () => {
    const r = createRng(10);
    const recent = bloc(1, 3, 29);
    const old = bloc(2, 3, 0);
    let n = 0;
    for (let i = 0; i < 2000; i++) if (chooseBloc(r, beginner, [recent, old], ctx, false)?.id === 1) n++;
    expect(n / 2000).toBeGreaterThan(0.6);
  });

  it('un bloc déjà enchaîné ou très demandé est moins choisi', () => {
    const r = createRng(11);
    const a = bloc(1, 3);
    const b = bloc(2, 3);
    let n = 0;
    for (let i = 0; i < 2000; i++) if (chooseBloc(r, { ...beginner, sends: [1] }, [a, b], ctx, false)?.id === 1) n++;
    expect(n / 2000).toBeLessThan(0.25);
    const busy: ChoiceContext = { ...ctx, busy: new Map([[1, 3]]) };
    n = 0;
    for (let i = 0; i < 2000; i++) if (chooseBloc(r, beginner, [a, b], busy, false)?.id === 1) n++;
    expect(n / 2000).toBeLessThan(0.4);
  });
});

describe('Essais (4.5)', () => {
  it('client 6A sur bloc 6A : environ 50 % de réussite (±10 %)', () => {
    expect(successProbability(5, 0, 5)).toBeCloseTo(0.5, 6);
    const r = createRng(12);
    let ok = 0;
    for (let i = 0; i < 2000; i++) if (chance(r, successProbability(5, 0, 5))) ok++;
    expect(ok / 2000).toBeGreaterThan(0.4);
    expect(ok / 2000).toBeLessThan(0.6);
  });

  it('plus facile = plus de réussite, la fatigue fait baisser', () => {
    expect(successProbability(6, 0, 5)).toBeGreaterThan(0.7);
    expect(successProbability(5, 0, 7)).toBeLessThan(0.15);
    expect(successProbability(5, 0.8, 5)).toBeLessThan(successProbability(5, 0, 5));
  });
});

describe('Humeur (4.6)', () => {
  it('sans bloc à son niveau, le client râle (bulle) et son humeur baisse', () => {
    const game = testGym([10, 10, 11, 11, 12, 12, 10, 11]);
    game.state.time.day = 3;
    game.state.time.minute = 17 * 60;
    let seen: { mood: number; level: number } | null = null;
    for (let i = 0; i < 240 && !seen; i++) {
      game.tick();
      const c = game.state.clients.find((x) => x.bubble?.text === 'Pas de bloc à mon niveau');
      if (c) seen = { mood: c.mood, level: c.level };
    }
    expect(seen).not.toBeNull();
    expect(seen!.level).toBeLessThan(9);
    expect(seen!.mood).toBeLessThan(0.65);
  });
});

describe('Ressenti de la cotation (4.8)', () => {
  const vert = (trueIdx: number): Bloc => ({ id: 1, wallId: 1, color: 'vert', name: 'Vert 1', status: 'open', setDay: 0, gradeIdx: 3, trueIdx });

  it('un « vert » qui est en réalité un 6B déclenche « Trop dur pour un vert »', () => {
    const r = createRng(13);
    const texts = Array.from({ length: 200 }, () => gradeComplaint(r, scale, vert(7), 6));
    expect(texts.filter((t) => t !== null).length).toBeGreaterThan(180);
    expect(texts.some((t) => t === 'Trop dur pour un vert !')).toBe(true);
    const fair = Array.from({ length: 200 }, () => gradeComplaint(r, scale, vert(2.5), 3));
    expect(fair.filter((t) => t !== null).length).toBeLessThan(20);
  });

  it('des blocs mal cotés font chuter la réputation', () => {
    const fair = testGym(TYPICAL, { seed: 21 });
    const wrong = testGym(TYPICAL, { seed: 21, label: 'jaune' }); // tout est annoncé « jaune »
    for (const g of [fair, wrong]) run(g, 3 * MINUTES_PER_DAY);
    const complaints = (g: Game) => g.state.stats.days.reduce((a, d) => a + d.complaints, 0);
    expect(complaints(wrong)).toBeGreaterThan(complaints(fair) * 3);
    expect(wrong.state.gym.reputation.stars).toBeLessThan(fair.state.gym.reputation.stars - 0.3);
  });

  it('la réputation est la moyenne glissante des avis', () => {
    const rep = initialReputation();
    for (let i = 0; i < 100; i++) addReview(rep, { day: 0, minute: 0, stars: 5, text: 'Top', profile: 'habitue' });
    expect(rep.stars).toBe(5);
    expect(rep.reviews).toHaveLength(30);
  });
});

describe('Absence (4.9, 4.10)', () => {
  it('7 jours d’absence rattrapés en moins de 2 s, fréquentation proche de la simulation détaillée (±10 %)', () => {
    const detailed = testGym(TYPICAL, { seed: 31 });
    run(detailed, 7 * MINUTES_PER_DAY);
    const quick = testGym(TYPICAL, { seed: 32 });
    const t0 = performance.now();
    new TimeDriver(quick, 60_000).catchUp(7 * MINUTES_PER_DAY * 60_000);
    expect(performance.now() - t0).toBeLessThan(2000);
    const entries = (g: Game) => g.state.stats.days.reduce((a, d) => a + d.entries, 0);
    // Recettes hors abonnements : sur 7 jours, une vingtaine d'abonnements payés d'avance font trop varier le total
    const revenue = (g: Game) => g.state.stats.days.reduce((a, d) => a + d.revenueCents - (d.ledger?.abonnements ?? 0), 0);
    expect(Math.abs(entries(quick) / entries(detailed) - 1)).toBeLessThan(0.1);
    expect(Math.abs(revenue(quick) / revenue(detailed) - 1)).toBeLessThan(0.1);
  });

  it('le rapport d’absence est cohérent avec la compta', () => {
    const game = testGym(TYPICAL, { seed: 33 });
    game.state.time.minute = 17 * 60;
    const money0 = game.state.gym.money;
    new TimeDriver(game, 60_000).catchUp(3 * 60 * 60_000);
    const rep = game.takeAbsenceReport();
    expect(rep).not.toBeNull();
    expect(rep!.minutes).toBe(180);
    expect(rep!.visitors).toBeGreaterThan(10);
    // Recettes : entrées, carnets, chaussons, abonnements ; charges : consommables par visiteur
    expect(rep!.revenueCents).toBeGreaterThan(rep!.visitors * 1000);
    expect(rep!.expensesCents).toBe(rep!.visitors * 40);
    expect(game.state.gym.money - money0).toBe(rep!.revenueCents - rep!.expensesCents);
    expect(game.takeAbsenceReport()).toBeNull();
  });

  it('une courte absence (moins de 30 min) reste simulée en détail', () => {
    const game = testGym(TYPICAL, { seed: 34 });
    game.state.time.minute = 18 * 60;
    new TimeDriver(game, 60_000).catchUp(10 * 60_000);
    expect(game.absenceReport).toBeNull();
    expect(game.state.clients.length).toBeGreaterThan(0);
  });
});

describe('Étiquette de cotation (changer la cotation sans rouvrir le bloc)', () => {
  it('recoter un bloc trop dur fait disparaître les plaintes et change qui le choisit', () => {
    const game = testGym([7]); // un vrai 6B…
    const b = game.state.gym.blocs[0]!;
    b.color = 'vert'; // … ouvert en prises vertes
    const r = createRng(40);
    const complaints = () => Array.from({ length: 200 }, () => gradeComplaint(r, scale, b, 6)).filter(Boolean).length;
    expect(complaints()).toBeGreaterThan(150);
    expect(game.dispatch({ type: 'setBlocLabel', id: b.id, color: 'rouge' })).toEqual({ ok: true });
    expect(b.label).toBe('rouge');
    expect(complaints()).toBeLessThan(40);
    // Un débutant ne s'y risque plus : l'étiquette annonce un rouge
    const ctx: ChoiceContext = { scale, day: 0, walls: new Map(), busy: new Map() };
    expect(chooseBloc(r, { level: 2, profile: 'debutant', sends: [], tries: {} }, [b], ctx, false)).toBeNull();
    // Remettre la couleur des prises efface l'étiquette
    game.dispatch({ type: 'setBlocLabel', id: b.id, color: 'vert' });
    expect(b.label).toBeNull();
  });
});

describe('Rythme des clients (sous-pas) et pauses hors tapis', () => {
  it('les sous-pas tombent sur une grille fixe : même résultat quel que soit le découpage en images', () => {
    const a = testGym(TYPICAL, { seed: 3 });
    const b = testGym(TYPICAL, { seed: 3 });
    for (const g of [a, b]) {
      g.state.time.minute = 17 * 60;
      g.state.time.day = 5;
    }
    const da = new TimeDriver(a);
    const db = new TimeDriver(b);
    for (let i = 0; i < 90; i++) da.update(60_000 / 3); // 30 min par gros morceaux
    for (let i = 0; i < 30 * 60 * 2; i++) db.update(i % 2 ? 300 : 700); // et par petites images irrégulières
    expect(JSON.stringify(b.state.clients)).toBe(JSON.stringify(a.state.clients));
    expect(b.state.time.tick).toBe(a.state.time.tick);
  });

  it('un essai dure quelques dizaines de secondes et se termine sans attendre la minute suivante', () => {
    const g = testGym(TYPICAL, { seed: 5 });
    g.state.time.minute = 18 * 60;
    g.state.time.day = 5;
    const d = new TimeDriver(g);
    const durations: number[] = [];
    let lateEnds = 0;
    for (let i = 0; i < 60 * 60; i++) {
      d.update(1000);
      const now = g.state.time.tick * 60_000 + g.state.clock.carryMs;
      for (const c of g.state.clients)
        if (c.state === 'climbing' && c.attempt) {
          durations.push(c.attempt.endMs - c.attempt.startMs);
          if (now > c.attempt.endMs + 5000) lateEnds++;
        }
    }
    expect(durations.length).toBeGreaterThan(0);
    expect(Math.max(...durations)).toBeLessThan(60_000);
    expect(lateEnds).toBe(0);
  });

  it('personne ne fait de pause assis sur les tapis', () => {
    const g = testGym(TYPICAL, { seed: 9 });
    g.state.time.minute = 17 * 60;
    g.state.time.day = 5;
    const d = new TimeDriver(g);
    const mats = g.state.gym.walls.map((w) => wallMatsRect(w));
    let seen = 0;
    for (let i = 0; i < 3 * 60 * 6; i++) {
      d.update(10_000);
      for (const c of g.state.clients) {
        if (c.state !== 'resting' && c.state !== 'waiting') continue;
        if (c.state === 'resting' && c.path.length) continue;
        seen++;
        const last = c.path[c.path.length - 1] ?? [c.x, c.z];
        const onMats = mats.some((r) => last[0] > r.minX && last[0] < r.maxX && last[1] > r.minZ && last[1] < r.maxZ);
        expect(onMats).toBe(false);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
