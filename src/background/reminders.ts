import { deriveNextStep } from '../shared/contactProgress';
import { calendarDaysFrom, formatDay, isFollowUpDue } from '../shared/contactTiming';
import type { Contact } from '../shared/outreach.types';
import { loadContacts } from '../storage/contacts.repository';
import { loadValue, saveValue, STORAGE_KEYS } from '../storage/storageKeys';

const MORNING_HOUR = 8;
const MEETING_NOTICE_MS = 30 * 60_000;
const NOTIFICATION_IDS = { today: 'ejg-outreach-today', meetingPrefix: 'ejg-outreach-meeting-' } as const;

interface ReminderState {
  /** The local day the morning summary was shown, so it comes once a day. */
  summaryDay?: string;
  /** Meetings already announced, so each comes once. */
  announcedMeetings: string[];
}

const localDay = (timestamp: number) => new Date(timestamp).toDateString();

/** What needs you today, counted for the toolbar badge: replies, due follow-ups, reminders, today's meetings. */
export function countDueToday(contacts: Contact[], now = Date.now()): number {
  return contacts.filter((contact) => deriveNextStep(contact, now).rank <= 1).length;
}

/** One line per kind, e.g. "2 replies to answer · 3 follow-ups due · Meeting with Hiromi Kuehn today 14:00". */
export function deriveTodaySummary(contacts: Contact[], now = Date.now()): string {
  const replies = contacts.filter((contact) => contact.status === 'replied').length;
  const accepted = contacts.filter((contact) => contact.status === 'invited' && contact.acceptedAt).length;
  const followUps = contacts.filter((contact) => isFollowUpDue(contact, now)).length;
  const reminders = contacts.filter((contact) => contact.remindAt && calendarDaysFrom(contact.remindAt, now) <= 0 && contact.status !== 'onboarded' && contact.status !== 'notInterested').length;
  const meetings = contacts.filter((contact) => contact.status === 'meeting' && contact.meetingAt && calendarDaysFrom(contact.meetingAt, now) === 0);
  return [
    replies ? `${replies} ${replies === 1 ? 'reply' : 'replies'} to answer` : '',
    accepted ? `${accepted} accepted your invite` : '',
    followUps ? `${followUps} follow-up${followUps === 1 ? '' : 's'} due` : '',
    reminders ? `${reminders} reminder${reminders === 1 ? '' : 's'}` : '',
    ...meetings.map((contact) => `Meeting with ${contact.personName} ${formatDay(contact.meetingAt!, { withTime: true, now })}`),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Badge, morning summary and meeting notices, from the contacts as they are now. */
export async function refreshReminders(now = Date.now()): Promise<void> {
  const contacts = await loadContacts();
  const dueCount = countDueToday(contacts, now);
  await chrome.action.setBadgeText({ text: dueCount ? String(dueCount) : '' });
  await chrome.action.setBadgeBackgroundColor({ color: '#c37d16' });

  const state = await loadValue<ReminderState>(STORAGE_KEYS.REMINDER_DAY, { announcedMeetings: [] });
  const today = localDay(now);
  const summary = deriveTodaySummary(contacts, now);
  if (state.summaryDay !== today && new Date(now).getHours() >= MORNING_HOUR && summary) {
    createNotification(NOTIFICATION_IDS.today, 'Your outreach today', summary);
    state.summaryDay = today;
  }
  for (const contact of contacts) {
    if (contact.status !== 'meeting' || !contact.meetingAt) continue;
    const meetingKey = `${contact.id}@${contact.meetingAt}`;
    const startsInMs = contact.meetingAt - now;
    if (startsInMs > 0 && startsInMs <= MEETING_NOTICE_MS && !state.announcedMeetings.includes(meetingKey)) {
      createNotification(`${NOTIFICATION_IDS.meetingPrefix}${contact.id}`, `Meeting with ${contact.personName}`, `Starts ${formatDay(contact.meetingAt, { withTime: true, now })}.${contact.note ? ` Note: ${contact.note}` : ''}`);
      state.announcedMeetings = [...state.announcedMeetings.slice(-50), meetingKey];
    }
  }
  await saveValue(STORAGE_KEYS.REMINDER_DAY, state);
}

function createNotification(notificationId: string, title: string, message: string) {
  chrome.notifications?.create(notificationId, { type: 'basic', iconUrl: chrome.runtime.getURL('/icon/128.png'), title, message, priority: 1 });
}

/** A click on any reminder opens the tracker. */
export function handleNotificationClick(notificationId: string): void {
  if (!notificationId.startsWith('ejg-outreach-')) return;
  void chrome.tabs.create({ url: chrome.runtime.getURL('/tracker.html') });
  chrome.notifications.clear(notificationId);
}
