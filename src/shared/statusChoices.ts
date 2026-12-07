import { CONTACT_STATUS_LABELS, type Contact, type ContactChanges, type ContactStatus } from './outreach.types';

/**
 * What you pick in a status menu, in the order things happen: the stored statuses, with the invite
 * split into sent and accepted, and "Sent" split into the first message and each follow-up.
 */
export const STATUS_CHOICES = ['drafted', 'invited', 'accepted', 'sent', 'followUp1', 'followUp2', 'replied', 'meeting', 'onboarded', 'notInterested'] as const;
export type StatusChoice = (typeof STATUS_CHOICES)[number];

export const STATUS_CHOICE_LABELS: Record<StatusChoice, string> = {
  drafted: CONTACT_STATUS_LABELS.drafted,
  invited: CONTACT_STATUS_LABELS.invited,
  accepted: 'Invite accepted',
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
  invited: '',
  accepted: 'warn',
  sent: '',
  followUp1: 'warn',
  followUp2: 'warn',
  replied: 'accent',
  meeting: 'accent',
  onboarded: 'ok',
  notInterested: 'error',
};

export function deriveStatusChoice(contact: Contact): StatusChoice {
  if (contact.status === 'invited') return contact.acceptedAt ? 'accepted' : 'invited';
  if (contact.status !== 'sent') return contact.status;
  if (contact.followUpCount >= 2) return 'followUp2';
  return contact.followUpCount === 1 ? 'followUp1' : 'sent';
}

/** The stored change for a choice. A message you mark by hand starts or restarts its 5-day timer. */
export function toContactChanges(choice: StatusChoice, contact?: Contact, now = Date.now()): ContactChanges {
  switch (choice) {
    case 'invited':
      return { status: 'invited', acceptedAt: 0, ...(contact?.invitedAt ? {} : { invitedAt: now, sentAt: now }) };
    case 'accepted':
      return { status: 'invited', ...(contact?.acceptedAt ? {} : { acceptedAt: now }), ...(contact?.invitedAt ? {} : { invitedAt: contact?.sentAt ?? now }) };
    case 'followUp1':
    case 'followUp2': {
      const followUpCount = choice === 'followUp1' ? 1 : 2;
      const isNewFollowUp = !contact || followUpCount > contact.followUpCount;
      return { status: 'sent', followUpCount, ...(isNewFollowUp ? { sentAt: now } : {}) };
    }
    case 'sent': {
      // After an invite, the first chat is new: its follow-up timer starts now.
      const isNewMessage = !contact?.sentAt || contact.status === 'invited' || contact.status === 'drafted';
      return { status: 'sent', followUpCount: 0, ...(isNewMessage ? { sentAt: now } : {}) };
    }
    default:
      return { status: choice as ContactStatus };
  }
}
