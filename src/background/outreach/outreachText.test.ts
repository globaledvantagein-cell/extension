import { describe, expect, it } from 'vitest';
import { extractJson, fitInvitationNote, humanizeText, parseDraftReply, removeChatSignOff } from './outreachText';
import { cleanResearch } from './researchBusiness';
import { pickModels } from '../ai/geminiModels';
import { classifyFailure } from '../ai/geminiErrors';
import { extractProfileId, isActivityPage } from '../../shared/linkedinProfileId';

describe('humanizeText', () => {
  it('turns dashes and exclamation marks into calm punctuation', () => {
    expect(humanizeText('Hi Anna — great to see this!')).toBe('Hi Anna, great to see this.');
    expect(humanizeText('**Bold** text -- here')).toBe('Bold text, here');
  });
  it('keeps paragraph breaks but drops extra blank lines', () => {
    expect(humanizeText('One.\n\n\n\nTwo.')).toBe('One.\n\nTwo.');
  });
});

describe('fitInvitationNote', () => {
  it('keeps short notes as one line', () => {
    expect(fitInvitationNote('Hi Anna,\nquick question.')).toBe('Hi Anna, quick question.');
  });
  it('drops middle sentences first so the ask survives, within 200 characters', () => {
    const note = `Hi Anna, you help Indian engineers with Blue Card cases. ${'Many of our users are in exactly that spot right now. '.repeat(3)}Would a short call next week work?`;
    const fitted = fitInvitationNote(note);
    expect(fitted.length).toBeLessThanOrEqual(200);
    expect(fitted.startsWith('Hi Anna')).toBe(true);
    expect(fitted.endsWith('Would a short call next week work?')).toBe(true);
  });
  it('cuts a single overlong sentence at a word', () => {
    const fitted = fitInvitationNote(`Hi Anna ${'and more words '.repeat(30)}`);
    expect(fitted.length).toBeLessThanOrEqual(201);
    expect(fitted.endsWith('.')).toBe(true);
  });
});

describe('parseDraftReply', () => {
  const chatMessage = 'Hi Anna, your post on Blue Card waiting times in Munich was useful. '.repeat(2);
  const inmailBody = 'Hello Anna, I read your note on Blue Card cases for engineers in Munich. '.repeat(2);
  it('reads a fenced JSON answer with all three versions and maps the category', () => {
    const reply =
      '```json\n' +
      JSON.stringify({ chatMessage, inmailBody, subject: 'Your Blue Card work.', category: 'immigration lawyers', isGoodFit: true, invitationNote: 'Hi' }) +
      '\n```';
    const drafts = parseDraftReply(reply);
    expect(drafts.category).toBe('Immigration lawyers');
    expect(drafts.isGoodFit).toBe(true);
    expect(drafts.chatMessage).toContain('Hi Anna');
    expect(drafts.inmailBody).toContain('Hello Anna');
    expect(drafts.subject).toBe('Your Blue Card work');
  });
  it('fills a missing version from the other one', () => {
    const drafts = parseDraftReply(JSON.stringify({ inmailBody, category: 'Tax advisers' }));
    expect(drafts.chatMessage).toBe(drafts.inmailBody);
  });
  it('treats an unknown category as not a fit', () => {
    const drafts = parseDraftReply(JSON.stringify({ chatMessage, category: 'Software', isGoodFit: true }));
    expect(drafts.category).toBe('Not a fit');
    expect(drafts.isGoodFit).toBe(false);
  });
  it('refuses an empty message', () => {
    expect(() => parseDraftReply(JSON.stringify({ chatMessage: 'Hi' }))).toThrow();
    expect(() => extractJson('no json here')).toThrow();
  });
});

describe('cleanResearch', () => {
  it('turns NOT FOUND into a readable reason, never a silent blank', () => {
    expect(cleanResearch('NOT FOUND: searched "Kanzlei Lipinski Berlin"').failure).toMatch(/found nothing.*Kanzlei Lipinski/);
    expect(cleanResearch('Business: not found\nWhat they offer: not found').failure).toMatch(/almost nothing/);
  });
  it('keeps found lines and drops citation marks', () => {
    expect(cleanResearch('Business: Expat Tax GmbH, expattax.de [1, 2]\nWho they help: expats in Berlin [3]').research).toBe(
      'Business: Expat Tax GmbH, expattax.de\nWho they help: expats in Berlin',
    );
  });
});

describe('pickModels', () => {
  const catalog = [
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-3-flash',
    'gemini-2.5-flash-image',
    'gemma-3-27b-it',
    'gemini-2.5-pro',
    'gemini-3.5-flash-lite',
    'gemini-3-flash-preview',
  ].map((id) => ({ id }));
  it('writing: Flash, then Flash-Lite, then Gemma; skips image, pro and preview models', () => {
    expect(pickModels(catalog, 'writing')).toEqual(['gemini-3-flash', 'gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemma-3-27b-it']);
  });
  it('search uses only Gemini 2.5 (Google Search grounding is free only there, never Gemma)', () => {
    expect(pickModels(catalog, 'search', 'gemma-3-27b-it')).toEqual(['gemini-2.5-flash-lite', 'gemini-2.5-flash']);
    expect(pickModels(catalog, 'search')).not.toContain('gemini-3.5-flash-lite');
  });
  it('fixes go to Flash-Lite first, keeping Flash for writing', () => {
    expect(pickModels(catalog, 'repair')[0]).toBe('gemini-3.5-flash-lite');
  });
  it('rotates inside a tier so requests spread over separate quotas', () => {
    expect(pickModels(catalog, 'writing', undefined, 1).slice(0, 2)).toEqual(['gemini-2.5-flash', 'gemini-3-flash']);
  });
});

describe('classifyFailure', () => {
  it('treats 503 "high demand" as busy, not as a dead key', () => {
    const failure = classifyFailure(503, JSON.stringify({ error: { code: 503, message: 'The model is overloaded.', status: 'UNAVAILABLE' } }));
    expect(failure.kind).toBe('busy');
  });
  it('reads per-minute and per-day 429s apart', () => {
    const perMinute = { error: { details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '37s' }] } };
    expect(classifyFailure(429, JSON.stringify(perMinute)).retryAfterMs).toBe(37_000);
    const perDay = { error: { message: 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 20, per day' } };
    expect(classifyFailure(429, JSON.stringify(perDay)).kind).toBe('dailyQuota');
  });
  it('marks a bad key as invalid', () => {
    const bad = { error: { details: [{ reason: 'API_KEY_INVALID' }], message: 'API key not valid.' } };
    expect(classifyFailure(400, JSON.stringify(bad)).kind).toBe('invalidKey');
  });
});

describe('extractProfileId', () => {
  it('gives one id per person across profile and activity pages', () => {
    expect(extractProfileId('https://www.linkedin.com/in/Anna-Schmidt/?locale=de_DE')).toBe('linkedin.com/in/anna-schmidt');
    expect(extractProfileId('https://de.linkedin.com/in/anna-schmidt/recent-activity/all/')).toBe('linkedin.com/in/anna-schmidt');
    expect(extractProfileId('https://www.linkedin.com/feed/')).toBeUndefined();
    expect(isActivityPage('https://www.linkedin.com/in/anna/recent-activity/all/')).toBe(true);
  });
});

describe('removeChatSignOff', () => {
  const body = 'Hi Hiromi, did you get a chance to fill in the listing form? Happy to set up a quick meet whenever it suits you.';
  it('removes the name on its own line', () => {
    expect(removeChatSignOff(`${body}\n\nAshish`, 'Ashish Ranjan')).toBe(body);
  });
  it('removes "Best, Ashish" and a name after the last sentence', () => {
    expect(removeChatSignOff(`${body}\n\nBest,\nAshish`, 'Ashish')).toBe(body);
    expect(removeChatSignOff(`${body} Ashish`, 'Ashish')).toBe(body);
  });
  it('keeps the name inside a sentence', () => {
    const text = 'Hi Hiromi, my colleague will talk to you before you meet Ashish';
    expect(removeChatSignOff(text, 'Ashish')).toBe(text);
  });
});
