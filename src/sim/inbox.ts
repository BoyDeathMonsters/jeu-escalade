import type { Game } from './game';

/** Messagerie du gérant : rappels de la semaine, incidents, départs… (affichée par la cloche 🔔). */
export type MessageLevel = 'info' | 'warn' | 'danger';

export interface Message {
  id: number;
  day: number;
  minute: number;
  level: MessageLevel;
  text: string;
  /** Question (phase 8) : boutons de réponse ; sans réponse avant l'échéance, le choix par défaut s'applique. */
  choices?: { id: string; label: string }[];
  defaultChoice?: string;
  answered?: string;
  /** Ce qui s'est passé après la réponse. */
  outcome?: string;
}

export interface Inbox {
  items: Message[];
  /** Identifiant du dernier message lu. */
  lastRead: number;
  nextId: number;
}

const KEEP = 60;

export function emptyInbox(): Inbox {
  return { items: [], lastRead: 0, nextId: 1 };
}

export function notify(game: Game, level: MessageLevel, text: string): number {
  const s = game.state;
  const box = s.inbox;
  const m: Message = { id: box.nextId++, day: s.time.day, minute: s.time.minute, level, text };
  box.items.unshift(m);
  if (box.items.length > KEEP) box.items.length = KEEP;
  game.bus.emit('inbox:new', { id: m.id });
  return m.id;
}

/** Un message qui attend une réponse (boutons). Renvoie son identifiant. */
export function ask(game: Game, level: MessageLevel, text: string, choices: { id: string; label: string }[], defaultChoice: string): number {
  const id = notify(game, level, text);
  const m = game.state.inbox.items.find((x) => x.id === id)!;
  m.choices = choices;
  m.defaultChoice = defaultChoice;
  return id;
}

/** Questions encore sans réponse. */
export function pendingQuestions(box: Inbox): Message[] {
  return box.items.filter((m) => m.choices && !m.answered);
}

export function unreadCount(box: Inbox): number {
  return box.items.filter((m) => m.id > box.lastRead).length;
}
