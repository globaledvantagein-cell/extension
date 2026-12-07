import type { OutreachChannel, ProfileSnapshot } from '../shared/outreach.types';
import type { MessageResult } from './messages';

/** Messages from the side panel to the LinkedIn page (the content script). Read-only: none of them changes the page. */
export interface TabMessageMap {
  READ_PROFILE: {
    request: Record<string, never>;
    /** unloadedSections: LinkedIn sections still empty because you have not scrolled to them. */
    response: { snapshot?: ProfileSnapshot; hasPosts: boolean; unloadedSections: number };
  };
  WATCH_DRAFT: { request: { textsByChannel: Partial<Record<OutreachChannel, string | string[]>> }; response: Record<string, never> };
}

export type TabMessageType = keyof TabMessageMap;

export interface TabMessage<TType extends TabMessageType = TabMessageType> {
  type: TType;
  payload: TabMessageMap[TType]['request'];
}

const CONTENT_SCRIPT_FILE = 'content-scripts/linkedin.js';

async function trySend<TType extends TabMessageType>(tabId: number, message: TabMessage<TType>) {
  return (await chrome.tabs.sendMessage(tabId, message)) as MessageResult<TabMessageMap[TType]['response']> | undefined;
}

/**
 * Sends to the LinkedIn tab. A tab opened before the extension was installed or updated has no
 * script yet: it is injected once and the message sent again.
 */
export async function sendTabMessage<TType extends TabMessageType>(
  tabId: number,
  type: TType,
  payload: TabMessageMap[TType]['request'],
): Promise<TabMessageMap[TType]['response']> {
  const message = { type, payload } as TabMessage<TType>;
  let result: MessageResult<TabMessageMap[TType]['response']> | undefined;
  try {
    result = await trySend(tabId, message);
  } catch {
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: [CONTENT_SCRIPT_FILE] });
      result = await trySend(tabId, message);
    } catch {
      throw new Error('Could not reach the LinkedIn page. Reload it and try again.');
    }
  }
  if (!result) throw new Error('The LinkedIn page did not answer. Reload it and try again.');
  if (!result.isOk) throw new Error(result.error);
  return result.data;
}
