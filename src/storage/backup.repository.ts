import type { Contact } from '../shared/outreach.types';
import { loadSettings, saveSettings, type OutreachSettings } from './settings.repository';
import { loadValue, saveValue, STORAGE_KEYS } from './storageKeys';

/**
 * Your people and settings must survive reinstalling the extension. Two copies:
 * 1. chrome.storage.sync: Chrome keeps it in your Google account (with Chrome sync on) and gives it
 *    back to the same extension after a reinstall. Its quota is small (about 100 KB, 8 KB per item),
 *    so contacts are stored compactly and split into chunks.
 * 2. A backup file you download from the tracker and can restore at any time.
 * Gemini keys are never backed up: keys do not belong in files or in another copy.
 */
const SYNC_PREFIX = 'ejgOutreach.backup.v1';
const SYNC_META_KEY = `${SYNC_PREFIX}.meta`;
const SYNC_SETTINGS_KEY = `${SYNC_PREFIX}.settings`;
const SYNC_CHUNK_PREFIX = `${SYNC_PREFIX}.chunk.`;
/** Under chrome.storage.sync's 8 KB per item, leaving room for the key. */
const SYNC_CHUNK_CHARACTERS = 7000;
/** Under the 100 KB total, leaving room for settings and meta. */
const SYNC_BUDGET_CHARACTERS = 85_000;
const FIRST_MESSAGE_IN_SYNC = 300;
const BACKUP_FILE_VERSION = 1;

type ContactsById = Record<string, Contact>;
type BackupSettings = Omit<OutreachSettings, 'geminiKeys'>;

interface SyncMeta {
  chunkCount: number;
  contactCount: number;
  savedAt: number;
}

export interface BackupFile {
  app: 'ejg-outreach';
  version: number;
  savedAt: number;
  contacts: Contact[];
  settings: BackupSettings;
}

const withoutKeys = ({ geminiKeys: _keys, ...settings }: OutreachSettings): BackupSettings => settings;

/** The newest people that fit the sync budget, first messages shortened (and dropped if still too big). */
export function deriveSyncChunks(contacts: Contact[]): string[] {
  const newestFirst = [...contacts].sort((first, second) => Math.max(second.sentAt ?? 0, second.draftedAt) - Math.max(first.sentAt ?? 0, first.draftedAt));
  const compact = (contact: Contact, firstMessageLength: number): Contact => ({
    ...contact,
    firstMessage: contact.firstMessage && firstMessageLength ? contact.firstMessage.slice(0, firstMessageLength) : undefined,
  });
  for (const firstMessageLength of [FIRST_MESSAGE_IN_SYNC, 0]) {
    const kept: Contact[] = [];
    let size = 0;
    for (const contact of newestFirst) {
      const entrySize = JSON.stringify(compact(contact, firstMessageLength)).length + 1;
      if (size + entrySize > SYNC_BUDGET_CHARACTERS) break;
      kept.push(compact(contact, firstMessageLength));
      size += entrySize;
    }
    if (kept.length === newestFirst.length || firstMessageLength === 0) {
      const text = JSON.stringify(kept);
      const chunks: string[] = [];
      for (let start = 0; start < text.length; start += SYNC_CHUNK_CHARACTERS) chunks.push(text.slice(start, start + SYNC_CHUNK_CHARACTERS));
      return chunks;
    }
  }
  return [];
}

/** Writes the sync copy in one call (one write against Chrome's per-minute limit). */
export async function saveSyncBackup(): Promise<void> {
  const [contactsById, settings, previous] = await Promise.all([
    loadValue<ContactsById>(STORAGE_KEYS.CONTACTS, {}),
    loadSettings(),
    chrome.storage.sync.get(SYNC_META_KEY),
  ]);
  const contacts = Object.values(contactsById);
  const chunks = deriveSyncChunks(contacts);
  const meta: SyncMeta = { chunkCount: chunks.length, contactCount: contacts.length, savedAt: Date.now() };
  await chrome.storage.sync.set({
    [SYNC_META_KEY]: meta,
    [SYNC_SETTINGS_KEY]: withoutKeys(settings),
    ...Object.fromEntries(chunks.map((chunk, index) => [`${SYNC_CHUNK_PREFIX}${index}`, chunk])),
  });
  const previousCount = (previous[SYNC_META_KEY] as SyncMeta | undefined)?.chunkCount ?? 0;
  const staleKeys = Array.from({ length: Math.max(0, previousCount - chunks.length) }, (_, offset) => `${SYNC_CHUNK_PREFIX}${chunks.length + offset}`);
  if (staleKeys.length) await chrome.storage.sync.remove(staleKeys);
}

async function loadSyncBackup(): Promise<{ contacts: Contact[]; settings?: BackupSettings } | undefined> {
  const metaStore = await chrome.storage.sync.get([SYNC_META_KEY, SYNC_SETTINGS_KEY]);
  const meta = metaStore[SYNC_META_KEY] as SyncMeta | undefined;
  if (!meta?.chunkCount) return undefined;
  const chunkKeys = Array.from({ length: meta.chunkCount }, (_, index) => `${SYNC_CHUNK_PREFIX}${index}`);
  const chunkStore = await chrome.storage.sync.get(chunkKeys);
  try {
    return { contacts: JSON.parse(chunkKeys.map((key) => chunkStore[key] ?? '').join('')) as Contact[], settings: metaStore[SYNC_SETTINGS_KEY] as BackupSettings | undefined };
  } catch {
    return undefined;
  }
}

/** Adds people from a backup; when someone is in both, the one with the latest activity wins. */
export async function mergeContacts(incoming: Contact[]): Promise<number> {
  const contactsById = await loadValue<ContactsById>(STORAGE_KEYS.CONTACTS, {});
  const lastActivity = (contact: Contact) => Math.max(contact.sentAt ?? 0, contact.draftedAt, contact.meetingAt ?? 0);
  let addedCount = 0;
  for (const contact of incoming) {
    if (!contact?.id || !contact.status) continue;
    const existing = contactsById[contact.id];
    if (!existing) addedCount += 1;
    if (!existing || lastActivity(contact) > lastActivity(existing)) contactsById[contact.id] = { ...existing, ...contact, firstMessage: existing?.firstMessage ?? contact.firstMessage };
  }
  await saveValue(STORAGE_KEYS.CONTACTS, contactsById);
  return addedCount;
}

/** After a reinstall the local data is empty: bring back the sync copy. Returns how many came back. */
export async function restoreFromSyncIfEmpty(): Promise<number> {
  const contactsById = await loadValue<ContactsById>(STORAGE_KEYS.CONTACTS, {});
  if (Object.keys(contactsById).length) return 0;
  const backup = await loadSyncBackup();
  if (!backup) return 0;
  const restoredCount = await mergeContacts(backup.contacts);
  const settings = await loadSettings();
  if (backup.settings && !settings.senderName) await saveSettings({ ...backup.settings, geminiKeys: settings.geminiKeys });
  return restoredCount;
}

export async function buildBackupFile(): Promise<BackupFile> {
  const [contactsById, settings] = await Promise.all([loadValue<ContactsById>(STORAGE_KEYS.CONTACTS, {}), loadSettings()]);
  return { app: 'ejg-outreach', version: BACKUP_FILE_VERSION, savedAt: Date.now(), contacts: Object.values(contactsById), settings: withoutKeys(settings) };
}

/** Restores a backup file: people are merged (nothing is deleted), settings fill in, your keys stay. */
export async function restoreBackupFile(text: string): Promise<number> {
  const backup = JSON.parse(text) as Partial<BackupFile>;
  if (backup.app !== 'ejg-outreach' || !Array.isArray(backup.contacts)) throw new Error('This is not an EJG Outreach backup file.');
  const addedCount = await mergeContacts(backup.contacts);
  if (backup.settings) {
    const settings = await loadSettings();
    await saveSettings({ ...backup.settings, ...pickFilled(settings), geminiKeys: settings.geminiKeys });
  }
  return addedCount;
}

/** Your current settings win over the file's wherever you already filled them in. */
function pickFilled(settings: OutreachSettings): Partial<OutreachSettings> {
  return Object.fromEntries(Object.entries(settings).filter(([, value]) => (Array.isArray(value) ? value.length : value !== '' && value !== undefined))) as Partial<OutreachSettings>;
}
