/** What the content script read on the LinkedIn profile you have open. */
export interface ProfileSnapshot {
  profileUrl: string;
  personName: string;
  /** Visible text of the profile: headline, about, experience, services. */
  profileText: string;
  /** Visible text of their recent posts, when you opened their activity page in this tab. */
  postsText?: string;
  /** Their "Contact info" box: website, email, phone (the website is the best research lead). */
  contactInfo?: string;
  /** 1st, 2nd or 3rd as LinkedIn shows next to their name: decides chat or connection note. */
  connectionDegree?: '1st' | '2nd' | '3rd';
  /** Your own profile (LinkedIn shows "Add profile section" there): never write to yourself. */
  isOwnProfile?: boolean;
}

/**
 * Step 1 of 2: the messy LinkedIn page text cleaned into a short fact sheet by a fast model.
 * Everything here comes from their own page; empty when the page does not say.
 */
export interface ProfileDigest {
  personName: string;
  headline: string;
  currentRole: string;
  business: string;
  website: string;
  city: string;
  languages: string[];
  /** The services they offer, in their own words. */
  services: string[];
  clients: string;
  credentials: string;
  /** Their path in 2 or 3 short lines: past roles, how they got here. */
  background: string;
  /** Their own story, e.g. moved to Germany themselves. */
  personalStory: string;
  postTopics: string[];
  /** Up to 6 specific, true details, each ending with where it came from (about, experience, post…). */
  specificDetails: string[];
  /** True when they help individuals moving to, living in or working in Germany. */
  isServiceProvider: boolean;
  /** The language most of their profile is written in. */
  profileLanguage: string;
}

/** What the message is for: the first message, or a nudge after no reply. */
export type OutreachGoal = 'first' | 'followUp';

/**
 * Where the text goes on LinkedIn: a direct chat with a connection, an email-style message with a
 * Subject line (InMail or Open Profile), or the note of a connection request.
 */
export type OutreachChannel = 'chat' | 'inmail' | 'invitation';

/**
 * The path with someone: drafted → invited (connection note sent, waiting to accept) → sent (first
 * chat after they accepted, or a direct message) → follow-ups → replied → meeting → onboarded.
 */
export type ContactStatus = 'drafted' | 'invited' | 'sent' | 'replied' | 'meeting' | 'onboarded' | 'notInterested';

export const CONTACT_STATUSES: ContactStatus[] = ['drafted', 'invited', 'sent', 'replied', 'meeting', 'onboarded', 'notInterested'];

export const CONTACT_STATUS_LABELS: Record<ContactStatus, string> = {
  drafted: 'Drafted',
  invited: 'Invite sent',
  sent: 'Sent',
  replied: 'Replied',
  meeting: 'Meeting booked',
  onboarded: 'Onboarded',
  notInterested: 'Not interested',
};

/** What you can change on a person by hand (status, follow-ups you sent, a note). */
export interface ContactChanges {
  status?: ContactStatus;
  note?: string;
  followUpCount?: number;
  /** When the last message went out: a follow-up marked by hand restarts the follow-up timer. */
  sentAt?: number;
  /** The meeting you agreed on (0 clears it). */
  meetingAt?: number;
  /** A day you want to be reminded about them (0 clears it). */
  remindAt?: number;
  /** Seen as a 1st-degree connection after your invite (0 clears it). */
  acceptedAt?: number;
  /** When your connection request went out. */
  invitedAt?: number;
}

/** One person you wrote to, kept so you never message someone twice by accident. */
export interface Contact {
  /** linkedin.com/in/<slug>, lower case. */
  id: string;
  profileUrl: string;
  personName: string;
  company?: string;
  role?: string;
  /** Service category on the EJG Services page this business would sit in. */
  category?: string;
  status: ContactStatus;
  draftedAt: number;
  sentAt?: number;
  followUpCount: number;
  /** The first message as sent, so a follow-up can build on it. */
  firstMessage?: string;
  note?: string;
  /** The meeting you agreed on: shown in the tracker and reminded on the day. */
  meetingAt?: number;
  /** A day you asked to be reminded about them. */
  remindAt?: number;
  /** When your connection request went out, and its note (the first chat must not repeat it). */
  invitedAt?: number;
  inviteNote?: string;
  /** When the extension first saw them as a 1st-degree connection after your invite. */
  acceptedAt?: number;
}

export interface OutreachDrafts {
  /** Direct chat message to a connection: short and conversational. */
  chatMessage: string;
  /** A second chat message reacting to a different detail, for a one-click switch. */
  chatAlternative: string;
  /** Email-style message (InMail or Open Profile): a subject line and a slightly fuller body. */
  subject: string;
  inmailBody: string;
  /** Connection request note, 200 characters at most. */
  invitationNote: string;
  /** What the message is built on, shown so you can check it before sending. */
  hook: string;
  /** Other specific details the message could be built on instead (one click rewrites with one). */
  angles: string[];
  /** What the AI understood about them before writing, shown so you can check it. */
  understanding: {
    services: string;
    clients: string;
    distinct: string;
    ourUsersWhoNeedThem: string;
  };
  /** Which Services category the business fits, or "Not a fit". */
  category: string;
  /** False when the person does not look like a business that serves people moving to Germany. */
  isGoodFit: boolean;
  fitReason: string;
  personName: string;
  company: string;
  role: string;
  /** What a web search found about their business (plain lines), when anything was found. */
  research?: string;
}
