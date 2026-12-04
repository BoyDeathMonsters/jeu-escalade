import type { Settings } from '../ui/settings';

/**
 * Sons (10.2), tous générés avec la Web Audio API (aucun fichier) :
 * effets (caisse, achat, construction, chute, enchaînement, message, cartes), ambiance de salle
 * (brouhaha selon le monde présent, prises qui claquent) et une petite musique douce en boucle.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private ambience!: GainNode;
  private music!: GainNode;
  /** Lecteur pour tes fichiers et la radio (la musique générée passe par Web Audio). */
  private player: HTMLAudioElement | null = null;
  private playlist: string[] = [];
  private track = 0;
  private last = new Map<string, number>();
  private musicTimer: number | null = null;
  private nextBar = 0;
  private bar = 0;
  private settings: Settings;

  constructor(initial: Settings) {
    this.settings = initial;
  }

  /** Le navigateur n'autorise le son qu'après un geste du joueur. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.ambience = ctx.createGain();
    this.music = ctx.createGain();
    for (const g of [this.sfx, this.ambience, this.music]) g.connect(this.master);
    this.apply(this.settings);
    this.startMusic();
  }

  apply(s: Settings): void {
    this.settings = s;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.master, t, 0.05);
    this.sfx.gain.setTargetAtTime(s.sfx, t, 0.05);
    this.ambience.gain.setTargetAtTime(s.ambience, t, 0.05);
    this.music.gain.setTargetAtTime(s.musicSource === 'generee' ? s.music * 0.5 : 0, t, 0.2);
    this.updatePlayer();
  }

  // ------------------------------------------------------------ Tes musiques, radio

  /** Fichiers audio choisis par le joueur (pour cette session : le navigateur ne garde pas les fichiers). */
  setFiles(files: File[]): void {
    for (const u of this.playlist) URL.revokeObjectURL(u);
    this.playlist = files.map((f) => URL.createObjectURL(f));
    this.track = 0;
    if (this.player && this.settings.musicSource === 'fichiers') this.player.src = '';
    this.updatePlayer();
  }

  get fileCount(): number {
    return this.playlist.length;
  }

  /** Lecteur <audio> : suit la source, le volume, et passe au morceau suivant. */
  private updatePlayer(): void {
    const s = this.settings;
    const wanted = s.musicSource === 'radio' ? s.radioUrl : s.musicSource === 'fichiers' ? this.playlist[this.track % Math.max(1, this.playlist.length)] : undefined;
    if (!this.ctx) return; // pas avant le premier geste du joueur
    if (!wanted) {
      this.player?.pause();
      return;
    }
    if (!this.player) {
      this.player = new Audio();
      this.player.preload = 'none';
      this.player.addEventListener('ended', () => {
        if (this.settings.musicSource !== 'fichiers' || !this.playlist.length) return;
        this.track = (this.track + 1) % this.playlist.length;
        this.player!.src = this.playlist[this.track]!;
        void this.player!.play();
      });
    }
    this.player.volume = Math.max(0, Math.min(1, s.master * s.music));
    if (this.player.src !== wanted) {
      this.player.src = wanted;
      this.player.play().catch(() => this.onError?.());
    } else if (this.player.paused) this.player.play().catch(() => this.onError?.());
  }

  /** Appelé si la radio ou le fichier ne peut pas être lu (adresse invalide, hors ligne…). */
  onError: (() => void) | null = null;

  /** Limite la cadence d'un même son (vitesses rapides, foule). */
  private ok(kind: string, minMs: number): boolean {
    const now = performance.now();
    if (now - (this.last.get(kind) ?? -1e9) < minMs) return false;
    this.last.set(kind, now);
    return !!this.ctx && this.ctx.state === 'running';
  }

  private tone(freq: number, at: number, dur: number, type: OscillatorType, vol: number, out: AudioNode, slide?: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  private noise(at: number, dur: number, vol: number, out: AudioNode, filter: BiquadFilterType, freq: number): void {
    const ctx = this.ctx!;
    const len = Math.ceil(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(out);
    src.start(at);
  }

  // ------------------------------------------------------------ Effets

  /** Un client paie : petit « ka-ching ». */
  cash(): void {
    if (!this.ok('cash', 250)) return;
    const t = this.ctx!.currentTime;
    this.noise(t, 0.05, 0.25, this.sfx, 'highpass', 3000);
    this.tone(1318, t + 0.03, 0.18, 'triangle', 0.16, this.sfx);
    this.tone(1760, t + 0.09, 0.3, 'triangle', 0.14, this.sfx);
  }

  /** Le joueur achète : pièces qui tombent, plus grave. */
  spend(): void {
    if (!this.ok('spend', 150)) return;
    const t = this.ctx!.currentTime;
    for (let i = 0; i < 3; i++) this.tone(900 - i * 120, t + i * 0.05, 0.12, 'square', 0.05, this.sfx);
    this.noise(t, 0.12, 0.15, this.sfx, 'bandpass', 2500);
  }

  /** Construction : coups de marteau sur du bois. */
  build(): void {
    if (!this.ok('build', 200)) return;
    const t = this.ctx!.currentTime;
    for (let i = 0; i < 3; i++) {
      this.noise(t + i * 0.13, 0.08, 0.5, this.sfx, 'lowpass', 900);
      this.tone(180, t + i * 0.13, 0.08, 'sine', 0.25, this.sfx, 90);
    }
  }

  /** Chute sur le tapis : un « pouf » sourd. */
  fall(): void {
    if (!this.ok('fall', 350)) return;
    const t = this.ctx!.currentTime;
    this.tone(95, t, 0.25, 'sine', 0.35, this.sfx, 45);
    this.noise(t, 0.18, 0.35, this.sfx, 'lowpass', 400);
  }

  /** Bloc enchaîné : petit carillon qui monte. */
  send(): void {
    if (!this.ok('send', 400)) return;
    const t = this.ctx!.currentTime;
    [784, 988, 1175].forEach((f, i) => this.tone(f, t + i * 0.07, 0.35, 'sine', 0.09, this.sfx));
  }

  /** Nouveau message : clochette douce. */
  bell(): void {
    if (!this.ok('bell', 1200)) return;
    const t = this.ctx!.currentTime;
    this.tone(1046, t, 0.6, 'sine', 0.12, this.sfx);
    this.tone(1568, t + 0.02, 0.5, 'sine', 0.05, this.sfx);
  }

  /** Carte retournée (packs) : plus la rareté est haute, plus l'arpège est riche. */
  card(rarity: number): void {
    if (!this.ok('card', 80)) return;
    const t = this.ctx!.currentTime;
    this.noise(t, 0.08, 0.2, this.sfx, 'highpass', 2000);
    const notes = [523, 659, 784, 1046, 1318, 1568].slice(0, 2 + rarity);
    notes.forEach((f, i) => this.tone(f, t + 0.05 + i * 0.07, 0.4 + rarity * 0.1, 'triangle', 0.08, this.sfx));
  }

  // ------------------------------------------------------------ Ambiance

  /** Appelé à chaque image : de temps en temps une prise qui claque (plus il y a de monde, plus souvent). */
  updateCrowd(clients: number, open: boolean, dtMs: number): void {
    if (!this.ctx) return;
    if (open && clients > 0 && Math.random() < (dtMs / 1000) * Math.min(1.5, clients / 25) && this.ok('clack', 300)) {
      const t = this.ctx.currentTime;
      this.noise(t, 0.04, 0.12, this.ambience, 'bandpass', 1800 + Math.random() * 1200);
    }
  }

  // ------------------------------------------------------------ Musique

  /** Boucle douce (Am7 – Dm7 – G7 – Cmaj7), programmée un peu à l'avance. */
  private startMusic(): void {
    const ctx = this.ctx!;
    this.nextBar = ctx.currentTime + 0.5;
    const chords = [
      [220, 261.6, 329.6, 392],
      [146.8, 220, 261.6, 349.2],
      [196, 246.9, 293.7, 349.2],
      [130.8, 246.9, 329.6, 392],
    ];
    const beat = 60 / 76;
    const schedule = () => {
      while (this.nextBar < ctx.currentTime + 2) {
        const ch = chords[this.bar % chords.length]!;
        const t = this.nextBar;
        if (this.settings.music > 0 && this.settings.musicSource === 'generee') {
          // Nappe
          for (const f of ch) this.tone(f, t, beat * 4, 'triangle', 0.025, this.music);
          // Basse
          this.tone(ch[0]! / 2, t, beat * 1.6, 'sine', 0.09, this.music);
          this.tone(ch[0]! / 2, t + beat * 2, beat * 1.6, 'sine', 0.07, this.music);
          // Petite mélodie
          for (let i = 0; i < 4; i++) if ((this.bar + i) % 3 !== 0) this.tone(ch[(i + this.bar) % 4]! * 2, t + beat * (i + 0.5), beat * 0.8, 'sine', 0.03, this.music);
        }
        this.nextBar += beat * 4;
        this.bar++;
      }
    };
    schedule();
    this.musicTimer = window.setInterval(schedule, 500);
  }

  dispose(): void {
    if (this.musicTimer !== null) clearInterval(this.musicTimer);
    void this.ctx?.close();
  }
}
