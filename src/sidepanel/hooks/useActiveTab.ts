import { useCallback, useEffect, useState } from 'react';
import { extractProfileId } from '../../shared/linkedinProfileId';

export interface ActiveTab {
  tabId?: number;
  url?: string;
  /** linkedin.com/in/<slug> when the tab shows a person's profile. */
  profileId?: string;
}

async function readActiveTab(): Promise<ActiveTab> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  // The URL is only visible for LinkedIn tabs (the extension's host permission), which is all we need.
  return { tabId: tab?.id, url: tab?.url, profileId: tab?.url ? extractProfileId(tab.url) : undefined };
}

/** The tab you are looking at, kept current as you switch tabs or LinkedIn changes page. */
export function useActiveTab(): ActiveTab {
  const [activeTab, setActiveTab] = useState<ActiveTab>({});
  const refreshTab = useCallback(() => {
    void readActiveTab().then((nextTab) =>
      setActiveTab((previous) =>
        previous.tabId === nextTab.tabId && previous.url === nextTab.url ? previous : nextTab,
      ),
    );
  }, []);
  useEffect(() => {
    refreshTab();
    const handleUpdated = (_tabId: number, changeInfo: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) => {
      // LinkedIn changes the address without a full page load.
      if (tab.active && (changeInfo.url || changeInfo.status === 'complete')) refreshTab();
    };
    chrome.tabs.onActivated.addListener(refreshTab);
    chrome.tabs.onUpdated.addListener(handleUpdated);
    chrome.windows.onFocusChanged.addListener(refreshTab);
    return () => {
      chrome.tabs.onActivated.removeListener(refreshTab);
      chrome.tabs.onUpdated.removeListener(handleUpdated);
      chrome.windows.onFocusChanged.removeListener(refreshTab);
    };
  }, [refreshTab]);
  return activeTab;
}

/** Opens a page in the tab you are on, so LinkedIn stays where the side panel is. */
export async function openInCurrentTab(url: string): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id == null) await chrome.tabs.create({ url });
  else await chrome.tabs.update(tab.id, { url });
}
