/**
 * What a failed Gemini call means (ported from Fillr's provider-error.ts and
 * handle-attempt-failure.ts):
 * - invalidKey: skip the key everywhere;
 * - missingModel (404): the model is gone for this key;
 * - dailyQuota (429, per-day or quota 0): rest until Google's Pacific-time midnight reset;
 * - rateLimited (429, per-minute): rest for Google's retry delay, at least a minute;
 * - busy (500/503 "high demand", timeout, network): rest briefly, try the next model now and
 *   come back once at the end;
 * - other: try the next model.
 */
export type FailureKind = 'invalidKey' | 'missingModel' | 'dailyQuota' | 'rateLimited' | 'busy' | 'other';

export class GeminiCallError extends Error {
  constructor(
    message: string,
    readonly kind: FailureKind,
    readonly retryAfterMs?: number,
  ) {
    super(message);
  }
}

const INVALID_KEY_CODES = /API_KEY_INVALID|INVALID_API_KEY|API key not valid|API_KEY_SERVICE_BLOCKED/i;
const DAILY_QUOTA_PATTERN = /per.?day|PerDay|daily|requests_per_model_per_day/i;

interface GoogleErrorBody {
  error?: {
    message?: string;
    status?: string;
    details?: { '@type'?: string; reason?: string; retryDelay?: string; violations?: { quotaId?: string; quotaValue?: string | number }[] }[];
  };
}

export function classifyFailure(status: number, bodyText: string, retryAfterHeader?: string | null): GeminiCallError {
  let body: GoogleErrorBody = {};
  try {
    body = JSON.parse(bodyText) as GoogleErrorBody;
  } catch {
    /* Not JSON: keep the raw text. */
  }
  const details = body.error?.details ?? [];
  const reason = details.find((detail) => detail.reason)?.reason ?? body.error?.status ?? '';
  const message = (body.error?.message ?? bodyText).slice(0, 300);
  const retryDelay = details.find((detail) => detail.retryDelay)?.retryDelay;
  const retryAfterMs = retryDelay && /^\d+(\.\d+)?s$/.test(retryDelay)
    ? Number(retryDelay.slice(0, -1)) * 1000
    : retryAfterHeader && /^\d+$/.test(retryAfterHeader) ? Number(retryAfterHeader) * 1000 : undefined;
  const violations = details.flatMap((detail) => detail.violations ?? []);

  if (status === 401 || status === 403 || INVALID_KEY_CODES.test(`${reason} ${message}`))
    return new GeminiCallError('This Gemini key is not valid.', 'invalidKey');
  if (status === 404) return new GeminiCallError('This model is not available for the key.', 'missingModel');
  if (status === 429) {
    const isDaily =
      DAILY_QUOTA_PATTERN.test(message) ||
      violations.some((violation) => DAILY_QUOTA_PATTERN.test(violation.quotaId ?? '') || Number(violation.quotaValue) === 0);
    return isDaily
      ? new GeminiCallError('Free daily limit reached for this model.', 'dailyQuota')
      : new GeminiCallError('Too many requests this minute.', 'rateLimited', retryAfterMs);
  }
  if (status >= 500) return new GeminiCallError(`Google is busy (HTTP ${status}${message ? `: ${message.slice(0, 80)}` : ''}).`, 'busy');
  return new GeminiCallError(`Gemini refused the request (HTTP ${status}): ${message}`, 'other');
}

/** Milliseconds until midnight in California, when Google resets the free daily quotas. */
export function msUntilPacificMidnight(now = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const secondsToday = read('hour') * 3600 + read('minute') * 60 + read('second');
  return Math.max(60_000, (86_400 - secondsToday) * 1000);
}
