import type { Speed } from './state';

/** Catalogue de tous les événements émis par la simulation. */
export interface GameEvents {
  tick: { tick: number };
  'day:start': { day: number };
  'day:end': { day: number };
  'week:start': { week: number };
  'week:end': { week: number };
  'gym:open': { day: number };
  'gym:close': { day: number };
  'clock:speed': { speed: Speed };
  'clock:pause': { paused: boolean };
  'gym:renamed': { name: string };
  'time:skipped': { minutes: number };
  'money:changed': { money: number; delta: number; reason: string };
  /** Effet visuel seulement (billets qui volent) : un client paie (+) ou le joueur achète (−), à un endroit ou dans le HUD. */
  'fx:money': { cents: number; x?: number; z?: number };
  'wall:built': { id: number };
  'wall:updated': { id: number };
  'wall:removed': { id: number };
  'zone:built': { id: number };
  'zone:removed': { id: number };
  'decor:built': { id: number };
  'finance:changed': Record<string, never>;
  'staff:changed': Record<string, never>;
  'building:changed': Record<string, never>;
  'inbox:new': { id: number };
  'gym:bankrupt': { day: number };
  'decor:removed': { id: number };
  'stock:changed': Record<string, never>;
  'setting:changed': { wallId: number };
  'scale:changed': Record<string, never>;
  'game:loaded': Record<string, never>;
  'agenda:changed': Record<string, never>;
  'career:changed': Record<string, never>;
  'pros:changed': Record<string, never>;
  /** Fin d'un essai (effet sonore) : enchaîné, ou chute sur le tapis. */
  'climb:end': { success: boolean; x: number; z: number };
}

type Handler<P> = (payload: P) => void;
type AnyHandler<E> = <K extends keyof E>(type: K, payload: E[K]) => void;

export class EventBus<E> {
  private handlers = new Map<keyof E, Set<Handler<never>>>();
  private anyHandlers = new Set<AnyHandler<E>>();

  /** S'abonne à un événement. Renvoie une fonction de désabonnement. */
  on<K extends keyof E>(type: K, fn: Handler<E[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(fn as Handler<never>);
    return () => set.delete(fn as Handler<never>);
  }

  /** S'abonne à tous les événements (UI, debug, statistiques). */
  onAny(fn: AnyHandler<E>): () => void {
    this.anyHandlers.add(fn);
    return () => this.anyHandlers.delete(fn);
  }

  emit<K extends keyof E>(type: K, payload: E[K]): void {
    this.handlers.get(type)?.forEach((fn) => (fn as Handler<E[K]>)(payload));
    this.anyHandlers.forEach((fn) => fn(type, payload));
  }
}
