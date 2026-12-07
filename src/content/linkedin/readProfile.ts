import { extractProfileId, isActivityPage } from '../../shared/linkedinProfileId';
import type { ProfileSnapshot } from '../../shared/outreach.types';

/**
 * READ-ONLY. The extension never clicks, scrolls, types or loads anything on LinkedIn: it only
 * reads the page as you see it, so nothing looks like a bot. LinkedIn's own requests are the
 * only ones made.
 *
 * Checked on the live site (REA + CDP, 7 Dec 2026):
 * - About, Featured, Experience load lazily as YOU scroll (empty <section> placeholders until
 *   then): we tell you to scroll, we never scroll for you,
 * - text cut with "… more" is already complete in the page: no click is needed to read it,
 * - the "Explore Premium profiles" sidebar (other people!) sits inside <main> as an <aside>,
 *   followed by LinkedIn's footer and language list: hidden from the text we read,
 * - there is no <h1>: the name is the first <h2> of the top card.
 */
const POSTS_CACHE_PREFIX = 'ejgOutreach.posts:';
const MAX_PAGE_TEXT_LENGTH = 15_000;
// Page chrome that says nothing about the person.
const NOISE_LINE_PATTERN =
  /^(message|follow|following|connect|more|pending|show all.*|see more|…see more|… more|·|\d+ (followers|connections)|\d+\+?|connections|contact info|open to|add profile section|enhance profile|resources|people also viewed|people you may know|you might like|promoted|ad options|don’t want to see this|like|comment|repost|send|request services)$/i;
const OTHER_PEOPLE_SELECTOR = 'aside, footer, [role="complementary"]';

function findMain(): HTMLElement {
  return document.querySelector<HTMLElement>('main') ?? document.body;
}

/**
 * The person's own text. The sidebar (other people), footer and language list are left out by
 * reading a copy of the page without them: the page you see is never changed.
 */
function readMainText(): string {
  const main = findMain();
  // innerText needs layout, so read the live page and subtract what the sidebar and footer add.
  const excluded = Array.from(main.querySelectorAll<HTMLElement>(OTHER_PEOPLE_SELECTOR)).map((element) => element.innerText.trim());
  let text = main.innerText;
  for (const part of excluded) if (part) text = text.replace(part, '');
  return cleanPageText(text);
}

// Reactions, counts and post chrome that repeat all over a profile and say nothing about them.
const POST_CHROME_PATTERN =
  /^(\d[\d,.]*\s*(reactions?|comments?|reposts?|followers|following|connections|impressions|views)|visible to anyone on or off linkedin|edited|• (1st|2nd|3rd\+?)|\d+[smhdwy]o? •.*|show all \d* ?(posts|experiences|educations|skills|comments)?.*|see all \d* ?\w*|\d+ (mutual connections?|other mutual connections?).*|endorsed by .*|\d+ endorsements?)$/i;
const MIN_REPEAT_LENGTH = 12;

/**
 * Code cleanup before any AI sees it: page chrome and counts out, and any line already seen
 * anywhere above (LinkedIn repeats headlines, titles and company names many times).
 */
export function cleanPageText(text: string): string {
  const seen = new Set<string>();
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line && !NOISE_LINE_PATTERN.test(line) && !POST_CHROME_PATTERN.test(line))
    .filter((line) => {
      const key = line.toLowerCase();
      if (key.length >= MIN_REPEAT_LENGTH && seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .filter((line, lineIndex, lines) => line !== lines[lineIndex - 1])
    .join('\n')
    .slice(0, MAX_PAGE_TEXT_LENGTH);
}

/** How many of LinkedIn's lazy sections are still empty (you have not scrolled to them yet). */
export function countUnloadedSections(): number {
  return Array.from(findMain().querySelectorAll<HTMLElement>('section')).filter(
    (section) => !section.closest(OTHER_PEOPLE_SELECTOR) && !section.innerText.trim(),
  ).length;
}

/** The "Contact info" box, only when you opened it yourself. Never opened for you. */
function readOpenContactInfo(): string | undefined {
  const dialog = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).find((element) => /contact info/i.test(element.innerText));
  const text = dialog?.innerText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !/^(contact info|dismiss|close)$/i.test(line))
    .join('\n')
    .slice(0, 1200);
  return text || undefined;
}

/** On their activity page, keep their posts for this tab so the profile can use them after. */
export function rememberPostsIfActivityPage(): void {
  const profileId = extractProfileId(location.href);
  if (!profileId || !isActivityPage(location.href)) return;
  try {
    sessionStorage.setItem(`${POSTS_CACHE_PREFIX}${profileId}`, readMainText());
  } catch {
    /* Storage blocked: the profile text alone still works. */
  }
}

/** Keeps the Contact info you opened, so it still counts after you close the box. */
export function rememberContactInfoIfOpen(): void {
  const profileId = extractProfileId(location.href);
  const contactInfo = profileId ? readOpenContactInfo() : undefined;
  if (!profileId || !contactInfo) return;
  try {
    sessionStorage.setItem(`ejgOutreach.contact:${profileId}`, contactInfo);
  } catch {
    /* Storage blocked: fine without it. */
  }
}

function readSessionValue(key: string): string | undefined {
  try {
    return sessionStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

export function hasRememberedPosts(profileId: string): boolean {
  return Boolean(readSessionValue(`${POSTS_CACHE_PREFIX}${profileId}`));
}

/** The name: an <h1> on older layouts, else the first heading of the top card, else the tab title. */
function readPersonName(main: HTMLElement): string {
  const heading = Array.from(main.querySelectorAll('h1, h2')).find((element) => !element.closest(OTHER_PEOPLE_SELECTOR));
  const fromPage = (heading?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const fromTitle = document.title
    .split(/\s[|–-]\s/)[0]
    .replace(/^\(\d+\)\s*/, '')
    .trim();
  // A heading like "Activity" is not a name: trust it only when the title agrees.
  return fromPage && fromTitle.toLowerCase().startsWith(fromPage.toLowerCase().split(/[ ,]/)[0]) ? fromPage : fromTitle || fromPage;
}

/** "· 1st" / "· 2nd" / "· 3rd" next to their name in the top card: whether you can chat already. */
function readConnectionDegree(main: HTMLElement): ProfileSnapshot['connectionDegree'] {
  const topCard = main.querySelector('section')?.innerText ?? main.innerText.slice(0, 600);
  const degree = topCard.match(/·\s*(1st|2nd|3rd)/)?.[1];
  return degree === '1st' || degree === '2nd' || degree === '3rd' ? degree : undefined;
}

/** Only your own profile has these editing buttons. */
const OWN_PROFILE_PATTERN = /^(add profile section|enhance profile|add section|open to)$/im;

/** Their name, profile text, posts (if you opened their activity page) and Contact info (if you opened it). */
export function readProfileSnapshot(): ProfileSnapshot | undefined {
  const profileId = extractProfileId(location.href);
  if (!profileId) return undefined;
  const isOnActivityPage = isActivityPage(location.href);
  const pageText = readMainText();
  const personName = readPersonName(findMain());
  const contactInfo = readOpenContactInfo() ?? readSessionValue(`ejgOutreach.contact:${profileId}`);
  const connectionDegree = isOnActivityPage ? undefined : readConnectionDegree(findMain());
  const isOwnProfile = !isOnActivityPage && !connectionDegree && OWN_PROFILE_PATTERN.test(findMain().innerText.slice(0, 4000));
  return {
    ...(isOwnProfile ? { isOwnProfile } : {}),
    ...(connectionDegree ? { connectionDegree } : {}),
    profileUrl: location.href,
    personName,
    profileText: isOnActivityPage ? `${personName}\n${document.title}` : pageText,
    postsText: isOnActivityPage ? pageText : readSessionValue(`${POSTS_CACHE_PREFIX}${profileId}`),
    ...(contactInfo ? { contactInfo } : {}),
  };
}
