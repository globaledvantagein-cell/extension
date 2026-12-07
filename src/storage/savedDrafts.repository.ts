import type { OutreachDrafts, OutreachGoal } from '../shared/outreach.types';
import { loadValue, saveValue, STORAGE_KEYS } from './storageKeys';

/** The last message written for one person, so a page refresh never makes you write it again. */
export interface SavedDraft {
  drafts: OutreachDrafts;
  notices: string[];
  goal: OutreachGoal;
  savedAt: number;
}

type SavedDraftsById = Record<string, SavedDraft>;

/** Enough for weeks of outreach; the oldest go first. */
const MAX_SAVED_DRAFTS = 80;

export async function loadSavedDraft(profileId: string): Promise<SavedDraft | undefined> {
  const savedById = await loadValue<SavedDraftsById>(STORAGE_KEYS.SAVED_DRAFTS, {});
  return savedById[profileId];
}

export async function saveSavedDraft(profileId: string, savedDraft: SavedDraft): Promise<void> {
  const savedById = await loadValue<SavedDraftsById>(STORAGE_KEYS.SAVED_DRAFTS, {});
  savedById[profileId] = savedDraft;
  const newestFirst = Object.entries(savedById).sort(([, first], [, second]) => second.savedAt - first.savedAt);
  await saveValue(STORAGE_KEYS.SAVED_DRAFTS, Object.fromEntries(newestFirst.slice(0, MAX_SAVED_DRAFTS)));
}
