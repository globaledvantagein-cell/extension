import type { Contact } from './outreach.types';

export const DAY_MS = 86_400_000;
export const FOLLOW_UP_AFTER_DAYS = 5;
export const MAX_FOLLOW_UPS = 2;

export const daysSince = (timestamp: number, now = Date.now()) => Math.max(0, Math.floor((now - timestamp) / DAY_MS));

/** Sent, no answer for 5 days or more, and fewer than two follow-ups so far. */
export function isFollowUpDue(contact: Contact, now = Date.now()): boolean {
  return (
    contact.status === 'sent' &&
    Boolean(contact.sentAt) &&
    daysSince(contact.sentAt!, now) >= FOLLOW_UP_AFTER_DAYS &&
    contact.followUpCount < MAX_FOLLOW_UPS
  );
}

/** The day a follow-up becomes due, or undefined when none is coming. */
export function deriveFollowUpDueAt(contact: Contact): number | undefined {
  if (contact.status !== 'sent' || !contact.sentAt || contact.followUpCount >= MAX_FOLLOW_UPS) return undefined;
  return contact.sentAt + FOLLOW_UP_AFTER_DAYS * DAY_MS;
}

const startOfDay = (timestamp: number) => new Date(timestamp).setHours(0, 0, 0, 0);
/** Whole calendar days from today to that day: 0 today, 1 tomorrow, -1 yesterday. */
export const calendarDaysFrom = (timestamp: number, now = Date.now()) => Math.round((startOfDay(timestamp) - startOfDay(now)) / DAY_MS);

const DAY_FORMAT = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const TIME_FORMAT = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

/** "today", "tomorrow", or "Thu 12 Dec"; with a time when asked: "today 14:00". */
export function formatDay(timestamp: number, { withTime = false, now = Date.now() } = {}): string {
  const days = calendarDaysFrom(timestamp, now);
  const day = days === 0 ? 'today' : days === 1 ? 'tomorrow' : days === -1 ? 'yesterday' : DAY_FORMAT.format(timestamp);
  return withTime ? `${day} ${TIME_FORMAT.format(timestamp)}` : day;
}
