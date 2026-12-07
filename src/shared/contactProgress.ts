import { calendarDaysFrom, daysSince, deriveFollowUpDueAt, formatDay, isFollowUpDue } from './contactTiming';
import type { Contact, ContactStatus } from './outreach.types';

export type NextStepTone = 'due' | 'act' | 'wait' | 'done' | 'off';

/** One click that does the next step: open their profile (the widget writes there), move them on, or finish a reminder. */
export type NextAction =
  | { kind: 'open'; label: string }
  | { kind: 'status'; label: string; status: ContactStatus }
  | { kind: 'clearReminder'; label: string };

export interface NextStep {
  label: string;
  tone: NextStepTone;
  /** Lower comes first when sorting by "what to do next"; 0 to 2 is "to do" today. */
  rank: number;
  action?: NextAction;
}

const isFinished = (contact: Contact) => contact.status === 'onboarded' || contact.status === 'notInterested';

/** What to do next with one person, with real dates: from where you are with them, their meeting and your reminder. */
export function deriveNextStep(contact: Contact, now = Date.now()): NextStep {
  // A reminder you set wins on its day: you asked for it.
  if (contact.remindAt && !isFinished(contact) && calendarDaysFrom(contact.remindAt, now) <= 0)
    return { label: `Reminder ${formatDay(contact.remindAt, { now })}`, tone: 'due', rank: 1, action: { kind: 'clearReminder', label: 'Done' } };
  const step = deriveStatusStep(contact, now);
  // A later reminder shows when nothing else is happening.
  if (contact.remindAt && !isFinished(contact) && (step.tone === 'wait' || step.tone === 'off'))
    return { ...step, label: `Reminder ${formatDay(contact.remindAt, { now })}` };
  return step;
}

function deriveStatusStep(contact: Contact, now: number): NextStep {
  if (isFollowUpDue(contact, now)) {
    const dueDays = daysSince(deriveFollowUpDueAt(contact)!, now);
    return {
      label: `${contact.followUpCount ? 'Second follow-up' : 'Follow-up'} due${dueDays ? ` since ${formatDay(deriveFollowUpDueAt(contact)!, { now })}` : ' today'}`,
      tone: 'due',
      rank: 1,
      action: { kind: 'open', label: 'Follow up' },
    };
  }
  switch (contact.status) {
    case 'drafted':
      return { label: 'Not sent yet', tone: 'act', rank: 2, action: { kind: 'open', label: 'Send' } };
    case 'invited':
      return deriveInviteStep(contact, now);
    case 'replied':
      return { label: 'They replied: agree a time', tone: 'act', rank: 0, action: { kind: 'status', label: 'Meeting booked', status: 'meeting' } };
    case 'meeting':
      return deriveMeetingStep(contact, now);
    case 'onboarded':
      return { label: 'Onboarded', tone: 'done', rank: 6 };
    case 'notInterested':
      return { label: 'Closed', tone: 'off', rank: 7 };
    case 'sent': {
      const dueAt = deriveFollowUpDueAt(contact);
      if (!dueAt) return contact.sentAt ? { label: 'No answer after 2 follow-ups', tone: 'off', rank: 6 } : { label: 'Waiting', tone: 'wait', rank: 5 };
      return { label: `${contact.followUpCount ? 'Second follow-up' : 'Follow-up'} ${formatDay(dueAt, { now })}`, tone: 'wait', rank: 4 };
    }
  }
}

/** Most people accept within days; an invite still open after two weeks rarely gets accepted. */
const INVITE_STALE_DAYS = 14;

function deriveInviteStep(contact: Contact, now: number): NextStep {
  if (contact.acceptedAt)
    return { label: `Accepted ${formatDay(contact.acceptedAt, { now })}: send the first message`, tone: 'due', rank: 1, action: { kind: 'open', label: 'Write' } };
  const invitedAt = contact.invitedAt ?? contact.sentAt;
  if (invitedAt && daysSince(invitedAt, now) >= INVITE_STALE_DAYS)
    return { label: `Not accepted since ${formatDay(invitedAt, { now })}`, tone: 'off', rank: 6 };
  return { label: `Waiting to accept${invitedAt ? ` (sent ${formatDay(invitedAt, { now })})` : ''}`, tone: 'wait', rank: 4 };
}

function deriveMeetingStep(contact: Contact, now: number): NextStep {
  if (!contact.meetingAt) return { label: 'Meeting booked: add the date', tone: 'act', rank: 2 };
  const days = calendarDaysFrom(contact.meetingAt, now);
  const when = formatDay(contact.meetingAt, { withTime: true, now });
  if (days === 0) return { label: `Meeting ${when}`, tone: 'due', rank: 0, action: { kind: 'status', label: 'Onboarded', status: 'onboarded' } };
  if (days > 0) return { label: `Meeting ${when}`, tone: 'wait', rank: 3 };
  return { label: `Met ${formatDay(contact.meetingAt, { now })}: onboard them`, tone: 'act', rank: 2, action: { kind: 'status', label: 'Onboarded', status: 'onboarded' } };
}

/** The latest thing that happened with this person. */
export const deriveLastActivityAt = (contact: Contact) => Math.max(contact.sentAt ?? 0, contact.draftedAt);

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

/** A past moment: "today", "yesterday", "3 d ago", then the date. */
export function formatWhen(timestamp?: number): string {
  if (!timestamp) return '';
  const days = daysSince(timestamp);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} d ago`;
  return DATE_FORMAT.format(timestamp);
}

/** Everyone who needs you today: replies, due follow-ups, reminders, today's meetings, unsent drafts. */
export const isToDoToday = (contact: Contact, now = Date.now()) => deriveNextStep(contact, now).rank <= 2;
