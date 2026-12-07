import { loadValue, saveValue, STORAGE_KEYS } from '../../storage/storageKeys';

/**
 * Free-tier accounting per (key, model), ported from Fillr's model-usage-tracker.ts. It lets the
 * client skip a model BEFORE spending a request on it:
 *  - per-minute and per-day ceilings with a safety margin (Google is still the real authority),
 *  - daily exhaustion when Google says so, reset at the Pacific-time day boundary it uses,
 *  - a breaker that pauses a model after repeated server failures, then lets one try through.
 */
export interface Limits {
  rpm: number;
  rpd: number;
  tpm: number;
}

/** Free-tier limits as Google's rate-limit page shows them for this account (AI Studio, 7 Dec 2026). */
const MODEL_LIMITS: [RegExp, Limits][] = [
  [/^gemma-/, { rpm: 30, rpd: 14_400, tpm: 16_000 }],
  [/gemini-2\.5-flash-lite/, { rpm: 10, rpd: 20, tpm: 250_000 }],
  [/flash-lite/, { rpm: 15, rpd: 500, tpm: 250_000 }],
  [/flash/, { rpm: 5, rpd: 20, tpm: 250_000 }],
];
const CONSERVATIVE_LIMITS: Limits = { rpm: 5, rpd: 20, tpm: 16_000 };
const SAFETY_MARGIN = 0.9;
const MINUTE_MS = 60_000;
const BREAKER_THRESHOLD = 3;
const BREAKER_COOLDOWN_MS = 5 * MINUTE_MS;

export const limitsFor = (model: string): Limits => MODEL_LIMITS.find(([pattern]) => pattern.test(model))?.[1] ?? CONSERVATIVE_LIMITS;

/** About 4 characters per token, rounded up: a budgeting guard, not billing. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

export function pacificDay(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

interface UsageEntry {
  day: string;
  count: number;
  minute: number[];
  tokens: [number, number][];
  exhausted?: string;
  failures: number;
  openedAt: number;
}
type UsageStore = Record<string, UsageEntry>;

// One read-modify-write at a time, so parallel calls never lose a count.
let pendingWork: Promise<unknown> = Promise.resolve();
function withUsage<TOutcome>(work: (store: UsageStore) => TOutcome, shouldSave = false): Promise<TOutcome> {
  const queued = pendingWork.then(async () => {
    const store = await loadValue<UsageStore>(STORAGE_KEYS.USAGE, {});
    const outcome = work(store);
    if (shouldSave) await saveValue(STORAGE_KEYS.USAGE, store);
    return outcome;
  });
  pendingWork = queued.catch(() => undefined);
  return queued;
}

function readEntry(store: UsageStore, entryId: string, now: number): UsageEntry {
  const today = pacificDay(new Date(now));
  const entry = store[entryId] ?? { day: today, count: 0, minute: [], tokens: [], failures: 0, openedAt: 0 };
  if (entry.day !== today) {
    entry.day = today;
    entry.count = 0;
  }
  entry.minute = entry.minute.filter((stamp) => now - stamp < MINUTE_MS);
  entry.tokens = entry.tokens.filter(([stamp]) => now - stamp < MINUTE_MS);
  store[entryId] = entry;
  return entry;
}

export type Verdict = { isOk: true } | { isOk: false; reason: string };

/** Would this request fit right now? Explains why not, for the error message. */
export function canUse(keyId: string, model: string, tokens: number, now = Date.now()): Promise<Verdict> {
  return withUsage((store) => {
    const usage = readEntry(store, `${keyId}|${model}`, now);
    const limits = limitsFor(model);
    if (usage.exhausted === usage.day) return { isOk: false, reason: 'daily free limit used up (resets at 9:00 in Germany)' };
    if (usage.count >= Math.floor(limits.rpd * SAFETY_MARGIN)) return { isOk: false, reason: `${usage.count} of ${limits.rpd} free requests used today` };
    if (usage.minute.length >= Math.max(1, Math.floor(limits.rpm * SAFETY_MARGIN))) return { isOk: false, reason: 'per-minute limit, free again in a minute' };
    if (tokens > limits.tpm * SAFETY_MARGIN) return { isOk: false, reason: `request too large for this model (${tokens} tokens)` };
    const spent = usage.tokens.reduce((sum, [, count]) => sum + count, 0);
    if (spent + tokens > limits.tpm * SAFETY_MARGIN) return { isOk: false, reason: 'per-minute token budget, free again in a minute' };
    if (usage.failures >= BREAKER_THRESHOLD && now - usage.openedAt < BREAKER_COOLDOWN_MS) return { isOk: false, reason: 'failing repeatedly, paused for a few minutes' };
    return { isOk: true };
  });
}

export const recordRequest = (keyId: string, model: string, tokens: number, now = Date.now()) =>
  withUsage((store) => {
    const usage = readEntry(store, `${keyId}|${model}`, now);
    usage.count += 1;
    usage.minute.push(now);
    usage.tokens.push([now, tokens]);
  }, true);

export const recordSuccess = (keyId: string, model: string, now = Date.now()) =>
  withUsage((store) => {
    const usage = readEntry(store, `${keyId}|${model}`, now);
    usage.failures = 0;
    usage.openedAt = 0;
  }, true);

/** Server errors count toward the breaker. */
export const recordFailure = (keyId: string, model: string, now = Date.now()) =>
  withUsage((store) => {
    const usage = readEntry(store, `${keyId}|${model}`, now);
    usage.failures += 1;
    if (usage.failures >= BREAKER_THRESHOLD) usage.openedAt = now;
  }, true);

export const markExhausted = (keyId: string, model: string, now = Date.now()) =>
  withUsage((store) => {
    const usage = readEntry(store, `${keyId}|${model}`, now);
    usage.exhausted = usage.day;
  }, true);

export interface UsageRow {
  model: string;
  used: number;
  limit: number;
  isExhausted: boolean;
}

/** Today's use per model across keys, for Settings. Never shows key material. */
export const usageToday = (now = Date.now()) =>
  withUsage((store) => {
    const today = pacificDay(new Date(now));
    const rows = new Map<string, UsageRow>();
    for (const [entryId, usage] of Object.entries(store)) {
      const model = entryId.slice(entryId.lastIndexOf('|') + 1);
      const row = rows.get(model) ?? { model, used: 0, limit: 0, isExhausted: false };
      row.used += usage.day === today ? usage.count : 0;
      row.limit += limitsFor(model).rpd;
      row.isExhausted ||= usage.exhausted === today;
      rows.set(model, row);
    }
    return [...rows.values()].sort((first, second) => second.used - first.used);
  });
