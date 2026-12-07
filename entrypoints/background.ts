import { registerMessageHandler } from '../src/background/messageHandler';

export default defineBackground(() => {
  // Gemini keys live in chrome.storage.local: keep them away from content scripts on LinkedIn.
  void chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => undefined);
  registerMessageHandler();
  // The toolbar icon opens the side panel, where everything lives.
  chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);
});
