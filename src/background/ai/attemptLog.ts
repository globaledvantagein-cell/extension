import { loadValue, saveValue, STORAGE_KEYS } from '../../storage/storageKeys';

/**
 * The last AI calls with Google's exact answer, shown in Settings. Evidence from your own
 * browser, so a failure is read, never guessed. Keys are never stored here, only their last 6
 * characters.
 */
const MAX_ENTRIES = 40;

export interface AttemptEntry {
  at: number;
  purpose: string;
  keyEnding: string;
  model: string;
  outcome: 'ok' | 'skipped' | 'failed';
  detail: string;
}

let pendingWrite: Promise<unknown> = Promise.resolve();

export function logAttempt(entry: AttemptEntry): Promise<void> {
  const queued = pendingWrite.then(async () => {
    const entries = await loadValue<AttemptEntry[]>(STORAGE_KEYS.ATTEMPT_LOG, []);
    await saveValue(STORAGE_KEYS.ATTEMPT_LOG, [{ ...entry, detail: entry.detail.slice(0, 400) }, ...entries].slice(0, MAX_ENTRIES));
  });
  pendingWrite = queued.catch(() => undefined);
  return queued;
}

export const loadAttempts = () => loadValue<AttemptEntry[]>(STORAGE_KEYS.ATTEMPT_LOG, []);
