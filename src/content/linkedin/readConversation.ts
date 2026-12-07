import { deriveFirstName } from '../../shared/personName';
import { queryEverywhere } from './composer';

/**
 * READ-ONLY: the chat you opened yourself with this person, as a transcript, so a follow-up can
 * build on what was said, and a reply can answer them. Nothing is clicked or opened for you.
 *
 * Checked on LinkedIn (REA + CDP, 7 Dec 2026): a chat is `.msg-convo-wrapper` on the messaging
 * page, or `.msg-overlay-conversation-bubble` when it pops up over a profile. Each message is a
 * `.msg-s-message-list__event`; the sender's name sits in `.msg-s-message-group__name` (first
 * message of a group only), the text in `.msg-s-event-listitem__body`, and messages from the
 * other person carry `msg-s-event-listitem--other`.
 */
const MAX_TRANSCRIPT_LENGTH = 4000;
const CHAT_SELECTOR = '.msg-overlay-conversation-bubble, .msg-convo-wrapper';
const EVENT_SELECTOR = '.msg-s-message-list__event';
const SENDER_SELECTOR = '.msg-s-message-group__name';
const BODY_SELECTOR = '.msg-s-event-listitem__body';
const FROM_THEM_SELECTOR = '.msg-s-event-listitem--other';

export interface OpenConversation {
  transcript: string;
  /** Who wrote the last message: decides between a follow-up and a reply. */
  lastFrom: 'them' | 'you';
  messageCount: number;
}

const cleanText = (text: string) => text.replace(/\s+/g, ' ').trim();

function readTranscript(chat: Element, theirName: string): OpenConversation | undefined {
  const lines: string[] = [];
  let lastFrom: OpenConversation['lastFrom'] = 'you';
  let previousSender = '';
  for (const event of Array.from(chat.querySelectorAll(EVENT_SELECTOR))) {
    const body = cleanText((event.querySelector(BODY_SELECTOR) as HTMLElement | null)?.innerText ?? '');
    if (!body) continue;
    const isFromThem = Boolean(event.querySelector(FROM_THEM_SELECTOR));
    const sender = isFromThem ? theirName || 'Them' : 'You';
    lines.push(sender === previousSender ? body : `${sender}: ${body}`);
    previousSender = sender;
    lastFrom = isFromThem ? 'them' : 'you';
  }
  if (!lines.length) return undefined;
  return { transcript: lines.join('\n').slice(-MAX_TRANSCRIPT_LENGTH), lastFrom, messageCount: lines.length };
}

/** The open chat with this person, or undefined when none is open. */
export function readOpenConversation(personName: string): OpenConversation | undefined {
  const firstName = deriveFirstName(personName).toLowerCase();
  const chats = queryEverywhere<HTMLElement>(CHAT_SELECTOR).filter((chat) => chat.getClientRects().length > 0);
  // Several chats can be open: use the one with this person (their name heads it or signs their messages).
  const chat = chats.find((candidate) => {
    const names = Array.from(candidate.querySelectorAll(SENDER_SELECTOR)).map((element) => cleanText(element.textContent ?? '').toLowerCase());
    const header = cleanText(candidate.innerText.slice(0, 300)).toLowerCase();
    // Chats link people as /in/ACoAA… ids, not profile addresses (checked 7 Dec 2026), so match by name.
    return (Boolean(firstName) && (names.some((name) => name.includes(firstName)) || header.includes(firstName)));
  });
  return chat ? readTranscript(chat, cleanText(personName)) : undefined;
}
