import { WIDGET_STYLES } from './widgetStyles';

export const WIDGET_HOST_ID = 'ejg-outreach-host';

/** One click, one change, the rest of the message kept. */
export const QUICK_REWRITES: [string, string][] = [
  ['Shorter', 'Make every version noticeably shorter: the chat under 40 words.'],
  ['More casual', 'Make it more casual, like a quick DM between two founders.'],
  ['More formal', 'Make it more formal, as to a senior partner at a law or tax firm.'],
  ['More direct', 'Make it more direct: get to the reason and the ask faster.'],
];

const CHEVRON = '<svg class="chev" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 6.5c1.6-1.4 3.3-3 5-4.8 1.6 1.9 3.3 3.4 5 4.9"/></svg>';
const AGAIN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/></svg>';

export type WidgetElements = ReturnType<typeof createWidgetElements>;

/**
 * The Write invite button and its card, laid out like Fillr's LinkedIn widget: one hint line,
 * the options folded into one line, one Write button, one status line, then the message with
 * Copy. Everything sits in a shadow root so LinkedIn's CSS never touches it.
 */
export function createWidgetElements() {
  const host = document.createElement('div');
  host.id = WIDGET_HOST_ID;
  host.hidden = true;
  const shadow = host.attachShadow({ mode: 'open' });
  const logoUrl = chrome.runtime.getURL('/icon/48.png');
  const rewriteLinks = QUICK_REWRITES.map(([label], index) => `<button class="mini-link" type="button" data-rewrite="${index}">${label}</button>`).join('');
  shadow.innerHTML = `<style>${WIDGET_STYLES}</style>
    <div class="wrap">
      <div class="card r2" id="card" role="dialog" aria-label="Invite to a meeting" hidden>
        <div class="head"><img class="logo" src="${logoUrl}" alt=""><b id="title">Invite</b><button class="x" id="close" type="button" aria-label="Close">×</button></div>
        <p class="hint" id="hint"></p>
        <details class="options" id="options">
          <summary id="options-summary">Message: first message</summary>
          <div class="chips" role="radiogroup" aria-label="Message">
            <button class="chip r1 on" type="button" data-goal="first">First message</button>
            <button class="chip r1" type="button" data-goal="followUp">Follow-up or reply</button>
          </div>
          <textarea class="field area" id="earlier" placeholder="No chat open? Paste what you sent them before" hidden></textarea>
          <input class="field" id="instruction" placeholder="Anything to mention? (optional)">
        </details>
        <button class="btn primary r1" id="write" type="button">Write message</button>
        <p class="state" id="state" role="status" aria-live="polite"></p>
        <div class="bar r1" id="bar" hidden><span id="bar-fill"></span></div>
        <div id="notices"></div>
        <div id="result" hidden>
          <p class="insight" id="insight" title="Click to read why"></p>
          <div class="tabs" role="tablist">
            <button class="tab on" type="button" role="tab" data-tab="chat">Chat</button>
            <button class="tab" type="button" role="tab" data-tab="invitation">Connect note</button>
            <button class="tab" type="button" role="tab" data-tab="inmail">InMail</button>
          </div>
          <p class="subject" id="subject-row" hidden><b>Subject</b><input id="subject" aria-label="Subject"><button class="mini" id="copy-subject" type="button">Copy</button></p>
          <textarea class="draft" id="draft" aria-label="Message"></textarea>
          <p class="count" id="count"></p>
          <div class="actions">
            <button class="btn primary r1" id="copy" type="button">Copy</button>
            <button class="icon-btn r2" id="another" type="button" aria-label="Another version" title="Another version">${AGAIN_ICON}</button>
          </div>
          <p class="paste-hint" id="paste-hint"></p>
          <div class="rewrites" id="rewrites">${rewriteLinks}</div>
          <div id="angles"></div>
          <button class="link" id="sent" type="button">I sent it myself, save it</button>
        </div>
      </div>
      <div class="fab r1" id="launcher" title="Drag up or down to move it">
        <button class="quick" id="quick" type="button" title="Write a personal message for this person"><img class="logo" src="${logoUrl}" alt=""><span id="quick-label">Write invite</span></button>
        <button class="more" id="open" type="button" aria-label="Show the card" aria-haspopup="dialog" aria-expanded="false">${CHEVRON}</button>
      </div>
    </div>`;
  const find = <TElement extends HTMLElement>(elementId: string) => shadow.getElementById(elementId) as TElement;
  return {
    host,
    wrap: shadow.querySelector('.wrap') as HTMLElement,
    launcher: find('launcher'),
    quickButton: find<HTMLButtonElement>('quick'),
    quickLabel: find('quick-label'),
    openButton: find<HTMLButtonElement>('open'),
    card: find('card'),
    title: find('title'),
    closeButton: find<HTMLButtonElement>('close'),
    hint: find('hint'),
    options: find<HTMLDetailsElement>('options'),
    optionsSummary: find('options-summary'),
    goalButtons: Array.from(shadow.querySelectorAll<HTMLButtonElement>('[data-goal]')),
    earlierInput: find<HTMLTextAreaElement>('earlier'),
    instructionInput: find<HTMLInputElement>('instruction'),
    writeButton: find<HTMLButtonElement>('write'),
    state: find('state'),
    bar: find('bar'),
    barFill: find('bar-fill'),
    notices: find('notices'),
    result: find('result'),
    insight: find('insight'),
    tabButtons: Array.from(shadow.querySelectorAll<HTMLButtonElement>('[data-tab]')),
    subjectRow: find('subject-row'),
    subjectInput: find<HTMLInputElement>('subject'),
    copySubjectButton: find<HTMLButtonElement>('copy-subject'),
    draftBox: find<HTMLTextAreaElement>('draft'),
    count: find('count'),
    copyButton: find<HTMLButtonElement>('copy'),
    anotherButton: find<HTMLButtonElement>('another'),
    pasteHint: find('paste-hint'),
    rewriteButtons: Array.from(shadow.querySelectorAll<HTMLButtonElement>('[data-rewrite]')),
    angles: find('angles'),
    sentButton: find<HTMLButtonElement>('sent'),
  };
}
