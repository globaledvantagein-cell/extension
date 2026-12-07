import type { MessageMap, MessageResult, MessageType, RuntimeMessage } from '../messaging/messages';
import { extractProfileId } from '../shared/linkedinProfileId';
import { findContact, markContactSent, updateContact } from '../storage/contacts.repository';
import { loadSavedDraft } from '../storage/savedDrafts.repository';
import { loadAttempts } from './ai/attemptLog';
import { testKeys } from './ai/keyTest';
import { usageToday } from './ai/usageTracker';
import { digestForProfile, draftOutreach, researchForProfile } from './outreach/draftOutreach';
import { deriveAboutUs, loadSiteFacts } from './site/siteFacts';

type HandlerMap = {
  [TType in MessageType]: (payload: MessageMap[TType]['request']) => Promise<MessageMap[TType]['response']>;
};

const requireProfileId = (profileUrl: string) => {
  const profileId = extractProfileId(profileUrl);
  if (!profileId) throw new Error('This is not a LinkedIn profile page.');
  return profileId;
};

const HANDLERS: HandlerMap = {
  DIGEST_PROFILE: async ({ snapshot }) => ({ digest: await digestForProfile(snapshot) }),
  RESEARCH_BUSINESS: ({ snapshot, digest }) => researchForProfile(snapshot, digest),
  DRAFT_OUTREACH: (payload) => draftOutreach(payload),
  GET_CONTACT: async ({ profileUrl }) => {
    const profileId = extractProfileId(profileUrl);
    if (!profileId) return {};
    const [contact, savedDraft] = await Promise.all([findContact(profileId), loadSavedDraft(profileId)]);
    return { contact, savedDraft };
  },
  MARK_SENT: async ({ profileUrl, text, channel }) => ({ contact: await markContactSent(requireProfileId(profileUrl), text, channel) }),
  UPDATE_CONTACT: async ({ contactId, ...changes }) => ({ contact: await updateContact(contactId, changes) }),
  TEST_KEYS: async () => ({ results: await testKeys() }),
  GET_AI_STATUS: async () => ({ usage: await usageToday(), attempts: await loadAttempts() }),
  GET_SITE_FACTS: async ({ shouldRefresh }) => {
    const facts = await loadSiteFacts(shouldRefresh);
    return {
      aboutUs: deriveAboutUs(facts),
      categoryCount: facts.categories.length,
      fetchedAt: facts.fetchedAt,
      isFromSite: facts.isFromSite,
    };
  },
};

/** The one place messages from the LinkedIn page and the settings page are answered. */
export function registerMessageHandler(): void {
  chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
    const handler = HANDLERS[message?.type] as ((payload: unknown) => Promise<unknown>) | undefined;
    if (!handler) return false;
    handler(message.payload)
      .then((data) => sendResponse({ isOk: true, data } satisfies MessageResult<unknown>))
      .catch((error: unknown) =>
        sendResponse({ isOk: false, error: error instanceof Error ? error.message : 'Something went wrong.' }),
      );
    return true;
  });
}
