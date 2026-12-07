import { loadSettings } from '../../storage/settings.repository';
import { saveValue, STORAGE_KEYS } from '../../storage/storageKeys';
import { callModel } from './geminiClient';
import { GeminiCallError } from './geminiErrors';
import { loadModelCatalog, pickModels } from './geminiModels';
import { recordRequest } from './usageTracker';

/**
 * Settings → Test keys: for each key, which free models it has for each job, and whether web
 * search (Google Search grounding, free only on Gemini 2.5) really works, with Google's exact
 * answer. Real evidence from your own key; costs about three requests per key.
 */
export interface KeyCheck {
  status: 'ok' | 'error' | 'info';
  label: string;
  detail?: string;
}

export interface KeyTestResult {
  keyEnding: string;
  checks: KeyCheck[];
}

const describeError = (error: unknown) => (error instanceof GeminiCallError ? error.message : (error as Error).message);
const shortList = (models: string[]) => (models.length ? models.slice(0, 4).join(', ') + (models.length > 4 ? ` +${models.length - 4}` : '') : 'none');

async function runCheck(label: string, work: () => Promise<unknown>): Promise<KeyCheck> {
  try {
    await work();
    return { status: 'ok', label };
  } catch (error) {
    return { status: 'error', label, detail: describeError(error) };
  }
}

export async function testKeys(): Promise<KeyTestResult[]> {
  const settings = await loadSettings();
  // A fresh start: old rest marks are cleared, so the test shows today's real state.
  await saveValue(STORAGE_KEYS.KEY_HEALTH, {});
  return Promise.all(
    settings.geminiKeys.map(async (apiKey) => {
      const ending = apiKey.slice(-6);
      let catalog;
      try {
        catalog = await loadModelCatalog(apiKey);
      } catch (error) {
        return { keyEnding: ending, checks: [{ status: 'error' as const, label: 'Key does not work', detail: describeError(error) }] };
      }
      const writing = pickModels(catalog, 'writing');
      const cleaning = pickModels(catalog, 'clean');
      const search = pickModels(catalog, 'search');
      const checks: KeyCheck[] = [
        { status: 'info', label: 'Writing models', detail: shortList(writing) },
        { status: 'info', label: 'Cleaning models', detail: shortList(cleaning) },
      ];
      const cheapModel = cleaning.find((model) => !/gemma/i.test(model));
      if (cheapModel)
        checks.push(
          await runCheck(`${cheapModel} answers`, async () => {
            await recordRequest(ending, cheapModel, 10);
            await callModel({ apiKey, model: cheapModel }, 'Reply with {"ok":true}', { purpose: 'test', temperature: 0 });
          }),
        );
      if (!search.length) checks.push({ status: 'error', label: 'Web search', detail: 'No Gemini 2.5 model on this key: web search is free only there.' });
      else
        checks.push(
          await runCheck(`Web search works (${search[0]})`, async () => {
            await recordRequest(ending, search[0], 20);
            await callModel({ apiKey, model: search[0] }, 'Search the web: what is the capital of Germany? Reply in one word.', { purpose: 'search', temperature: 0 });
          }),
        );
      return { keyEnding: ending, checks };
    }),
  );
}
