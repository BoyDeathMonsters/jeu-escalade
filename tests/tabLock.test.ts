import { describe, expect, it } from 'vitest';
import { TabLock } from '../src/save/tabLock';

class MemoryStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

describe('Un seul onglet joue à la fois', () => {
  it('le premier onglet joue, le second attend ; « Jouer ici » fait basculer', () => {
    let now = 1000;
    const storage = new MemoryStorage();
    const a = new TabLock(storage, 'a', () => now, 0);
    const b = new TabLock(storage, 'b', () => now, 0);
    expect(a.active).toBe(true);
    expect(b.active).toBe(false);
    b.claim();
    now += 3000;
    a.heartbeat();
    expect(a.active).toBe(false);
    expect(b.active).toBe(true);
  });

  it('un onglet fermé sans prévenir libère le verrou au bout de 10 s ; un rechargement garde son tour', () => {
    let now = 0;
    const storage = new MemoryStorage();
    new TabLock(storage, 'a', () => now, 0);
    now = 5000;
    expect(new TabLock(storage, 'a', () => now, 0).active).toBe(true); // même onglet rechargé
    now = 16_000;
    expect(new TabLock(storage, 'b', () => now, 0).active).toBe(true);
  });
});
