import type { OutreachChannel } from '../../shared/outreach.types';

/**
 * READ-ONLY: finds which box you have open on LinkedIn (a chat, an email-style message with a
 * Subject line, or a connection request note) and reads what is in it, so the extension can
 * notice when you send its text. It never opens, types into or sends anything.
 * (Detection logic from Fillr's linkedin-composer.ts.)
 */
export interface LinkedInComposer {
  element: HTMLElement;
  channel: OutreachChannel;
  subjectInput?: HTMLInputElement;
}

const OUR_WIDGET_SELECTOR = '#ejg-outreach-host';
const INVITATION_PATTERN = /add a note|personali[sz]e your invitation|invitation|how do you know/i;

const isVisible = (element: Element) => element.getClientRects().length > 0;

/** Matches in the page and inside LinkedIn's shadow roots (its newer message boxes live in one). */
export function queryEverywhere<TFound extends Element>(selector: string, root: Document | ShadowRoot = document): TFound[] {
  const found = Array.from(root.querySelectorAll<TFound>(selector));
  for (const element of Array.from(root.querySelectorAll('*'))) {
    if (element.shadowRoot && !element.matches(OUR_WIDGET_SELECTOR))
      found.push(...queryEverywhere<TFound>(selector, element.shadowRoot));
  }
  return found;
}

function findMessageBody(container: ParentNode): HTMLElement | undefined {
  return Array.from(
    container.querySelectorAll<HTMLElement>('[contenteditable="true"][role="textbox"], div[contenteditable="true"], textarea'),
  ).find((box) => isVisible(box) && !box.closest(OUR_WIDGET_SELECTOR));
}

export function findComposer(): LinkedInComposer | undefined {
  const subjectInput = queryEverywhere<HTMLInputElement>('input[placeholder*="subject" i], input[name="subject"]').find(isVisible);
  const subjectContainer = subjectInput?.closest('[role="dialog"], form, section, .msg-overlay-conversation-bubble');
  const subjectBody = subjectContainer ? findMessageBody(subjectContainer) : undefined;
  if (subjectInput && subjectBody) return { element: subjectBody, channel: 'inmail', subjectInput };

  const invitationNote = queryEverywhere<HTMLTextAreaElement>('[role="dialog"] textarea, textarea[name="message"]')
    .filter(isVisible)
    .find((note) => note.name === 'message' || INVITATION_PATTERN.test(note.closest('[role="dialog"]')?.textContent ?? ''));
  if (invitationNote) return { element: invitationNote, channel: 'invitation' };

  // A chat message: the most recently opened window sits last in the page.
  const messageBoxes = queryEverywhere<HTMLElement>('[contenteditable="true"][role="textbox"], div[contenteditable="true"]').filter(
    (box) => isVisible(box) && !box.closest(OUR_WIDGET_SELECTOR),
  );
  const messageBox = messageBoxes[messageBoxes.length - 1];
  return messageBox ? { element: messageBox, channel: 'chat' } : undefined;
}

export function readComposerText(composer: LinkedInComposer): string {
  return composer.element instanceof HTMLTextAreaElement ? composer.element.value : composer.element.innerText;
}
