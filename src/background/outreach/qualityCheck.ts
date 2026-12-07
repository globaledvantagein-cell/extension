import type { OutreachDrafts } from '../../shared/outreach.types';
import { INVITATION_NOTE_LIMIT } from './outreachText';

/**
 * Checks every draft in code, whatever the model claims: generic openers, sales words, anything
 * that explains our offer (that is for the call), links, length, and that it ends with the ask.
 * Each problem is one plain sentence, so it can be sent back to the model as a repair note.
 */
const GENERIC_OPENERS =
  /\b(i came across|i stumbled upon|i hope (this|you) (finds?|are)|i was (impressed|inspired)|i('m| am) reaching out|i wanted to reach out|impressive (profile|work|experience)|great work|amazing work|love what you)/i;
const SALES_WORDS =
  // Words that are normal in their own work ("register an address", "she leads the team",
  // "featured in Handelsblatt") are left out on purpose: only pitch wording is flagged.
  /\b(opportunit(y|ies)|partnership|partner program|exposure|new clients|more clients|promote you|promotion|advertis\w*|listing|feature (you|your)|sign ?up|commission|free of charge|for free|no cost|win-win|synergy|leverage|game.?changer|unlock|elevate|excited|thrilled|delighted)\b/i;
// Phrases that make a message read as AI-written, whatever its content.
const AI_TELLS =
  /\b(i saw how|i noticed|i see (that )?you|transition(ed|ing)?|navigat(e|ing)|journey|passionate|resonat\w*|i love how|impressive|valuable|insightful|seamless\w*|landscape|delve|empower\w*|looking forward to hearing|our users (at [\w ]+ )?are|as an? [\w ]+ at)\b/i;
// Claims about our users that the sender cannot back up with data.
const UNBACKED_CLAIMS =
  /\b(exactly what (my|our) users|(my|our) users (need|want|ask|love|keep)|(half|most|many|all) (of )?(the )?(people|users) (on|at|who use) our|\d+ ?% of (our|my))/i;
const OFFER_DETAILS = /\b(we set (it|everything) up|your (own )?profile on our|trusted providers?|recommend you to)\b/i;
const LINK_PATTERN = /https?:\/\/|www\.|\.com\b/i;
const CHAT_MAX_WORDS = 65;
const INMAIL_MAX_WORDS = 130;

const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** Once the listing form is in your chat, "listing" is just its name, not a pitch. */
const findSalesWord = (text: string, isOngoing: boolean) =>
  (isOngoing ? text.replace(/\blisting\b/gi, '') : text).match(SALES_WORDS)?.[0];

/** After the listing form, a meet is only offered for questions: no day is proposed for them. */
/** A connection note only earns the "Accept": the meeting is asked for in the chat afterwards. */
const MEETING_ASK_PATTERN = /\b(meet|meeting|call|coffee|zoom|google meet|catch up|\d+ ?min(ute)?s?)\b/i;
const FIXED_DAYS_PATTERN =/\b(today|tonight|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|this week|next week)\b/i;

export interface QualityOptions {
  /** You already talk with them (an open chat was read). */
  isOngoing?: boolean;
  /** The listing form link is already in the chat: you met them, the form is the only ask. */
  isFormSent?: boolean;
}

function checkText(label: string, text: string, maxWords: number, { isOngoing = false, isFormSent = false }: QualityOptions = {}): string[] {
  const problems: string[] = [];
  const generic = text.match(GENERIC_OPENERS)?.[0];
  if (generic) problems.push(`${label}: remove the generic phrase "${generic}" and open with the specific detail about them.`);
  const sales = findSalesWord(text, isOngoing);
  if (sales) problems.push(`${label}: the word "${sales}" sounds like a pitch; rephrase without it.`);
  const aiTell = text.match(AI_TELLS)?.[0];
  if (aiTell) problems.push(`${label}: "${aiTell}" sounds AI-written; say it the way a person would in a quick DM.`);
  const claim = text.match(UNBACKED_CLAIMS)?.[0];
  if (claim) problems.push(`${label}: "${claim}" claims something about our users we have no data for; say it as a possibility.`);
  const offer = text.match(OFFER_DETAILS)?.[0];
  if (offer) problems.push(`${label}: "${offer}" explains our offer; that is for the call, cut it.`);
  if (LINK_PATTERN.test(text)) problems.push(`${label}: remove the link or web address.`);
  if (countWords(text) > maxWords) problems.push(`${label}: ${countWords(text)} words is too long; stay under ${maxWords}.`);
  if (isFormSent) {
    const day = text.match(FIXED_DAYS_PATTERN)?.[0];
    if (day)
      problems.push(`${label}: "${day}" proposes a day. Do not suggest days: ask about the form, and only offer a quick meet at a time that suits them if they have questions.`);
    if (!/\?/.test(text)) problems.push(`${label}: ask whether they had a chance to fill in the form, as a question.`);
  } else if (!/\?/.test(text.split(/\n\s*\n/).slice(-2).join(' ')))
    problems.push(`${label}: end with the ask as a question: are they open to a short meeting (then the days as your availability).`);
  return problems;
}

/** Words worth recognising: capitalised names and long words from the hook and their business. */
function distinctiveWords(...sources: string[]): string[] {
  const common = /^(their|they|about|with|from|this|that|which|where|linkedin|profile|post|posts|website|business|company|services?|clients?|germany|german)$/i;
  return [...new Set(sources.join(' ').match(/[\p{L}\p{N}][\p{L}\p{N}&.+-]{3,}/gu) ?? [])].filter((word) => !common.test(word));
}

/**
 * Generic check: the message must name their business or something from the hook it claims to
 * be built on. A message that mentions none of it could have been sent to anyone.
 */
function checkPersonal(label: string, text: string, hook: string, company: string): string[] {
  const words = distinctiveWords(hook, company);
  if (!words.length) return [];
  const lowerText = text.toLowerCase();
  const isPersonal = words.some((word) => lowerText.includes(word.toLowerCase()));
  return isPersonal
    ? []
    : [`${label}: it names nothing specific about them. Build the first sentence on the hook ("${hook || company}") and name it.`];
}

export function findDraftProblems(
  drafts: Pick<OutreachDrafts, 'chatMessage' | 'inmailBody' | 'invitationNote' | 'subject'> & Partial<Pick<OutreachDrafts, 'hook' | 'company' | 'chatAlternative'>>,
  options: QualityOptions = {},
): string[] {
  const isOngoing = Boolean(options.isOngoing || options.isFormSent);
  const textOptions = { ...options, isOngoing };
  const hook = drafts.hook ?? '';
  const company = drafts.company ?? '';
  // Follow-ups stay personal too: they must name their business or the detail they react to.
  const problems = [
    ...checkText('chatMessage', drafts.chatMessage, CHAT_MAX_WORDS, textOptions),
    ...checkPersonal('chatMessage', drafts.chatMessage, hook, company),
    ...(drafts.chatAlternative ? checkText('chatAlternative', drafts.chatAlternative, CHAT_MAX_WORDS, textOptions) : []),
    ...checkText('inmailBody', drafts.inmailBody, INMAIL_MAX_WORDS, textOptions),
    ...checkPersonal('inmailBody', drafts.inmailBody, hook, company),
  ];
  const note = drafts.invitationNote;
  if (note.length > INVITATION_NOTE_LIMIT) problems.push(`invitationNote: ${note.length} characters; it must be under 190.`);
  if (GENERIC_OPENERS.test(note) || SALES_WORDS.test(note)) problems.push('invitationNote: no generic or sales wording.');
  if (MEETING_ASK_PATTERN.test(note) || FIXED_DAYS_PATTERN.test(note))
    problems.push('invitationNote: no meeting ask and no days in a connection note. Keep the reaction and who the sender is, and end with "glad to connect"; the meeting is asked for in the chat after they accept.');
  if (findSalesWord(drafts.subject, isOngoing)) problems.push('subject: make it about their work, not a pitch.');
  return problems;
}
