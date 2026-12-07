import { CONTACT_STATUS_LABELS, type Contact, type ContactChanges, type ContactStatus } from './outreach.types';

/**
 * What you pick in a status menu: the stored statuses, with "Sent" split into the first message
 * and each follow-up, so where you are with someone reads in one place.
 */
export const STATUS_CHOICES = ['drafted', 'sent', 'followUp1', 'followUp2', 'replied', 'meeting', 'onboarded', 'notInterested'] as const;
export type StatusChoice = (typeof STATUS_CHOICES)[number];

export const STATUS_CHOICE_LABELS: Record<StatusChoice, string> = {
  drafted: CONTACT_STATUS_LABELS.drafted,
  sent: 'First message sent',
  followUp1: 'Follow-up 1 sent',
  followUp2: 'Follow-up 2 sent',
  replied: CONTACT_STATUS_LABELS.replied,
  meeting: CONTACT_STATUS_LABELS.meeting,
  onboarded: CONTACT_STATUS_LABELS.onboarded,
  notInterested: CONTACT_STATUS_LABELS.notInterested,
};

export const STATUS_CHOICE_TONES: Record<StatusChoice, string> = {
  drafted: '',
  sent: '',
  followUp1: 'warn',
  followUp2: 'warn',
  replied: 'accent',
  meeting: 'accent',
  onboarded: 'ok',
  notInterested: 'error',
};

export function deriveStatusChoice(contact: Contact): StatusChoice {
  if (contact.status !== 'sent') return contact.status;
  if (contact.followUpCount >= 2) return 'followUp2';
  return contact.followUpCount === 1 ? 'followUp1' : 'sent';
}

/** The stored change for a choice. A follow-up you mark by hand restarts its 5-day timer. */
export function toContactChanges(choice: StatusChoice, contact?: Contact, now = Date.now()): ContactChanges {
  if (choice === 'followUp1' || choice === 'followUp2') {
    const followUpCount = choice === 'followUp1' ? 1 : 2;
    const isNewFollowUp = !contact || followUpCount > contact.followUpCount;
    return { status: 'sent', followUpCount, ...(isNewFollowUp ? { sentAt: now } : {}) };
  }
  if (choice === 'sent') return { status: 'sent', followUpCount: 0, ...(contact?.sentAt ? {} : { sentAt: now }) };
  return { status: choice as ContactStatus };
}
