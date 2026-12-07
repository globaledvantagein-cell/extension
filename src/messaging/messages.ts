import type { Contact, ContactChanges, ContactStatus, OutreachDrafts, OutreachChannel, OutreachGoal, ProfileDigest, ProfileSnapshot } from '../shared/outreach.types';
import type { SavedDraft } from '../storage/savedDrafts.repository';

/** Every message between the LinkedIn page, the settings page and the background, with its reply. */
export interface MessageMap {
  DIGEST_PROFILE: { request: { snapshot: ProfileSnapshot }; response: { digest: ProfileDigest } };
  RESEARCH_BUSINESS: { request: { snapshot: ProfileSnapshot; digest?: ProfileDigest }; response: { research?: string; failure?: string } };
  DRAFT_OUTREACH: {
    request: {
      snapshot: ProfileSnapshot;
      goal: OutreachGoal;
      instruction?: string;
      previousMessage?: string;
      /** For a follow-up to someone you wrote to before the extension: the open chat, or what you pasted. */
      earlierConversation?: string;
      research?: { text?: string };
      digest?: ProfileDigest;
    };
    response: { drafts: OutreachDrafts; contact: Contact; notices: string[] };
  };
  GET_CONTACT: { request: { profileUrl: string }; response: { contact?: Contact; savedDraft?: SavedDraft } };
  MARK_SENT: { request: { profileUrl: string; text: string; channel?: OutreachChannel }; response: { contact?: Contact } };
  UPDATE_CONTACT: {
    request: { contactId: string } & ContactChanges;
    response: { contact?: Contact };
  };
  TEST_KEYS: {
    request: Record<string, never>;
    response: { results: { keyEnding: string; checks: { status: 'ok' | 'error' | 'info'; label: string; detail?: string }[] }[] };
  };
  GET_AI_STATUS: {
    request: Record<string, never>;
    response: {
      usage: { model: string; used: number; limit: number; isExhausted: boolean }[];
      attempts: { at: number; purpose: string; keyEnding: string; model: string; outcome: string; detail: string }[];
    };
  };
  GET_SITE_FACTS: {
    request: { shouldRefresh?: boolean };
    response: { aboutUs: string; categoryCount: number; fetchedAt: number; isFromSite: boolean };
  };
}

export type MessageType = keyof MessageMap;

export type MessageResult<TData> = { isOk: true; data: TData } | { isOk: false; error: string };

export interface RuntimeMessage<TType extends MessageType = MessageType> {
  type: TType;
  payload: MessageMap[TType]['request'];
}

/** Sends to the background and unwraps the reply; throws with a readable error. */
export async function sendRuntimeMessage<TType extends MessageType>(
  type: TType,
  payload: MessageMap[TType]['request'],
): Promise<MessageMap[TType]['response']> {
  let result: MessageResult<MessageMap[TType]['response']> | undefined;
  try {
    result = await chrome.runtime.sendMessage({ type, payload });
  } catch {
    throw new Error('The extension was updated. Reload this LinkedIn page and try again.');
  }
  if (!result) throw new Error('No answer from the extension. Reload the page and try again.');
  if (!result.isOk) throw new Error(result.error);
  return result.data;
}
