import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/sim/events';
import { Game } from '../src/sim/game';

describe('Commandes et bus d’événements (1.4)', () => {
  it('setSpeed modifie l’état, enlève la pause et émet les événements attendus', () => {
    const game = Game.create(1);
    game.dispatch({ type: 'setPaused', paused: true });
    const log: string[] = [];
    game.bus.onAny((type, payload) => log.push(`${String(type)} ${JSON.stringify(payload)}`));

    expect(game.dispatch({ type: 'setSpeed', speed: 3 })).toEqual({ ok: true });
    expect(game.state.clock).toMatchObject({ speed: 3, paused: false });
    expect(log).toEqual(['clock:speed {"speed":3}', 'clock:pause {"paused":false}']);
  });

  it('une vitesse invalide est refusée sans modifier l’état ni émettre', () => {
    const game = Game.create(1);
    const log: unknown[] = [];
    game.bus.onAny((t) => log.push(t));
    for (const speed of [0, -3, 2.5, 1001, NaN]) expect(game.dispatch({ type: 'setSpeed', speed }).ok).toBe(false);
    expect(game.state.clock.speed).toBe(1);
    expect(log).toEqual([]);
  });

  it('vitesse libre : on peut choisir ×56 ou ×100', () => {
    const game = Game.create(1);
    expect(game.dispatch({ type: 'setSpeed', speed: 56 })).toEqual({ ok: true });
    expect(game.state.clock.speed).toBe(56);
    expect(game.dispatch({ type: 'setSpeed', speed: 1000 }).ok).toBe(true);
  });

  it('togglePause alterne et n’émet que lors d’un vrai changement', () => {
    const game = Game.create(1);
    const pauses: boolean[] = [];
    game.bus.on('clock:pause', ({ paused }) => pauses.push(paused));
    game.dispatch({ type: 'togglePause' });
    game.dispatch({ type: 'togglePause' });
    game.dispatch({ type: 'setPaused', paused: false }); // déjà en marche : rien
    expect(pauses).toEqual([true, false]);
  });

  it('renameGym nettoie le nom et refuse un nom vide ou trop long', () => {
    const game = Game.create(1);
    const names: string[] = [];
    game.bus.on('gym:renamed', ({ name }) => names.push(name));
    expect(game.dispatch({ type: 'renameGym', name: '  Bloc Party  ' }).ok).toBe(true);
    expect(game.state.gym.name).toBe('Bloc Party');
    expect(game.dispatch({ type: 'renameGym', name: '   ' }).ok).toBe(false);
    expect(game.dispatch({ type: 'renameGym', name: 'x'.repeat(41) }).ok).toBe(false);
    expect(names).toEqual(['Bloc Party']);
  });

  it('le bus permet de se désabonner', () => {
    const bus = new EventBus<{ ping: { n: number } }>();
    const got: number[] = [];
    const off = bus.on('ping', ({ n }) => got.push(n));
    bus.emit('ping', { n: 1 });
    off();
    bus.emit('ping', { n: 2 });
    expect(got).toEqual([1]);
  });

  it('les systèmes sont appelés à chaque tick', () => {
    const game = Game.create(1);
    let calls = 0;
    game.addSystem({ name: 'compteur', tick: () => calls++ });
    for (let i = 0; i < 10; i++) game.tick();
    expect(calls).toBe(10);
  });
});
