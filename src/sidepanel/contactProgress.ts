import type { Contact } from '../shared/outreach.types';
import { daysSince, FOLLOW_UP_AFTER_DAYS, isFollowUpDue } from './hooks/useContacts';

export type NextStepTone = 'due' | 'act' | 'wait' | 'done' | 'off';

export interface NextStep {
  label: string;
  tone: NextStepTone;
  /** Lower comes first when sorting by "what to do next". */
  rank: number;
}

/** What to do next with one person, worked out from where you are with them. */
export function deriveNextStep(contact: Contact): NextStep {
  if (isFollowUpDue(contact)) return { label: 'Follow up now', tone: 'due', rank: 1 };
  switch (contact.status) {
    case 'drafted':
      return { label: 'Not sent yet', tone: 'act', rank: 2 };
    case 'replied':
      return { label: 'Agree a time', tone: 'act', rank: 0 };
    case 'meeting':
      return { label: 'Hold the meeting', tone: 'act', rank: 3 };
    case 'onboarded':
      return { label: 'Done', tone: 'done', rank: 6 };
    case 'notInterested':
      return { label: 'Closed', tone: 'off', rank: 7 };
    case 'sent': {
      if (!contact.sentAt) return { label: 'Waiting', tone: 'wait', rank: 5 };
      if (contact.followUpCount >= 2) return { label: 'No answer: let go', tone: 'off', rank: 6 };
      const daysLeft = FOLLOW_UP_AFTER_DAYS - daysSince(contact.sentAt);
      return { label: `Follow up in ${daysLeft} d`, tone: 'wait', rank: 4 };
    }
  }
}

/** The latest thing that happened with this person. */
export const deriveLastActivityAt = (contact: Contact) => Math.max(contact.sentAt ?? 0, contact.draftedAt);

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

export function formatWhen(timestamp?: number): string {
  if (!timestamp) return '';
  const days = daysSince(timestamp);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} d ago`;
  return DATE_FORMAT.format(timestamp);
}
