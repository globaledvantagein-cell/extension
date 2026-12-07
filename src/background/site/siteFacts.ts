import { SERVICE_CATEGORIES } from '../../shared/serviceCategories';
import { loadValue, saveValue, STORAGE_KEYS } from '../../storage/storageKeys';

/**
 * What the message may say about English Jobs Germany, read from the live site so it is never
 * out of date: the site's own description (llms.txt), live job and company counts (the public
 * curation stats behind /how-we-curate), and the categories of the Services page.
 * Read once a day; if the site cannot be reached, the last copy is used.
 */
export const SITE_URL = 'https://englishjobsgermany.com';
const FACTS_TTL_MS = 24 * 3_600_000;
const REQUEST_TIMEOUT_MS = 15_000;

export interface SiteFacts {
  /** The site's one-paragraph description of itself. */
  summary: string;
  /** Who the site is for, in its own words. */
  audience: string;
  liveJobs?: number;
  companies?: number;
  adsChecked?: number;
  /** Services page categories, with the help text visitors see. */
  categories: { label: string; help: string }[];
  /** The visitor situations the Services page knows (e.g. "Working professional"). */
  audiences: string[];
  /** Businesses already listed on the Services page: no need to invite them again. */
  listedBusinesses?: string[];
  fetchedAt: number;
  isFromSite: boolean;
}

const BUILT_IN_FACTS: SiteFacts = {
  summary: 'Job board for jobs in Germany that you can do in English. Every job ad is checked for German language requirements before it is listed.',
  audience: 'International candidates moving to Germany, people already in Germany who do not speak German yet, and graduates of English-taught programmes.',
  categories: SERVICE_CATEGORIES.map((category) => ({ ...category })),
  audiences: [],
  fetchedAt: 0,
  isFromSite: false,
};

async function fetchWithTimeout(path: string): Promise<Response> {
  return fetch(`${SITE_URL}${path}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
}

/** The quoted summary and the "Who it's for" paragraph of llms.txt. */
export function extractLlmsFacts(llmsText: string): { summary?: string; audience?: string } {
  const summary = llmsText.match(/^>\s*(.+)$/m)?.[1]?.trim();
  // The paragraph under "## Who it's for", up to the next blank line or heading, joined into one line.
  const section = llmsText.split(/^##\s*/m).find((part) => /^Who it.s for/i.test(part));
  const audience = section
    ?.replace(/^Who it.s for[^\n]*\n/i, '')
    .trim()
    .split(/\n\s*\n/)[0]
    ?.replace(/\s+/g, ' ')
    .trim();
  return { summary, audience: audience || undefined };
}

async function fetchSiteFacts(): Promise<SiteFacts> {
  const [llmsResult, statsResult, servicesResult] = await Promise.allSettled([
    fetchWithTimeout('/llms.txt').then((response) => (response.ok ? response.text() : '')),
    fetchWithTimeout('/api/analytics/curation-stats').then((response) => (response.ok ? response.json() : {})),
    fetchWithTimeout('/api/services').then((response) => (response.ok ? response.json() : {})),
  ]);
  const llms = llmsResult.status === 'fulfilled' ? extractLlmsFacts(llmsResult.value) : {};
  const stats = (statsResult.status === 'fulfilled' ? statsResult.value : {}) as Record<string, unknown>;
  const services = (servicesResult.status === 'fulfilled' ? servicesResult.value : {}) as {
    categories?: { label?: string; help?: string; hidden?: boolean }[];
    audiences?: { label?: string; hint?: string }[];
    services?: { name?: string }[];
  };
  const categories = (services.categories ?? [])
    .filter((category) => category.label && !category.hidden)
    .map((category) => ({ label: category.label!, help: category.help ?? '' }));
  const isFromSite = Boolean(llms.summary || typeof stats.liveJobs === 'number' || categories.length);
  if (!isFromSite) throw new Error('englishjobsgermany.com could not be reached.');
  const readCount = (key: string) => (typeof stats[key] === 'number' ? (stats[key] as number) : undefined);
  return {
    summary: llms.summary ?? BUILT_IN_FACTS.summary,
    audience: llms.audience ?? BUILT_IN_FACTS.audience,
    liveJobs: readCount('liveJobs'),
    companies: readCount('companies'),
    adsChecked: readCount('reviewed'),
    categories: categories.length ? categories : BUILT_IN_FACTS.categories,
    audiences: (services.audiences ?? []).map((audience) => [audience.label, audience.hint].filter(Boolean).join(': ')),
    listedBusinesses: (services.services ?? []).map((service) => service.name ?? '').filter(Boolean),
    fetchedAt: Date.now(),
    isFromSite: true,
  };
}

/** Today's facts: the saved copy while fresh, else read from the site, else the last copy. */
export async function loadSiteFacts(shouldRefresh = false): Promise<SiteFacts> {
  const saved = await loadValue<SiteFacts | undefined>(STORAGE_KEYS.SITE_FACTS, undefined);
  if (!shouldRefresh && saved && Date.now() - saved.fetchedAt < FACTS_TTL_MS) return saved;
  try {
    const facts = await fetchSiteFacts();
    await saveValue(STORAGE_KEYS.SITE_FACTS, facts);
    return facts;
  } catch {
    return saved ?? BUILT_IN_FACTS;
  }
}

const formatCount = (count: number) => count.toLocaleString('en-US');

/** The facts as plain lines for the prompt (and the Settings preview). */
export function deriveAboutUs(facts: SiteFacts): string {
  const counts = [
    facts.liveJobs ? `${formatCount(facts.liveJobs)} live jobs` : '',
    facts.companies ? `from ${formatCount(facts.companies)} companies` : '',
    facts.adsChecked ? `(${formatCount(facts.adsChecked)} ads checked so far)` : '',
  ].filter(Boolean);
  return [
    `englishjobsgermany.com: ${facts.summary}`,
    `Who uses it: ${facts.audience}`,
    counts.length ? `Right now: ${counts.join(' ')}.` : '',
    facts.audiences.length ? `Situations of the people the Services page helps: ${facts.audiences.join('; ')}.` : '',
    `The site has a Services page (${SITE_URL}/services) where these people find help with the move.`,
  ]
    .filter(Boolean)
    .join('\n');
}
