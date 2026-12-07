import { describe, expect, it } from 'vitest';
import { deriveAboutUs, extractLlmsFacts, type SiteFacts } from './siteFacts';

const LLMS_SAMPLE = `# English Jobs in Germany

> Job board for jobs in Germany that you can do in English. Every job ad is checked for German language requirements before it is listed.

## What this site does
We collect job ads daily.

## Who it's for
International candidates moving to Germany (EU Blue Card, Opportunity Card / Chancenkarte, ICT permit),
people already in Germany who don't speak German yet.

## Where
Berlin, Munich.`;

describe('extractLlmsFacts', () => {
  it('reads the summary and the "Who it\'s for" paragraph', () => {
    const facts = extractLlmsFacts(LLMS_SAMPLE);
    expect(facts.summary).toMatch(/^Job board for jobs in Germany/);
    expect(facts.audience).toBe(
      "International candidates moving to Germany (EU Blue Card, Opportunity Card / Chancenkarte, ICT permit), people already in Germany who don't speak German yet.",
    );
  });
  it('returns nothing for an unrelated page', () => {
    expect(extractLlmsFacts('<html>not found</html>')).toEqual({ summary: undefined, audience: undefined });
  });
});

describe('deriveAboutUs', () => {
  it('writes the live counts in plain words', () => {
    const facts: SiteFacts = {
      summary: 'Job board.',
      audience: 'Internationals.',
      liveJobs: 7046,
      companies: 1612,
      adsChecked: 95552,
      categories: [],
      audiences: ['Working professional: Moving for a job'],
      fetchedAt: 1,
      isFromSite: true,
    };
    const aboutUs = deriveAboutUs(facts);
    expect(aboutUs).toContain('Right now: 7,046 live jobs from 1,612 companies (95,552 ads checked so far).');
    expect(aboutUs).toContain('Working professional: Moving for a job');
  });
});
