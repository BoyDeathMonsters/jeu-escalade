import { settings } from '../ui/settings';
import { SoundEngine } from './sound';

/** Moteur de sons partagé : il suit les réglages du joueur. */
export const sound = new SoundEngine(settings.get());
settings.subscribe(() => sound.apply(settings.get()));
