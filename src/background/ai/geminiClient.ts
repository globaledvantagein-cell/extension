import { loadSettings } from '../../storage/settings.repository';
import { loadValue, saveValue, STORAGE_KEYS } from '../../storage/storageKeys';
import { logAttempt } from './attemptLog';
import { classifyFailure, GeminiCallError, msUntilPacificMidnight } from './geminiErrors';
import { GEMINI_API_URL, isGemmaModel, loadModelCatalog, pickModels, timeoutForModel, type ModelPurpose } from './geminiModels';
import { canUse, estimateTokens, markExhausted, recordFailure, recordRequest, recordSuccess } from './usageTracker';

/**
 * Free tier only, routed the way Fillr does it:
 * - each job has its own model order (clean: big-quota models; search: Flash-Lite first;
 *   writing: Flash, the best, which has only ~20 free requests a day per key),
 * - a separate rotation turn per job, so requests spread over separate per-model quotas,
 * - the best model on every key before a weaker one (model-major),
 * - free limits counted here, so a model near its limit is skipped before a request is spent,
 * - a short second try of models that were only busy,
 * - every attempt logged with Google's exact answer (Settings → Recent AI calls).
 */
const MAX_CALLS_PER_TASK = 10;
const BUSY_MODEL_PAUSE_MS = 90_000;
const MIN_RATE_LIMIT_PAUSE_MS = 60_000;
const MISSING_MODEL_PAUSE_MS = 24 * 3_600_000;
const SECOND_TRY_COUNT = 2;
const SECOND_TRY_DELAY_MS = 2000;

/** keyEnding → { isInvalid } and keyEnding:model → { restUntil }. */
type KeyHealth = Record<string, { isInvalid?: boolean; restUntil?: number }>;

export interface GenerateOptions {
  purpose?: ModelPurpose;
  temperature?: number;
}

interface Attempt {
  apiKey: string;
  model: string;
}

const keyEnding = (apiKey: string) => apiKey.slice(-6);
const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export async function callModel({ apiKey, model }: Attempt, prompt: string, options: GenerateOptions): Promise<string> {
  const useWebSearch = options.purpose === 'search';
  // Gemma takes the instructions in the prompt, without JSON mode; Google Search answers in plain text.
  const useJsonMode = !useWebSearch && !isGemmaModel(model);
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    ...(useWebSearch ? { tools: [{ google_search: {} }] } : {}),
    generationConfig: { temperature: options.temperature ?? 0.7, ...(useJsonMode ? { responseMimeType: 'application/json' } : {}) },
  };
  const timeoutMs = timeoutForModel(model);
  let response: Response;
  try {
    response = await fetch(`${GEMINI_API_URL}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const isTimeout = error instanceof DOMException && error.name === 'TimeoutError';
    throw new GeminiCallError(isTimeout ? `No answer within ${timeoutMs / 1000} s.` : 'Network error.', 'busy');
  }
  const text = await response.text();
  if (!response.ok) throw classifyFailure(response.status, text, response.headers.get('retry-after'));
  const reply = JSON.parse(text) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[] };
  const answer = (reply.candidates?.[0]?.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? '')
    .join('')
    .trim();
  if (!answer) throw new GeminiCallError(`Empty answer (finish reason: ${reply.candidates?.[0]?.finishReason ?? 'none'}).`, 'busy');
  return answer;
}

/** A separate round-robin turn per job, as Fillr's model-turn.ts. */
async function takeTurn(purpose: ModelPurpose): Promise<number> {
  const turns = await loadValue<Record<string, number>>(STORAGE_KEYS.MODEL_TURNS, {});
  const turn = turns[purpose] ?? 0;
  await saveValue(STORAGE_KEYS.MODEL_TURNS, { ...turns, [purpose]: turn + 1 });
  return turn;
}

/** Every key and model worth trying, model-major: the best model on every key first. */
async function planAttempts(apiKeys: string[], health: KeyHealth, purpose: ModelPurpose, preferredModel: string) {
  const turn = await takeTurn(purpose);
  const start = apiKeys.length ? turn % apiKeys.length : 0;
  const keys = [...apiKeys.slice(start), ...apiKeys.slice(0, start)].filter((apiKey) => !health[keyEnding(apiKey)]?.isInvalid);
  const failures: string[] = [];
  const modelsByKey = await Promise.all(
    keys.map(async (apiKey) => {
      try {
        return pickModels(await loadModelCatalog(apiKey), purpose, preferredModel, turn);
      } catch (error) {
        failures.push(`…${keyEnding(apiKey)}: ${(error as Error).message}`);
        if (/not valid/.test((error as Error).message)) health[keyEnding(apiKey)] = { isInvalid: true };
        return [];
      }
    }),
  );
  const attempts: Attempt[] = [];
  const deepest = Math.max(0, ...modelsByKey.map((models) => models.length));
  for (let rank = 0; rank < deepest; rank += 1)
    keys.forEach((apiKey, keyIndex) => {
      const model = modelsByKey[keyIndex][rank];
      if (model) attempts.push({ apiKey, model });
    });
  return { attempts, failures };
}

async function rememberFailure(health: KeyHealth, attempt: Attempt, failure: GeminiCallError): Promise<void> {
  const keyId = keyEnding(attempt.apiKey);
  const modelKey = `${keyId}:${attempt.model}`;
  if (failure.kind === 'invalidKey') health[keyId] = { isInvalid: true };
  else if (failure.kind === 'dailyQuota') {
    await markExhausted(keyId, attempt.model);
    health[modelKey] = { restUntil: Date.now() + msUntilPacificMidnight() };
  } else if (failure.kind === 'rateLimited') health[modelKey] = { restUntil: Date.now() + Math.max(MIN_RATE_LIMIT_PAUSE_MS, failure.retryAfterMs ?? 0) };
  else if (failure.kind === 'missingModel') health[modelKey] = { restUntil: Date.now() + MISSING_MODEL_PAUSE_MS };
  else if (failure.kind === 'busy') {
    await recordFailure(keyId, attempt.model);
    health[modelKey] = { restUntil: Date.now() + BUSY_MODEL_PAUSE_MS };
  }
}

/** One AI call on the free models: each planned key and model once, then a short second try. */
export async function generateText(prompt: string, options: GenerateOptions = {}): Promise<string> {
  const purpose = options.purpose ?? 'writing';
  const settings = await loadSettings();
  if (!settings.geminiKeys.length) throw new Error('Add a Gemini API key first (side panel → Settings).');
  const health = await loadValue<KeyHealth>(STORAGE_KEYS.KEY_HEALTH, {});
  const { attempts, failures } = await planAttempts(settings.geminiKeys, health, purpose, settings.preferredModel);
  const tokens = estimateTokens(prompt);
  const busyAttempts: Attempt[] = [];
  const skipped: string[] = [];
  let callCount = 0;

  const tryAttempt = async (attempt: Attempt): Promise<string | undefined> => {
    const keyId = keyEnding(attempt.apiKey);
    callCount += 1;
    await recordRequest(keyId, attempt.model, tokens);
    try {
      const answer = await callModel(attempt, prompt, { ...options, purpose });
      await recordSuccess(keyId, attempt.model);
      void logAttempt({ at: Date.now(), purpose, keyEnding: keyId, model: attempt.model, outcome: 'ok', detail: `${answer.length} characters` });
      return answer;
    } catch (error) {
      const failure = error instanceof GeminiCallError ? error : new GeminiCallError(String(error), 'other');
      failures.push(`…${keyId} ${attempt.model}: ${failure.message}`);
      void logAttempt({ at: Date.now(), purpose, keyEnding: keyId, model: attempt.model, outcome: 'failed', detail: failure.message });
      await rememberFailure(health, attempt, failure);
      if (failure.kind === 'busy') busyAttempts.push(attempt);
      return undefined;
    }
  };

  try {
    for (const attempt of attempts) {
      if (callCount >= MAX_CALLS_PER_TASK) break;
      const keyId = keyEnding(attempt.apiKey);
      if (health[keyId]?.isInvalid) continue;
      if ((health[`${keyId}:${attempt.model}`]?.restUntil ?? 0) > Date.now()) {
        skipped.push(`…${keyId} ${attempt.model}: resting after an earlier limit or error`);
        continue;
      }
      const verdict = await canUse(keyId, attempt.model, tokens);
      if (!verdict.isOk) {
        skipped.push(`…${keyId} ${attempt.model}: ${verdict.reason}`);
        continue;
      }
      const answer = await tryAttempt(attempt);
      if (answer) return answer;
    }
    // Every model had one try. Google's "high demand" spikes usually pass within seconds.
    for (const attempt of busyAttempts.slice(0, SECOND_TRY_COUNT)) {
      if (callCount >= MAX_CALLS_PER_TASK) break;
      await pause(SECOND_TRY_DELAY_MS);
      const answer = await tryAttempt(attempt);
      if (answer) return answer;
    }
  } finally {
    await saveValue(STORAGE_KEYS.KEY_HEALTH, health);
  }
  if (skipped.length) void logAttempt({ at: Date.now(), purpose, keyEnding: '', model: '', outcome: 'skipped', detail: skipped.join(' | ') });
  throw new Error(
    [
      attempts.length ? `No free Gemini model could answer (${purpose}).` : 'No free model is available on your key for this job.',
      ...[...new Set(failures)].slice(-5),
      ...[...new Set(skipped)].slice(0, 5),
    ].join('\n'),
  );
}
