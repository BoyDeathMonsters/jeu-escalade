import { describe, expect, it } from 'vitest';
import { deserialize, readSave, SaveError, SaveSlot, serialize, type Migration } from '../src/save/save';
import { TimeDriver } from '../src/sim/driver';
import { Game, type System } from '../src/sim/game';
import { nextFloat } from '../src/sim/rng';

const chaos: System = { name: 'hasard', tick: (g) => void nextFloat(g.state.rng) };

/** Partie qui a avancé et consommé du hasard, pour un test réaliste. */
function playedGame(seed = 42) {
  const game = Game.create(seed);
  game.addSystem(chaos);
  game.dispatch({ type: 'renameGym', name: 'Test Bloc' });
  game.dispatch({ type: 'setSpeed', speed: 10 });
  for (let i = 0; i < 1000; i++) game.tick();
  return game;
}

class MemoryStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

describe('Sauvegarde et chargement (1.5)', () => {
  it('sauvegarder puis recharger donne un état identique (deep-equal)', () => {
    const game = playedGame();
    const loaded = deserialize(serialize(game.state));
    expect(loaded).toEqual(game.state);
    expect(loaded).not.toBe(game.state);
  });

  it('une partie rechargée continue exactement comme l’originale (déterminisme)', () => {
    const a = playedGame();
    const b = new Game(deserialize(serialize(a.state)));
    b.addSystem(chaos);
    for (let i = 0; i < 2000; i++) { a.tick(); b.tick(); }
    expect(b.state).toEqual(a.state);
  });

  it('jeu fermé 3 h : au retour, la salle a vécu exactement 3 h à ×1', () => {
    const t0 = new Date('2026-12-02T17:00:00Z');
    const stayed = playedGame(); // référence : on aurait laissé le jeu ouvert à ×1
    const json = serialize(stayed.state, t0);

    const { state, savedAtMs } = readSave(json);
    const back = new Game(state);
    back.addSystem(chaos);
    const missed = new TimeDriver(back, 60_000).catchUp(Date.parse('2026-12-02T20:00:00Z') - savedAtMs);

    for (let i = 0; i < 180; i++) stayed.tick();
    expect(missed).toBe(180);
    expect(back.state.time).toEqual(stayed.state.time);
    expect(back.state.rng).toEqual(stayed.state.rng);
  });

  it('le fichier est versionné et horodaté', () => {
    const file = JSON.parse(serialize(Game.create(1).state, new Date('2026-12-02T10:00:00Z')));
    expect(file).toMatchObject({ format: 'crux-save', version: 11, savedAt: '2026-12-02T10:00:00.000Z' });
  });

  it('une sauvegarde v1 est migrée jusqu’en v11', () => {
    const v1 = Game.create(1).state as unknown as Record<string, Record<string, unknown>>;
    delete v1.clock!.carryMs;
    const json = JSON.stringify({ format: 'crux-save', version: 1, savedAt: '2026-12-02T10:00:00Z', state: v1 });
    const s = deserialize(json);
    expect(s.clock.carryMs).toBe(0);
    expect(s.gym.walls).toEqual([]);
    expect(s.building.widthM).toBe(20);
    expect(s.gym.blocs).toEqual([]);
    expect(s.gym.reputation.stars).toBe(3);
    expect(s.clients).toEqual([]);
    expect(s.gym.decor).toEqual([]);
    expect(s.finance.pricing.entry).toBe(1400);
    expect(s.stats.weeks).toEqual([]);
    expect(s.staff.employees).toEqual([]);
    expect(s.jobs).toEqual([]);
    expect(s.finance.pricing.combo).toBe(7500);
    expect(s.agenda).toMatchObject({ courses: [], competitions: [], bookings: [], pending: [] });
    expect(s.career.mode).toBe('libre');
    expect(s.pros.packs.standard).toBe(1);
    expect(Object.keys(s.gym.holdStock).length).toBeGreaterThan(0);
  });

  it('refuse les fichiers invalides avec un message clair', () => {
    expect(() => deserialize('pas du json')).toThrow(SaveError);
    expect(() => deserialize('{"format":"autre"}')).toThrow(/pas une sauvegarde/);
    const tooNew = JSON.stringify({ format: 'crux-save', version: 99, state: {} });
    expect(() => deserialize(tooNew)).toThrow(/trop récente/);
    const incomplete = JSON.stringify({ format: 'crux-save', version: 11, state: { seed: 1 } });
    expect(() => deserialize(incomplete)).toThrow(/incomplète/);
  });

  it('applique les migrations dans l’ordre (v11 → v12 → v13)', () => {
    const order: number[] = [];
    const migrations: Record<number, Migration> = {
      11: (s) => { order.push(11); return { ...s, gym: { ...(s.gym as object), name: 'migré' } }; },
      12: (s) => { order.push(12); return s; },
    };
    const state = deserialize(serialize(Game.create(1).state), { migrations, currentVersion: 13 });
    expect(order).toEqual([11, 12]);
    expect(state.gym.name).toBe('migré');
    expect(() => deserialize(serialize(Game.create(1).state), { migrations: {}, currentVersion: 12 })).toThrow(/Aucune migration/);
  });

  it('emplacement de sauvegarde : save / has / load / clear', () => {
    const slot = new SaveSlot(new MemoryStorage());
    expect(slot.has()).toBe(false);
    expect(slot.load()).toBeNull();
    const game = playedGame();
    slot.save(game.state, new Date('2026-12-02T10:00:00Z'));
    expect(slot.has()).toBe(true);
    expect(slot.load()).toEqual({ state: game.state, savedAtMs: Date.parse('2026-12-02T10:00:00Z') });
    slot.clear();
    expect(slot.has()).toBe(false);
  });
});
