import { describe, expect, it } from 'vitest';
import { installSystems } from '../src/sim/clientSystem';
import { TimeDriver } from '../src/sim/driver';
import { Game } from '../src/sim/game';
import type { GradeColor } from '../src/sim/grades';
import { shiftStatus, STAFF, wallBlocCapacity } from '../src/sim/staff';

describe('Ouvreur : horaires et pan plein', () => {
  it('statut d’horaire : au travail en semaine le matin, sinon prochaine reprise (lundi après un chantier lancé le samedi)', () => {
    expect(shiftStatus(1, 9 * 60, false)).toMatchObject({ working: true });
    expect(shiftStatus(5, 15 * 60, false)).toMatchObject({ working: false, day: 7, minute: STAFF.setterShift.start }); // samedi → lundi
    expect(shiftStatus(5, 9 * 60, true)).toMatchObject({ working: true }); // samedi en rush
    expect(shiftStatus(2, 20 * 60, false)).toMatchObject({ working: false, day: 3 });
  });

  it('un brief trop gros pour le pan : l’ouvreuse remplit le pan puis le chantier se termine, avec un seul message', () => {
    const game = installSystems(Game.create(3, { day: 0, minute: 6 * 60 }, 'normal'));
    const s = game.state;
    s.gym.money = 30_000_000;
    s.agenda.nextAleaDay = 1e9;
    game.dispatch({ type: 'buildZone', spec: { type: 'accueil', x: 15.5, z: 10.5, w: 4, d: 1.5 } });
    game.dispatch({ type: 'buildWall', spec: { x: 4.5, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.2, angle: 0 }], mats: true } });
    const colors: GradeColor[] = ['jaune', 'vert', 'bleu', 'rouge'];
    for (const c of colors) {
      game.dispatch({ type: 'buyPack', pack: 'pack-mixte', color: c });
      game.dispatch({ type: 'buyPack', pack: 'pack-bacs', color: c });
      game.dispatch({ type: 'buyPack', pack: 'pack-pieds', color: c });
    }
    const id = s.gym.nextId++;
    s.staff.candidates.push({ id, name: 'Inès B.', role: 'ouvreur', skill: 0.8, speed: 14, style: 'varie', salaryMonthCents: 240000 });
    game.dispatch({ type: 'hire', candidateId: id });
    const brief = Array.from({ length: 27 }, (_, i) => colors[i % 4]!);
    expect(brief.length).toBeGreaterThan(wallBlocCapacity(8));
    expect(game.dispatch({ type: 'startJob', wallId: s.gym.walls[0]!.id, colors: brief, setterIds: [id], rush: false, style: 'varie', strip: false }).ok).toBe(true);
    const driver = new TimeDriver(game, 60_000, 5000);
    for (let i = 0; i < 5 * 1440 && s.jobs.length; i++) driver.update(60_000);
    expect(s.jobs.length).toBe(0);
    expect(s.gym.blocs.length).toBeGreaterThan(5);
    expect(s.inbox.items.filter((m) => /Pan plein/.test(m.text)).length).toBe(1);
    expect(s.inbox.items.filter((m) => /n'a pas pu ouvrir/.test(m.text)).length).toBe(0);
    expect(s.gym.walls[0]!.closed).toBeFalsy();
  });
});
