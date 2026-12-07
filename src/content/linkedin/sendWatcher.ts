import { findComposer, readComposerText, type LinkedInComposer } from './composer';

/**
 * READ-ONLY. You paste the text and press Send yourself; the extension only notices your own
 * click or Enter (it listens, never clicks), so the contact moves to "Sent" without tracking it
 * by hand. A Send counts when the box holds the text written for this person, even after edits.
 */
const SEND_LABEL_PATTERN = /^(send|send now|send invitation)$/i;
const MATCHING_PREFIX_LENGTH = 24;
const ENTER_SEND_CHECK_MS = 700;

interface WatchedDraft {
  profileUrl: string;
  texts: string[];
}

let watchedDraft: WatchedDraft | undefined;

export function watchDraft(profileUrl: string, texts: string[]): void {
  watchedDraft = { profileUrl, texts: texts.filter(Boolean) };
}

const normalize = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

function holdsOurDraft(composer: LinkedInComposer, draft: WatchedDraft): boolean {
  const typedText = normalize(readComposerText(composer));
  return draft.texts.some((text) => typedText.includes(normalize(text).slice(0, MATCHING_PREFIX_LENGTH)));
}

export function watchSends(onSent: (profileUrl: string, sentText: string) => void): () => void {
  const reportSent = (draft: WatchedDraft, sentText: string) => {
    watchedDraft = undefined;
    onSent(draft.profileUrl, sentText);
  };
  const handleClick = (event: MouseEvent) => {
    // composedPath reaches into LinkedIn's shadow roots, where event.target is only the host.
    const button = (event.composedPath()[0] as Element | undefined)?.closest?.('button');
    if (!button) return;
    const label = (button.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!SEND_LABEL_PATTERN.test(label) && !SEND_LABEL_PATTERN.test(button.getAttribute('aria-label') ?? '')) return;
    const draft = watchedDraft;
    const composer = findComposer();
    if (!draft || !composer || !readComposerText(composer).trim() || !holdsOurDraft(composer, draft)) return;
    reportSent(draft, readComposerText(composer));
  };
  // Enter may send or just add a line: it was sent only if the box then empties.
  const handleKey = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.shiftKey) return;
    if (!(event.composedPath()[0] as HTMLElement | undefined)?.isContentEditable) return;
    const draft = watchedDraft;
    const composer = findComposer();
    if (!draft || !composer || !holdsOurDraft(composer, draft)) return;
    const textBefore = readComposerText(composer);
    window.setTimeout(() => {
      if (readComposerText(composer).trim() || watchedDraft !== draft) return;
      reportSent(draft, textBefore);
    }, ENTER_SEND_CHECK_MS);
  };
  document.addEventListener('click', handleClick, true);
  document.addEventListener('keydown', handleKey, true);
  return () => {
    document.removeEventListener('click', handleClick, true);
    document.removeEventListener('keydown', handleKey, true);
  };
}
