import { loadValue, saveValue, STORAGE_KEYS } from '../../storage/storageKeys';

export const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const CATALOG_TTL_MS = 24 * 3_600_000;

export interface ModelInfo {
  id: string;
  displayName?: string;
}

/**
 * Free-tier models in tiers, the same as Fillr (src/background/ai/models/model-selection.ts).
 * Full ids always come from the key's own model list, so a renamed or retired model is simply absent.
 *
 * Free limits as Google's rate-limit page shows them for this account (AI Studio, 7 Dec 2026):
 *  - flash:  3.8 / 3.6 / 3 Flash, 5 a minute and 20 a day EACH: best writing; rotating them gives
 *            about 60 a day per key.
 *  - lite:   3.5 / 3.1 Flash-Lite, 15 a minute and 500 a day each: cleaning and fixes.
 *  - search: Google Search grounding is free only on Gemini 2.5 ("Gemini 3 and newer: 0 / 0",
 *            "Gemini 2.5: 1.5K a day"), so web search uses 2.5 Flash-Lite / 2.5 Flash only.
 *  - gemma:  Gemma 4 26B / 31B, 30 a minute, 14.4K a day, 16K tokens a minute; slow, no search.
 * Names are matched exactly, so "gemini 2.5 flash" never matches "gemini 2.5 flash lite".
 */
const TIERS = {
  flash: ['gemini 3.8 flash', 'gemini 3.7 flash', 'gemini 3.6 flash', 'gemini 3.5 flash', 'gemini 3 flash', 'gemini 2.5 flash'],
  lite: ['gemini 3.5 flash lite', 'gemini 3.1 flash lite'],
  search: ['gemini 2.5 flash lite', 'gemini 2.5 flash'],
  gemma: ['gemma 4 26b', 'gemma 4 31b', 'gemma 3 27b'],
} as const;
type Tier = keyof typeof TIERS;

/**
 * Which tiers each job tries, in order (as Fillr's TASK_TIERS):
 * - clean: easy work on a big input, so the largest quotas first, Flash last (saved for writing),
 * - search: only the models where Google Search grounding is free (Gemini 2.5),
 * - writing: quality matters most, Flash first.
 */
export type ModelPurpose = 'clean' | 'writing' | 'repair' | 'search' | 'test';
const PURPOSE_TIERS: Record<ModelPurpose, Tier[]> = {
  clean: ['lite', 'gemma', 'flash'],
  writing: ['flash', 'lite', 'gemma'],
  // Fixing a few points of a written message: Flash-Lite, so Flash's ~20 a day go to writing.
  repair: ['lite', 'flash', 'gemma'],
  search: ['search'],
  test: ['lite', 'flash', 'gemma'],
};

const EXCLUDED_PATTERN = /\b(image|audio|tts|live|robotics|embedding|pro|preview|transcribe|translate|exp|omni|nano)\b/;

function normalizeModelName(value: string): string {
  return value
    .toLowerCase()
    .replace(/^models\//, '')
    .replace(/[^a-z0-9.]+/g, ' ')
    .trim();
}

function rankInTier(model: ModelInfo, tier: Tier): number {
  const id = normalizeModelName(model.id);
  const display = normalizeModelName(model.displayName ?? '');
  const family = tier === 'gemma' ? 'gemma' : 'gemini';
  if (!id.startsWith(`${family} `) || EXCLUDED_PATTERN.test(id)) return -1;
  // "flash" must not swallow "flash lite".
  if (tier === 'flash' && /\blite\b/.test(id)) return -1;
  return TIERS[tier].findIndex((label) => {
    if (id === label || display === label) return true;
    // Gemma size suffixes (e.g. "26b a4b it") still identify a listed size.
    return tier === 'gemma' && id.startsWith(`${label} `) && /^(it|a\d+b)( it)?$/.test(id.slice(label.length + 1));
  });
}

/**
 * Models for a purpose, best tier first. `turn` rotates the start inside each tier so consecutive
 * requests spread over separate per-model free quotas.
 */
export function pickModels(catalog: ModelInfo[], purpose: ModelPurpose, preferred?: string, turn = 0): string[] {
  const ordered: string[] = [];
  for (const tier of PURPOSE_TIERS[purpose]) {
    const models = catalog
      .map((model) => ({ id: model.id, rank: rankInTier(model, tier) }))
      .filter((item) => item.rank >= 0)
      .sort((first, second) => first.rank - second.rank)
      .map((item) => item.id);
    const start = models.length ? turn % models.length : 0;
    ordered.push(...models.slice(start), ...models.slice(0, start));
  }
  const candidates = [...new Set(ordered)];
  const wanted = preferred?.replace(/^models\//, '');
  if (!wanted || (purpose === 'search' && /gemma/i.test(wanted))) return candidates;
  return [wanted, ...candidates.filter((id) => id !== wanted)];
}

export const isGemmaModel = (model: string) => /^(models\/)?gemma/i.test(model);

/** Gemma reasons before answering and is slow; Gemini Flash models answer quickly. */
export const timeoutForModel = (model: string) => (isGemmaModel(model) ? 120_000 : 60_000);

type CatalogCache = Record<string, { listedAt: number; models: ModelInfo[] }>;

/** The models this key can call (all pages of ListModels), listed once a day per key. */
export async function loadModelCatalog(apiKey: string): Promise<ModelInfo[]> {
  const cache = await loadValue<CatalogCache>(STORAGE_KEYS.MODELS, {});
  const cacheId = apiKey.slice(-8);
  const cached = cache[cacheId];
  if (cached && Date.now() - cached.listedAt < CATALOG_TTL_MS && cached.models.length) return cached.models;
  const models: ModelInfo[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 10; page += 1) {
    const url = `${GEMINI_API_URL}?pageSize=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const response = await fetch(url, { headers: { 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(response.status === 400 || response.status === 403 ? 'This Gemini key is not valid.' : `Could not list models (HTTP ${response.status}).`);
    const body = (await response.json()) as {
      models?: { name: string; displayName?: string; supportedGenerationMethods?: string[] }[];
      nextPageToken?: string;
    };
    for (const model of body.models ?? []) {
      if (model.supportedGenerationMethods?.includes('generateContent'))
        models.push({ id: model.name.replace(/^models\//, ''), displayName: model.displayName });
    }
    pageToken = body.nextPageToken;
    if (!pageToken) break;
  }
  await saveValue(STORAGE_KEYS.MODELS, { ...cache, [cacheId]: { listedAt: Date.now(), models } });
  return models;
}
