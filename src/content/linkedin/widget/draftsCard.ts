import type { OutreachChannel, OutreachDrafts, ProfileSnapshot } from '../../../shared/outreach.types';
import { watchDraft } from '../sendWatcher';
import { QUICK_REWRITES, type WidgetElements } from './widgetMarkup';

const INVITATION_NOTE_LIMIT = 200;
type DraftTab = OutreachChannel;
const PASTE_HINTS: Record<DraftTab, string> = {
  chat: 'Paste it into your chat with them (Message) and press Send.',
  invitation: 'Click Connect, then "Add a note", paste and press Send. If LinkedIn allows no note (free accounts get a few a month), connect without one and send the Chat version once they accept.',
  inmail: 'Click Message, paste the subject and the text, and press Send.',
};

/** 1st connections can be messaged; everyone else gets a connection note first. */
export const deriveDefaultTab = (degree?: ProfileSnapshot['connectionDegree']): DraftTab => (degree === '1st' ? 'chat' : 'invitation');

/**
 * The result part of the card (like Fillr's): a short "why" line you can open, the three
 * versions in tabs, Copy, ↻ another version, and small rewrite links. You paste and send.
 */
export function createDraftsCard(
  elements: WidgetElements,
  showState: (text: string, isError?: boolean) => void,
  onRewrite: (instruction: string, previousMessage: string) => void,
) {
  let drafts: OutreachDrafts | undefined;
  const texts: Record<DraftTab, string> = { chat: '', inmail: '', invitation: '' };
  let activeTab: DraftTab = 'chat';
  let isShowingAlternative = false;
  let nextAngleIndex = 0;

  const updateCount = () => {
    const value = elements.draftBox.value;
    const isNote = activeTab === 'invitation';
    elements.count.textContent = isNote ? `${value.length}/${INVITATION_NOTE_LIMIT} characters` : `${value.split(/\s+/).filter(Boolean).length} words`;
    elements.count.classList.toggle('over', isNote && value.length > INVITATION_NOTE_LIMIT);
  };
  const showTab = (tab: DraftTab) => {
    activeTab = tab;
    elements.tabButtons.forEach((button) => button.classList.toggle('on', button.dataset.tab === tab));
    elements.draftBox.value = texts[tab];
    elements.draftBox.classList.toggle('short', tab === 'invitation');
    elements.subjectRow.hidden = tab !== 'inmail';
    elements.pasteHint.textContent = PASTE_HINTS[tab];
    updateCount();
  };

  /** Two lines (fit and what it reacts to); a click opens what it understood and found. */
  const showWhy = (written: OutreachDrafts) => {
    const { services, clients, distinct, ourUsersWhoNeedThem } = written.understanding;
    elements.insight.replaceChildren();
    const fit = Object.assign(document.createElement('b'), {
      textContent: written.isGoodFit ? `${written.category}.` : `Probably not a fit: ${written.fitReason || written.category}.`,
    });
    elements.insight.append(fit, written.hook ? ` Reacts to: ${written.hook}` : '');
    const details = [
      services ? `They offer: ${services}` : '',
      clients ? `Their clients: ${clients}` : '',
      distinct ? `What sets them apart: ${distinct}` : '',
      ourUsersWhoNeedThem ? `Who on our site needs them: ${ourUsersWhoNeedThem}` : '',
      written.research ? `\nFound on the web:\n${written.research}` : '\nNo web results: written from their profile.',
    ].filter(Boolean);
    elements.insight.append(Object.assign(document.createElement('span'), { className: 'found', textContent: details.join('\n') }));
    elements.insight.classList.remove('expanded');
  };

  const copyText = (text: string, doneText: string): Promise<boolean> =>
    navigator.clipboard
      .writeText(text)
      .then(() => {
        showState(doneText);
        return true;
      })
      .catch(() => {
        showState('Could not copy by itself: press Copy.', true);
        return false;
      });

  elements.insight.addEventListener('click', () => elements.insight.classList.toggle('expanded'));
  elements.tabButtons.forEach((button) => button.addEventListener('click', () => showTab(button.dataset.tab as DraftTab)));
  elements.draftBox.addEventListener('input', () => {
    texts[activeTab] = elements.draftBox.value;
    watchDraft(location.href, Object.values(texts));
    updateCount();
  });
  elements.rewriteButtons.forEach((button) =>
    button.addEventListener('click', () => onRewrite(QUICK_REWRITES[Number(button.dataset.rewrite)][1], texts.chat)),
  );
  elements.copyButton.addEventListener('click', () => void copyText(elements.draftBox.value, 'Copied ✓'));
  elements.copySubjectButton.addEventListener('click', () => void copyText(elements.subjectInput.value, 'Subject copied ✓'));
  // ↻: first the second version already written (instant), then new ones from other details.
  elements.anotherButton.addEventListener('click', () => {
    if (!drafts) return;
    if (activeTab === 'chat' && drafts.chatAlternative && !isShowingAlternative) {
      isShowingAlternative = true;
      texts.chat = drafts.chatAlternative;
      showTab('chat');
      return showState('Second version.');
    }
    const angle = drafts.angles[nextAngleIndex % Math.max(1, drafts.angles.length)];
    nextAngleIndex += 1;
    onRewrite(angle ? `React to this detail instead: ${angle}` : 'Write a clearly different version with a different opening.', texts.chat);
  });

  return {
    copyActive: () => copyText(texts[activeTab], 'Copied ✓ paste it on LinkedIn'),
    activeTab: () => activeTab,
    currentText: () => elements.draftBox.value,
    setBusy(isBusy: boolean) {
      [elements.anotherButton, ...elements.rewriteButtons].forEach((button) => (button.disabled = isBusy));
    },
    show(written: OutreachDrafts, tab: DraftTab) {
      drafts = written;
      isShowingAlternative = false;
      texts.chat = written.chatMessage;
      texts.inmail = written.inmailBody;
      texts.invitation = written.invitationNote;
      elements.subjectInput.value = written.subject;
      // So a Send you make yourself, after pasting, is noticed and saved.
      watchDraft(location.href, [...Object.values(texts), written.chatAlternative]);
      elements.result.hidden = false;
      showWhy(written);
      showTab(tab);
    },
    reset() {
      drafts = undefined;
      nextAngleIndex = 0;
      elements.result.hidden = true;
    },
  };
}
