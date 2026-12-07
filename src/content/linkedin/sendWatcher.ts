import type { OutreachChannel } from '../../shared/outreach.types';
import { findComposer, readComposerText, type LinkedInComposer } from './composer';

/**
 * READ-ONLY. You paste the text and press Send yourself; the extension only notices your own
 * click or Enter (it listens, never clicks), so the contact moves to "Sent" without tracking it
 * by hand. A Send counts when the box holds the text written for this person, even after edits.
 */
const SEND_LABEL_PATTERN = /^(send|send now|send invitation)$/i;
const MATCHING_PREFIX_LENGTH = 24;
const ENTER_SEND_CHECK_MS = 700;

/** The versions written for one person, so a Send tells which one went out (note, chat or InMail). */
export type TextsByChannel = Partial<Record<OutreachChannel, string | string[]>>;

interface WatchedDraft {
  profileUrl: string;
  textsByChannel: TextsByChannel;
}

let watchedDraft: WatchedDraft | undefined;

export function watchDraft(profileUrl: string, textsByChannel: TextsByChannel): void {
  watchedDraft = { profileUrl, textsByChannel };
}

const normalize = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** Which of our versions the box holds, if any (the start of it is enough, after your edits). */
function findSentChannel(composer: LinkedInComposer, draft: WatchedDraft): OutreachChannel | undefined {
  const typedText = normalize(readComposerText(composer));
  const entries = Object.entries(draft.textsByChannel).flatMap(([channel, texts]) => [texts ?? []].flat().filter(Boolean).map((text) => [channel, text] as [OutreachChannel, string]));
  return entries.find(([, text]) => typedText.includes(normalize(text).slice(0, MATCHING_PREFIX_LENGTH)))?.[0];
}

export function watchSends(onSent: (profileUrl: string, sentText: string, channel: OutreachChannel) => void): () => void {
  const reportSent = (draft: WatchedDraft, sentText: string, channel: OutreachChannel) => {
    watchedDraft = undefined;
    onSent(draft.profileUrl, sentText, channel);
  };
  const handleClick = (event: MouseEvent) => {
    // composedPath reaches into LinkedIn's shadow roots, where event.target is only the host.
    const button = (event.composedPath()[0] as Element | undefined)?.closest?.('button');
    if (!button) return;
    const label = (button.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!SEND_LABEL_PATTERN.test(label) && !SEND_LABEL_PATTERN.test(button.getAttribute('aria-label') ?? '')) return;
    const draft = watchedDraft;
    const composer = findComposer();
    const channel = draft && composer && readComposerText(composer).trim() ? findSentChannel(composer, draft) : undefined;
    if (!draft || !composer || !channel) return;
    reportSent(draft, readComposerText(composer), channel);
  };
  // Enter may send or just add a line: it was sent only if the box then empties.
  const handleKey = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.shiftKey) return;
    if (!(event.composedPath()[0] as HTMLElement | undefined)?.isContentEditable) return;
    const draft = watchedDraft;
    const composer = findComposer();
    const channel = draft && composer ? findSentChannel(composer, draft) : undefined;
    if (!draft || !composer || !channel) return;
    const textBefore = readComposerText(composer);
    window.setTimeout(() => {
      if (readComposerText(composer).trim() || watchedDraft !== draft) return;
      reportSent(draft, textBefore, channel);
    }, ENTER_SEND_CHECK_MS);
  };
  document.addEventListener('click', handleClick, true);
  document.addEventListener('keydown', handleKey, true);
  return () => {
    document.removeEventListener('click', handleClick, true);
    document.removeEventListener('keydown', handleKey, true);
  };
}
