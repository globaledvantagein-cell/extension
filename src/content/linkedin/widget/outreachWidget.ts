import type { ContentScriptContext } from 'wxt/client';
import { sendRuntimeMessage } from '../../../messaging/messages';
import { extractProfileId, isActivityPage } from '../../../shared/linkedinProfileId';
import { CONTACT_STATUS_LABELS, type Contact, type OutreachGoal } from '../../../shared/outreach.types';
import { formatWhen } from '../../../shared/contactProgress';
import { deriveFirstName } from '../../../shared/personName';
import { readOpenConversation } from '../readConversation';
import { readProfileSnapshot } from '../readProfile';
import { createDraftsCard, deriveDefaultTab } from './draftsCard';
import { createWidgetElements } from './widgetMarkup';
import { keepWidgetClear } from './widgetPosition';
import { runWriteFlow, type Step, type WriteRequest } from './writeFlow';

const PAGE_CHECK_MS = 1500;
const QUICK_LABEL_RESET_MS = 6000;
const DAY_MS = 86_400_000;

/**
 * Like Fillr's LinkedIn widget, READ-ONLY on LinkedIn. "Write invite" opens the card and writes
 * at once: a first message, or a follow-up/reply when your chat with them is open. ▴ only opens
 * the card. You copy, paste and press Send yourself.
 */
export function mountOutreachWidget(context: ContentScriptContext, onSent: (listener: () => void) => void): void {
  const elements = createWidgetElements();
  document.documentElement.append(elements.host);
  // Several extensions use this corner: step aside from theirs, and let you drag it.
  const stopKeepingClear = keepWidgetClear(elements.host, elements.wrap, elements.launcher);
  let goal: OutreachGoal = 'first';
  let hasChosenGoal = false;
  let contact: Contact | undefined;
  let shownProfileId: string | undefined;
  let quickLabelTimer: number | undefined;
  let isWriting = false;
  /** The card shows the message saved for this person (before any new write). */
  let isShowingSavedDraft = false;

  const personName = () => readProfileSnapshot()?.personName || contact?.personName || '';
  const readChat = () => readOpenConversation(personName());
  const showState = (text: string, isError = false) => {
    elements.state.textContent = text;
    elements.state.classList.toggle('err', isError);
  };
  const card = createDraftsCard(elements, showState, (instruction, previousMessage) => void write({ goal, instruction, previousMessage }));
  const setOpen = (isOpen: boolean) => {
    elements.card.hidden = !isOpen;
    elements.openButton.setAttribute('aria-expanded', String(isOpen));
    if (isOpen) refreshHint();
  };
  const setQuickLabel = (text: string, isDone = false) => {
    window.clearTimeout(quickLabelTimer);
    elements.quickLabel.textContent = text;
    elements.launcher.classList.toggle('done', isDone);
    if (isDone) quickLabelTimer = window.setTimeout(() => setQuickLabel('Write invite'), QUICK_LABEL_RESET_MS);
  };
  const setGoal = (nextGoal: OutreachGoal) => {
    goal = nextGoal;
    elements.goalButtons.forEach((button) => button.classList.toggle('on', button.dataset.goal === nextGoal));
    elements.optionsSummary.textContent = `Message: ${nextGoal === 'followUp' ? 'follow-up or reply' : 'first message'}`;
    refreshHint();
  };
  /** Read-only: you invited them, and LinkedIn now shows them as 1st: they accepted. */
  function noticeAcceptance(connectionDegree: string | undefined) {
    if (contact?.status !== 'invited' || contact.acceptedAt || connectionDegree !== '1st') return;
    contact = { ...contact, acceptedAt: Date.now() };
    void sendRuntimeMessage('UPDATE_CONTACT', { contactId: contact.id, acceptedAt: contact.acceptedAt }).catch(() => undefined);
  }
  /** Says exactly what Write will do, from what is on the screen right now (never stale). */
  function refreshHint() {
    const firstName = deriveFirstName(personName()) || 'them';
    elements.title.textContent = firstName === 'them' ? 'Invite' : `Invite ${firstName}`;
    const chat = readChat();
    const connectionDegree = readProfileSnapshot()?.connectionDegree;
    noticeAcceptance(connectionDegree);
    // Your open chat with them decides it, unless you chose yourself.
    if (!hasChosenGoal && goal !== 'followUp' && (chat || (contact?.sentAt && contact.status === 'sent'))) return setGoal('followUp');
    const daysAgo = (timestamp: number) => Math.floor((Date.now() - timestamp) / DAY_MS);
    const status = contact ? `${CONTACT_STATUS_LABELS[contact.status]}${contact.sentAt ? `, sent ${daysAgo(contact.sentAt)} day(s) ago` : ''}. ` : '';
    const needsPaste = goal === 'followUp' && !chat && !contact?.firstMessage;
    elements.earlierInput.hidden = !needsPaste;
    if (needsPaste) elements.options.open = true;
    const isInvited = contact?.status === 'invited';
    elements.hint.textContent =
      goal === 'first'
        ? isInvited && contact?.acceptedAt
          ? `${firstName} accepted your invite. Writes your first chat message: a short thanks for connecting, then the meeting ask (your note is not repeated).`
          : isInvited
            ? `Invite sent ${daysAgo(contact!.invitedAt ?? contact!.sentAt ?? Date.now())} day(s) ago, waiting for ${firstName} to accept. Once they accept, Write gives you the first chat message.`
            : connectionDegree && connectionDegree !== '1st'
              ? `${firstName} is not a connection yet: you get a connection note (no meeting ask). After they accept, Write gives you the first chat message.`
              : `${status}Reads ${firstName}'s profile and the web, writes a first message for you to paste.`
        : chat
          ? `${status}Your chat with ${firstName} is open (${chat.messageCount} messages; ${chat.lastFrom === 'them' ? `${firstName} wrote last, so you get a reply` : 'you wrote last, so you get a follow-up'}).`
          : contact?.firstMessage
            ? `${status}Writes a follow-up to your earlier message.`
            : `To follow up, open your chat with ${firstName} (click Message), or paste what you sent below.`;
  }
  /** One status line and a bar: which step out of how many. */
  const showProgress = (steps: Step[]) => {
    const runningIndex = steps.findIndex((step) => step.status === 'running');
    const doneCount = steps.filter((step) => step.status !== 'waiting' && step.status !== 'running').length;
    elements.bar.hidden = runningIndex < 0;
    elements.barFill.style.width = `${Math.round(((doneCount + 0.4) / steps.length) * 100)}%`;
    if (runningIndex < 0) return;
    elements.state.classList.remove('err');
    elements.state.replaceChildren(
      Object.assign(document.createElement('span'), { className: 'spin' }),
      `${steps[runningIndex].label}… (${runningIndex + 1}/${steps.length})`,
    );
  };
  const showNotices = (notices: string[]) =>
    elements.notices.replaceChildren(...notices.map((notice) => Object.assign(document.createElement('p'), { className: 'notice r2', textContent: notice })));

  async function write(request: WriteRequest) {
    if (isWriting) return undefined;
    isWriting = true;
    elements.writeButton.disabled = true;
    card.setBusy(true);
    showNotices([]);
    try {
      const instruction = [elements.instructionInput.value.trim(), request.instruction].filter(Boolean).join('. ') || undefined;
      // An open chat with them is always read: once you have talked, a cold first message is never right.
      const chat = readChat();
      if (chat && request.goal === 'first') {
        request = { ...request, goal: 'followUp' };
        setGoal('followUp');
      }
      const earlierConversation = chat
        ? `${chat.transcript}\n(${chat.lastFrom === 'them' ? 'They wrote last: write a reply to their last message.' : 'The sender wrote last and got no answer: write a follow-up.'})`
        : elements.earlierInput.value.trim() || undefined;
      const { reply, connectionDegree } = await runWriteFlow({ ...request, instruction, earlierConversation }, showProgress);
      elements.bar.hidden = true;
      // A follow-up or reply goes where you already talk; a first message to a non-connection is a note.
      const defaultTab = request.goal === 'followUp' && (chat || connectionDegree === '1st') ? 'chat' : deriveDefaultTab(connectionDegree);
      card.show(reply.drafts, request.previousMessage ? card.activeTab() : defaultTab);
      isShowingSavedDraft = false;
      showNotices(reply.notices);
      contact = reply.contact;
      elements.writeButton.textContent = 'Write again';
      showState('');
      return reply;
    } catch (error) {
      elements.bar.hidden = true;
      showState(error instanceof Error ? error.message : 'Could not write the message.', true);
      return undefined;
    } finally {
      isWriting = false;
      elements.writeButton.disabled = false;
      card.setBusy(false);
    }
  }

  elements.writeButton.addEventListener('click', () => void write({ goal }));
  // One click: open the card and write; then copy. You paste and send.
  elements.quickButton.addEventListener('click', async () => {
    setOpen(true);
    if (isWriting) return;
    // A saved message is already on the card: copy it instead of spending a new AI call.
    if (isShowingSavedDraft) {
      const isCopied = await card.copyActive();
      setQuickLabel(isCopied ? 'Copied ✓ paste it' : 'Write invite', isCopied);
      return;
    }
    elements.quickButton.disabled = true;
    setQuickLabel('Writing…');
    const reply = await write({ goal });
    elements.quickButton.disabled = false;
    if (!reply) return setQuickLabel('Write invite');
    const isCopied = reply.drafts.isGoodFit && (await card.copyActive());
    setQuickLabel(isCopied ? 'Copied ✓ paste it' : 'Written ✓', isCopied);
  });
  elements.goalButtons.forEach((button) =>
    button.addEventListener('click', () => {
      hasChosenGoal = true;
      setGoal(button.dataset.goal as OutreachGoal);
    }),
  );
  elements.sentButton.addEventListener('click', async () => {
    // The tab on screen says what you sent: a connection note makes them "Invite sent".
    const reply = await sendRuntimeMessage('MARK_SENT', { profileUrl: location.href, text: card.currentText(), channel: card.activeTab() }).catch(() => undefined);
    contact = reply?.contact ?? contact;
    refreshHint();
    showState('Saved as sent ✓ (side panel → People)');
  });
  onSent(() => {
    setQuickLabel('Sent ✓ saved', true);
    showState('Sent ✓ saved in People (side panel).');
  });

  elements.openButton.addEventListener('click', () => setOpen(elements.card.hidden));
  elements.closeButton.addEventListener('click', () => setOpen(false));
  const handleOutsidePointer = (event: PointerEvent) => {
    if (!elements.card.hidden && !isWriting && !event.composedPath().includes(elements.host)) setOpen(false);
  };
  const handleEscape = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !elements.card.hidden) setOpen(false);
  };
  document.addEventListener('pointerdown', handleOutsidePointer, true);
  document.addEventListener('keydown', handleEscape, true);

  // LinkedIn changes pages without reloading: follow the address; keep the hint true to the screen.
  const followPage = () => {
    const profileId = extractProfileId(location.href);
    const shouldShow = Boolean(profileId) && !isActivityPage(location.href);
    if (elements.host.hidden === shouldShow) elements.host.hidden = !shouldShow;
    if (!elements.host.isConnected) document.documentElement.append(elements.host);
    if (!profileId) return;
    if (profileId !== shownProfileId) {
      shownProfileId = profileId;
      isShowingSavedDraft = false;
      contact = undefined;
      hasChosenGoal = false;
      card.reset();
      showNotices([]);
      showState('');
      elements.instructionInput.value = '';
      elements.earlierInput.value = '';
      elements.writeButton.textContent = 'Write message';
      setGoal('first');
      setQuickLabel('Write invite');
      void sendRuntimeMessage('GET_CONTACT', { profileUrl: location.href })
        .then((reply) => {
          contact = reply.contact;
          // The last message written for them, kept across refreshes: no need to write it again.
          const saved = reply.savedDraft;
          const connectionDegree = readProfileSnapshot()?.connectionDegree;
          // After they accept your invite, the saved draft is the old note: the first chat is next.
          const isAcceptedSinceSaved = contact?.status === 'invited' && (connectionDegree === '1st' || Boolean(contact.acceptedAt));
          if (saved && profileId === shownProfileId && !isWriting && !isAcceptedSinceSaved) {
            card.show(saved.drafts, saved.goal === 'followUp' ? 'chat' : deriveDefaultTab(connectionDegree));
            showNotices(saved.notices);
            showState(`Written ${formatWhen(saved.savedAt)}. Press Write again for a new one.`);
            elements.writeButton.textContent = 'Write again';
            setQuickLabel('Copy message');
            isShowingSavedDraft = true;
          }
          refreshHint();
        })
        .catch(() => undefined);
    } else if (!elements.card.hidden && !isWriting) refreshHint();
  };
  followPage();
  const pageTimer = window.setInterval(followPage, PAGE_CHECK_MS);
  context.onInvalidated(() => {
    window.clearInterval(pageTimer);
    stopKeepingClear();
    document.removeEventListener('pointerdown', handleOutsidePointer, true);
    document.removeEventListener('keydown', handleEscape, true);
    elements.host.remove();
  });
}
