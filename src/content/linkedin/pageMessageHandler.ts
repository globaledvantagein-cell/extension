import type { ContentScriptContext } from 'wxt/client';
import { sendRuntimeMessage } from '../../messaging/messages';
import type { TabMessage, TabMessageMap, TabMessageType } from '../../messaging/tabMessages';
import { extractProfileId } from '../../shared/linkedinProfileId';
import { countUnloadedSections, hasRememberedPosts, readProfileSnapshot, rememberContactInfoIfOpen, rememberPostsIfActivityPage } from './readProfile';
import { watchDraft, watchSends } from './sendWatcher';
import { mountOutreachWidget } from './widget/outreachWidget';

const PAGE_CHECK_MS = 1500;

type PageHandlerMap = {
  [TType in TabMessageType]: (payload: TabMessageMap[TType]['request']) => Promise<TabMessageMap[TType]['response']>;
};

const PAGE_HANDLERS: PageHandlerMap = {
  READ_PROFILE: async () => {
    const profileId = extractProfileId(location.href);
    return {
      snapshot: readProfileSnapshot(),
      hasPosts: profileId ? hasRememberedPosts(profileId) : false,
      unloadedSections: countUnloadedSections(),
    };
  },
  WATCH_DRAFT: async ({ textsByChannel }) => {
    watchDraft(location.href, textsByChannel);
    return {};
  },
};

type PageWindow = Window & { __ejgOutreachAlive?: () => boolean };

/**
 * The LinkedIn side of the extension, READ-ONLY: the Write invite widget on profiles (like
 * Fillr's), reading the profile for the side panel, keeping posts and Contact info you opened,
 * and noticing when you press Send. It never clicks, scrolls, types or requests anything.
 */
export function startLinkedInPage(context: ContentScriptContext): void {
  // After an update Chrome may inject the script again: skip if a live copy is running.
  const pageWindow = window as PageWindow;
  if (pageWindow.__ejgOutreachAlive?.()) return;
  pageWindow.__ejgOutreachAlive = () => {
    try {
      return Boolean(chrome.runtime.id);
    } catch {
      return false;
    }
  };
  const handleMessage = (message: TabMessage, _sender: chrome.runtime.MessageSender, sendResponse: (reply: unknown) => void) => {
    const handler = PAGE_HANDLERS[message?.type] as ((payload: unknown) => Promise<unknown>) | undefined;
    if (!handler) return false;
    handler(message.payload)
      .then((data) => sendResponse({ isOk: true, data }))
      .catch((error: unknown) => sendResponse({ isOk: false, error: error instanceof Error ? error.message : 'Failed on the page.' }));
    return true;
  };
  chrome.runtime.onMessage.addListener(handleMessage);
  const onSentListeners = new Set<() => void>();
  const stopWatching = watchSends((profileUrl, text, channel) => {
    void sendRuntimeMessage('MARK_SENT', { profileUrl, text, channel })
      .then(() => onSentListeners.forEach((listener) => listener()))
      .catch(() => undefined);
  });
  mountOutreachWidget(context, (listener) => onSentListeners.add(listener));
  // LinkedIn changes pages without reloading: keep posts whenever an activity page is open.
  const rememberWhatYouOpened = () => {
    rememberPostsIfActivityPage();
    rememberContactInfoIfOpen();
  };
  rememberWhatYouOpened();
  const pageTimer = window.setInterval(rememberWhatYouOpened, PAGE_CHECK_MS);
  context.onInvalidated(() => {
    window.clearInterval(pageTimer);
    stopWatching();
    chrome.runtime.onMessage.removeListener(handleMessage);
  });
}
