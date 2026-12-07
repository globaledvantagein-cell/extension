const PROFILE_PATH_PATTERN = /^\/in\/([^/?#]+)/i;
const ACTIVITY_PATH_PATTERN = /^\/in\/[^/]+\/recent-activity\//i;
const LINKEDIN_HOST_PATTERN = /(^|\.)linkedin\.com$/i;

/**
 * One id per person, "linkedin.com/in/anna-schmidt", whether you are on their profile, their
 * activity page or a localised address. Undefined on any page that is not a person's profile.
 */
export function extractProfileId(pageUrl: string): string | undefined {
  try {
    const url = new URL(pageUrl);
    if (!LINKEDIN_HOST_PATTERN.test(url.hostname)) return undefined;
    const slug = url.pathname.match(PROFILE_PATH_PATTERN)?.[1];
    return slug ? `linkedin.com/in/${decodeURIComponent(slug).toLowerCase()}` : undefined;
  } catch {
    return undefined;
  }
}

/** True on someone's posts page (/in/<slug>/recent-activity/…). */
export function isActivityPage(pageUrl: string): boolean {
  try {
    return ACTIVITY_PATH_PATTERN.test(new URL(pageUrl).pathname);
  } catch {
    return false;
  }
}

export function toProfileUrl(profileId: string): string {
  return `https://www.${profileId}/`;
}
