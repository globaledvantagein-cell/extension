import { restoreFromSyncIfEmpty, saveSyncBackup } from '../storage/backup.repository';
import { STORAGE_KEYS } from '../storage/storageKeys';
import { handleNotificationClick, refreshReminders } from './reminders';

const REMINDER_ALARM = 'ejg-outreach-reminders';
const REMINDER_PERIOD_MINUTES = 15;
/** Many quick edits (a status, then a note) become one sync write. */
const BACKUP_DELAY_MS = 4000;

let backupTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleBackup() {
  clearTimeout(backupTimer);
  backupTimer = setTimeout(() => void saveSyncBackup().catch(() => undefined), BACKUP_DELAY_MS);
}

/**
 * Background jobs: the reminder check every 15 minutes, the backup after each change, and the
 * restore after a reinstall. Listeners are registered at the top level of the service worker.
 */
export function startBackgroundJobs(): void {
  chrome.alarms?.create(REMINDER_ALARM, { periodInMinutes: REMINDER_PERIOD_MINUTES, delayInMinutes: 1 });
  chrome.alarms?.onAlarm.addListener((alarm) => {
    if (alarm.name === REMINDER_ALARM) void refreshReminders().catch(() => undefined);
  });
  chrome.notifications?.onClicked.addListener(handleNotificationClick);
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (changes[STORAGE_KEYS.CONTACTS]) {
      scheduleBackup();
      void refreshReminders().catch(() => undefined);
    } else if (changes[STORAGE_KEYS.SETTINGS]) scheduleBackup();
  });
  const restoreThenRefresh = () =>
    void restoreFromSyncIfEmpty()
      .catch(() => 0)
      .then(() => refreshReminders())
      .catch(() => undefined);
  chrome.runtime.onInstalled.addListener(restoreThenRefresh);
  chrome.runtime.onStartup.addListener(restoreThenRefresh);
}
