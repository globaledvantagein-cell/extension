/** Every chrome.storage key, versioned: bump the vN when the stored shape changes. */
export const STORAGE_KEYS = {
  SETTINGS: 'ejgOutreach.settings.v1',
  CONTACTS: 'ejgOutreach.contacts.v1',
  RESEARCH: 'ejgOutreach.research.v1',
  MODELS: 'ejgOutreach.models.v2',
  KEY_HEALTH: 'ejgOutreach.keyHealth.v2',
  KEY_CURSOR: 'ejgOutreach.keyCursor.v1',
  SITE_FACTS: 'ejgOutreach.siteFacts.v1',
  DIGESTS: 'ejgOutreach.digests.v1',
  USAGE: 'ejgOutreach.usage.v1',
  ATTEMPT_LOG: 'ejgOutreach.attemptLog.v1',
  MODEL_TURNS: 'ejgOutreach.modelTurns.v1',
  SAVED_DRAFTS: 'ejgOutreach.savedDrafts.v1',
  REMINDER_DAY: 'ejgOutreach.reminderDay.v1',
} as const;

export async function loadValue<TValue>(key: string, fallback: TValue): Promise<TValue> {
  const stored = await chrome.storage.local.get(key);
  return (stored[key] as TValue | undefined) ?? fallback;
}

export async function saveValue(key: string, value: unknown): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}
