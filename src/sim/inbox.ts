import type { Game } from './game';

/** Messagerie du gérant : rappels de la semaine, incidents, départs… (affichée par la cloche 🔔). */
export type MessageLevel = 'info' | 'warn' | 'danger';

export interface Message {
  id: number;
  day: number;
  minute: number;
  level: MessageLevel;
  text: string;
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

export function notify(game: Game, level: MessageLevel, text: string): void {
  const s = game.state;
  const box = s.inbox;
  const m: Message = { id: box.nextId++, day: s.time.day, minute: s.time.minute, level, text };
  box.items.unshift(m);
  if (box.items.length > KEEP) box.items.length = KEEP;
  game.bus.emit('inbox:new', { id: m.id });
}

export function unreadCount(box: Inbox): number {
  return box.items.filter((m) => m.id > box.lastRead).length;
}
