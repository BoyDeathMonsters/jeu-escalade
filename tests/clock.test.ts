import { describe, expect, it } from 'vitest';
import { TimeDriver } from '../src/sim/driver';
import { Game } from '../src/sim/game';
import { dayName, formatClock, formatDuration, isOpen, MINUTES_PER_DAY, realStart, weekOf } from '../src/sim/time';

const MIN = 60_000;
const HOUR = 60 * MIN;

/** Simule une présence du joueur : des images de `frameMs` pendant `totalMs` de temps réel. */
function present(driver: TimeDriver, totalMs: number, frameMs = 100) {
  let ticks = 0;
  for (let t = 0; t < totalMs; t += frameMs) ticks += driver.update(Math.min(frameMs, totalMs - t));
  return ticks;
}

function setup(speed = 1) {
  const game = Game.create(1, { day: 0, minute: 0 });
  game.dispatch({ type: 'setSpeed', speed });
  return { game, driver: new TimeDriver(game, MIN, 5000) };
}

describe('Horloge de jeu (1.2) : ×1 = temps réel', () => {
  it('une journée de jeu fait 24 h, la salle ouvre de 10:00 à 23:00', () => {
    expect(MINUTES_PER_DAY).toBe(1440);
    expect(isOpen(599)).toBe(false);
    expect(isOpen(600)).toBe(true);
    expect(isOpen(1379)).toBe(true);
    expect(isOpen(1380)).toBe(false);
  });

  it('×1 : 1 heure réelle = 60 minutes de jeu', () => {
    const { driver } = setup(1);
    expect(present(driver, HOUR)).toBe(60);
  });

  it('×3 : 20 min réelles = 1 h de jeu · ×10 : 1 h réelle = 10 h de jeu', () => {
    expect(present(setup(3).driver, 20 * MIN)).toBe(60);
    expect(present(setup(10).driver, HOUR)).toBe(600);
  });

  it('vitesse libre : ×56 pendant 10 min réelles = 560 min de jeu, ×100 pendant 1 min = 100 min', () => {
    expect(present(setup(56).driver, 10 * MIN)).toBe(560);
    expect(present(setup(100).driver, MIN, 16)).toBe(100);
  });

  it('la pause bloque le temps tant que le joueur est là', () => {
    const { game, driver } = setup(10);
    game.dispatch({ type: 'setPaused', paused: true });
    expect(present(driver, HOUR)).toBe(0);
  });

  it("absence (onglet caché, jeu fermé) : le monde continue à ×1, même en ×10 ou en pause", () => {
    const { game, driver } = setup(10);
    expect(driver.update(2 * HOUR)).toBe(120); // trou de 2 h entre deux images
    game.dispatch({ type: 'setPaused', paused: true });
    expect(driver.catchUp(3 * HOUR)).toBe(180);
    expect(driver.catchUp(-5000)).toBe(0); // horloge système reculée : rien
  });

  it('les secondes ne sont jamais perdues (reliquat conservé)', () => {
    const { game, driver } = setup(1);
    expect(driver.update(30_000 - 100)).toBe(0); // < seuil d'absence : présence
    expect(present(driver, 30_000)).toBe(0);
    expect(driver.update(100)).toBe(1);
    expect(game.state.clock.carryMs).toBeCloseTo(0, 6);
  });

  it('minuit : day:end puis day:start, ouverture et fermeture émises une fois par jour', () => {
    const { game } = setup();
    const log: string[] = [];
    game.bus.on('gym:open', () => log.push(`open ${formatClock(game.state.time.minute)}`));
    game.bus.on('gym:close', () => log.push(`close ${formatClock(game.state.time.minute)}`));
    game.bus.on('day:end', ({ day }) => log.push(`end ${day}`));
    game.bus.on('day:start', ({ day }) => log.push(`start ${day}`));
    for (let i = 0; i < MINUTES_PER_DAY; i++) game.tick();
    expect(log).toEqual(['open 10:00', 'close 23:00', 'end 0', 'start 1']);
    expect(game.state.time).toEqual({ tick: 1440, day: 1, minute: 0 });
  });

  it('les semaines : 7 jours → week:end(0) puis week:start(1), lundi', () => {
    const { game } = setup();
    const weeks: string[] = [];
    game.bus.on('week:end', ({ week }) => weeks.push(`end ${week}`));
    game.bus.on('week:start', ({ week }) => weeks.push(`start ${week}`));
    for (let i = 0; i < 7 * MINUTES_PER_DAY; i++) game.tick();
    expect(weeks).toEqual(['end 0', 'start 1']);
    expect(dayName(game.state.time.day)).toBe('Lundi');
    expect(weekOf(game.state.time.day)).toBe(1);
  });

  it("une nouvelle partie démarre à l'heure et au jour réels, en ×1 sans pause", () => {
    expect(realStart(new Date(2026, 11, 2, 19, 30))).toEqual({ day: 2, minute: 1170 }); // mercredi 19:30
    expect(realStart(new Date(2026, 11, 6, 0, 5))).toEqual({ day: 6, minute: 5 }); // dimanche
    const game = Game.create(1, realStart(new Date(2026, 11, 2, 19, 30)));
    expect(dayName(game.state.time.day)).toBe('Mercredi');
    expect(game.state.clock).toEqual({ speed: 1, paused: false, carryMs: 0 });
  });

  it('« Passer à l’ouverture » : de 23:30 au lendemain 10:00, avec tous les événements', () => {
    const game = Game.create(1, { day: 4, minute: 23 * 60 + 30 }); // vendredi 23:30
    const log: string[] = [];
    game.bus.on('day:start', ({ day }) => log.push(`start ${day}`));
    game.bus.on('gym:open', ({ day }) => log.push(`open ${day}`));
    game.bus.on('time:skipped', ({ minutes }) => log.push(`skip ${minutes}`));
    expect(game.dispatch({ type: 'skipToOpening' })).toEqual({ ok: true });
    expect(game.state.time).toMatchObject({ day: 5, minute: 600 });
    expect(log).toEqual(['start 5', 'open 5', `skip ${30 + 600}`]);
  });

  it('« Passer à l’ouverture » : à 02:00, on arrive à 10:00 le même jour ; refusé si c’est ouvert', () => {
    const game = Game.create(1, { day: 1, minute: 120 });
    game.dispatch({ type: 'skipToOpening' });
    expect(game.state.time).toMatchObject({ day: 1, minute: 600 });
    expect(game.dispatch({ type: 'skipToOpening' })).toEqual({ ok: false, reason: 'La salle est déjà ouverte' });
  });

  it('formatage', () => {
    expect(formatClock(600)).toBe('10:00');
    expect(formatClock(1439)).toBe('23:59');
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(0)).toBe('0 min');
    expect(formatDuration(180)).toBe('3 h');
    expect(formatDuration(1440 * 2 + 3 * 60 + 12)).toBe('2 j 3 h 12 min');
  });
});
