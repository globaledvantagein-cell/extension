import { isHiddenMember } from '../../shared/personName';
import type { Contact, OutreachGoal, ProfileSnapshot } from '../../shared/outreach.types';

/**
 * Every "should you write this at all" check, in one place and without browser code, so each
 * edge case is tested. Throws for what makes no sense to write; returns notices for what you
 * should know before sending.
 */
const MIN_PROFILE_TEXT_LENGTH = 150;
const FOLLOW_UP_WAIT_DAYS = 5;
const MAX_FOLLOW_UPS = 2;
const DAY_MS = 86_400_000;
/** LinkedIn's weekly limit on connection requests is about 100 for most accounts. */
export const DAILY_SAFE_LIMIT = 15;
export const WEEKLY_SAFE_LIMIT = 80;

const daysSince = (timestamp: number, now: number) => Math.max(0, Math.floor((now - timestamp) / DAY_MS));
const formatDays = (days: number) => (days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`);

interface WritingCheckInput {
  snapshot: ProfileSnapshot;
  goal: OutreachGoal;
  contact?: Contact;
  contacts: Contact[];
  /** The chat read from the page or pasted by you: enough for a follow-up without our own record. */
  earlierConversation?: string;
  now?: number;
}

/** What makes writing pointless, checked before any AI call is spent. */
export function assertWritable(snapshot: ProfileSnapshot): void {
  if (snapshot.isOwnProfile) throw new Error('This is your own profile. Open the profile of the person you want to write to.');
  if (isHiddenMember(snapshot.personName))
    throw new Error('LinkedIn hides this person ("LinkedIn Member") because they are outside your network. Find them by name, or through a shared connection, first.');
  if (snapshot.profileText.replace(/\s+/g, ' ').trim().length < MIN_PROFILE_TEXT_LENGTH)
    throw new Error('Their profile has not loaded yet. Scroll down the profile once so LinkedIn shows it, then try again.');
}

export function checkBeforeWriting({ snapshot, goal, contact, contacts, earlierConversation, now = Date.now() }: WritingCheckInput): string[] {
  assertWritable(snapshot);
  const notices: string[] = [];
  const sentToday = contacts.filter((saved) => saved.sentAt && now - saved.sentAt < DAY_MS).length;
  const sentThisWeek = contacts.filter((saved) => saved.sentAt && now - saved.sentAt < 7 * DAY_MS).length;
  if (sentThisWeek >= WEEKLY_SAFE_LIMIT)
    notices.push(`You sent ${sentThisWeek} messages in 7 days. LinkedIn limits connection requests to about 100 a week: slow down to protect your account.`);
  else if (sentToday >= DAILY_SAFE_LIMIT) notices.push(`You sent ${sentToday} today. A safe pace is about ${DAILY_SAFE_LIMIT} a day: maybe continue tomorrow.`);

  const statusNotices: Partial<Record<Contact['status'], string>> = {
    replied: 'They already replied to you. Answer in the chat yourself instead of sending a new message.',
    meeting: 'You already have a meeting with them.',
    onboarded: 'They are already onboarded.',
    notInterested: 'They said they are not interested. Writing again may annoy them.',
  };
  if (contact && statusNotices[contact.status]) notices.push(statusNotices[contact.status]!);
  if (contact?.status === 'invited' && !contact.acceptedAt && snapshot.connectionDegree !== '1st')
    notices.push('Your connection request is still waiting for them to accept. Wait for it: once they accept, Write gives you the first chat message.');

  if (goal === 'followUp') {
    const hasEarlier = Boolean(contact?.firstMessage || earlierConversation?.trim());
    if (!hasEarlier)
      throw new Error('To follow up, open your chat with them first (click Message on their profile), or paste what you sent into the box, then press Write again.');
    if (!contact?.sentAt) return notices;
    const daysAgo = daysSince(contact.sentAt, now);
    if (daysAgo < FOLLOW_UP_WAIT_DAYS) notices.push(`You wrote ${formatDays(daysAgo)}. Waiting 5 to 7 days before a follow-up works better.`);
    if (contact.followUpCount >= MAX_FOLLOW_UPS)
      notices.push(`You already followed up ${contact.followUpCount} times. More usually hurts more than it helps.`);
    return notices;
  }
  if (contact?.sentAt && contact.status === 'sent')
    notices.push(`You already wrote to ${contact.personName || 'them'} ${formatDays(daysSince(contact.sentAt, now))}. Choose "Follow-up" to nudge them instead.`);
  return notices;
}

const normalizeBusiness = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(gmbh|ug|ag|kg|e\.?k\.?|ltd|llc|inc|gbr|partg|mbb|kanzlei|law firm|rechtsanwalt|rechtsanwaltin|steuerberatung)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

interface BusinessCheckInput {
  profileId: string;
  business: string;
  personName: string;
  contacts: Contact[];
  listedBusinesses: string[];
}

/** Once we know their business: someone else there already contacted, or already on our Services page. */
export function checkBusiness({ profileId, business, personName, contacts, listedBusinesses }: BusinessCheckInput): string[] {
  const notices: string[] = [];
  const key = normalizeBusiness(business);
  if (key.length >= 3) {
    const colleague = contacts.find((saved) => saved.id !== profileId && saved.sentAt && normalizeBusiness(saved.company ?? '') === key);
    if (colleague) notices.push(`You already wrote to ${colleague.personName || 'someone'} at ${business}. Two messages to one business can look like spam.`);
  }
  const personKey = normalizeBusiness(personName);
  const listed = listedBusinesses.find((name) => {
    const listedKey = normalizeBusiness(name);
    return listedKey.length >= 3 && ((key.length >= 3 && (listedKey.includes(key) || key.includes(listedKey))) || (personKey.length >= 5 && listedKey.includes(personKey)));
  });
  if (listed) notices.push(`"${listed}" is already on our Services page. They may be onboarded already.`);
  return notices;
}
