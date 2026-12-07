import { registerMessageHandler } from '../src/background/messageHandler';
import { startBackgroundJobs } from '../src/background/scheduler';

export default defineBackground(() => {
  // Gemini keys live in chrome.storage.local: keep them away from content scripts on LinkedIn.
  void chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => undefined);
  registerMessageHandler();
  // Reminders (badge, morning summary, meetings) and the backup that survives a reinstall.
  startBackgroundJobs();
  // The toolbar icon opens the side panel, where everything lives.
  chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);
});
