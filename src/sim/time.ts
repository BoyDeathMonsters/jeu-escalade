import balance from '../data/balance.json';

/** La journée de jeu fait 24 h : à ×1, une minute de jeu = une minute réelle. */
export const MINUTES_PER_DAY = balance.time.minutesPerDay;
export const OPEN_MINUTE = balance.time.openMinute;
export const CLOSE_MINUTE = balance.time.closeMinute;
export const DAYS_PER_WEEK = 7;

const DAY_NAMES = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'] as const;

export function dayOfWeek(day: number): number {
  return day % DAYS_PER_WEEK;
}

export function dayName(day: number): string {
  return DAY_NAMES[dayOfWeek(day)] as string;
}

export function weekOf(day: number): number {
  return Math.floor(day / DAYS_PER_WEEK);
}

export function isOpen(minute: number): boolean {
  return minute >= OPEN_MINUTE && minute < CLOSE_MINUTE;
}

export function formatClock(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Durée en minutes de jeu → « 2 j 3 h 12 min ». */
export function formatDuration(minutes: number): string {
  const d = Math.floor(minutes / MINUTES_PER_DAY);
  const h = Math.floor((minutes % MINUTES_PER_DAY) / 60);
  const m = minutes % 60;
  const parts = [d && `${d} j`, h && `${h} h`, (m || (!d && !h)) && `${m} min`].filter(Boolean);
  return parts.join(' ');
}

/** Point de départ d'une nouvelle partie, calé sur l'heure et le jour réels (lundi = jour 0). */
export function realStart(date: Date): { day: number; minute: number } {
  return { day: (date.getDay() + 6) % 7, minute: date.getHours() * 60 + date.getMinutes() };
}
