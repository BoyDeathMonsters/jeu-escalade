import { Store } from './store';

/**
 * Réglages du joueur (10.4) : son, qualité, taille de l'interface, aide daltonisme, langue, tutoriel.
 * Ils sont gardés dans le navigateur, à part de la sauvegarde : une nouvelle partie les conserve.
 */
export type Lang = 'fr' | 'en';
export interface Settings {
  /** Volumes de 0 à 1. */
  master: number;
  sfx: number;
  ambience: number;
  music: number;
  /** Haute : ombres et pleine résolution ; basse : pour les petits PC. */
  quality: 'haute' | 'basse';
  /** Taille de l'interface (1 = normale). */
  uiScale: number;
  /** Aide daltonisme : la lettre de la couleur sur les étiquettes des blocs et dans les listes. */
  colorblind: boolean;
  lang: Lang;
  /** Tutoriel affiché (nouvelle partie). */
  tutorial: boolean;
  /** Musique : générée par le jeu, tes fichiers, une radio en ligne, ou rien. */
  musicSource: 'generee' | 'fichiers' | 'radio' | 'aucune';
  /** Adresse de la radio (flux https). */
  radioUrl: string;
}

const KEY = 'crux-settings';
export const DEFAULT_SETTINGS: Settings = { master: 0.8, sfx: 0.8, ambience: 0.5, music: 0.35, quality: 'haute', uiScale: 1, colorblind: false, lang: 'fr', tutorial: true, musicSource: 'generee', radioUrl: 'https://icecast.radiofrance.fr/fip-midfi.mp3' };

function load(): Settings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    return raw ? { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) } : { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export const settings = new Store<Settings>(load());
settings.subscribe(() => {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings.get()));
  } catch {
    /* stockage indisponible : réglages pour cette session seulement */
  }
});
