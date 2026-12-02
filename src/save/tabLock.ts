/**
 * Un seul onglet joue à la fois : la partie tourne en continu et se sauvegarde toute seule,
 * deux onglets écraseraient la sauvegarde l'un de l'autre. L'onglet actif renouvelle un verrou
 * toutes les quelques secondes ; les autres passent en attente et proposent « Jouer ici ».
 */
export class TabLock {
  private readonly key = 'crux-active-tab';
  private readonly ttlMs = 10_000;
  active: boolean;

  constructor(
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    /** Identifiant de l'onglet (conservé d'un rechargement à l'autre via sessionStorage). */
    private readonly id: string,
    private readonly now: () => number = () => Date.now(),
    heartbeatMs = 3000,
  ) {
    this.active = this.free();
    if (this.active) this.claim();
    if (heartbeatMs > 0) setInterval(() => this.heartbeat(), heartbeatMs);
  }

  private read(): { id: string; t: number } | null {
    try {
      return JSON.parse(this.storage.getItem(this.key) ?? 'null');
    } catch {
      return null;
    }
  }

  /** Le verrou est-il libre (absent, à nous, ou abandonné) ? */
  free(): boolean {
    const l = this.read();
    return !l || l.id === this.id || this.now() - l.t > this.ttlMs;
  }

  claim(): void {
    this.storage.setItem(this.key, JSON.stringify({ id: this.id, t: this.now() }));
    this.active = true;
  }

  /** À appeler régulièrement : garde le verrou, ou constate qu'un autre onglet l'a pris. */
  heartbeat(): void {
    if (!this.active) return;
    if (this.free()) this.claim();
    else this.active = false;
  }
}
