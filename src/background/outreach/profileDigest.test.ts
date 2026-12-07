import { describe, expect, it } from 'vitest';
import { cleanPageText } from '../../content/linkedin/readProfile';
import { buildDigestPrompt, formatDigest, parseDigest } from './profileDigest';

describe('parseDigest', () => {
  it('reads the fact sheet and keeps lists short and clean', () => {
    const reply = JSON.stringify({
      personName: 'Jakub Lipinski',
      currentRole: 'Radca prawny',
      business: 'Kanzlei LIPINSKI',
      services: ['Polish-German legal advice', '', 'Company formation in Germany', 7],
      languages: ['Polish', 'German'],
      specificDetails: ['Sworn translator for Berlin courts (about)'],
      isServiceProvider: true,
    });
    const digest = parseDigest(reply, 'Fallback Name');
    expect(digest.services).toEqual(['Polish-German legal advice', 'Company formation in Germany']);
    expect(digest.personName).toBe('Jakub Lipinski');
    expect(digest.website).toBe('');
    expect(formatDigest(digest)).toContain('Services they offer: Polish-German legal advice; Company formation in Germany');
    expect(formatDigest(digest)).not.toContain('Website:');
  });
  it('falls back to the page name', () => {
    expect(parseDigest('{"services": []}', 'Anna Schmidt').personName).toBe('Anna Schmidt');
  });
  it('sends the contact info and posts along', () => {
    const prompt = buildDigestPrompt({ profileUrl: 'x', personName: 'A', profileText: 'text', contactInfo: 'kanzlei.de', postsText: 'post' });
    expect(prompt).toContain('Contact info:\nkanzlei.de');
    expect(prompt).toContain('post');
  });
});

describe('cleanPageText', () => {
  it('drops LinkedIn chrome, counts and lines repeated anywhere on the page', () => {
    const page = [
      'Jakub Lipinski, LL.M.',
      'Radca prawny in Berlin for Polish companies',
      '14,223 followers',
      '6 reactions',
      'Like',
      'Comment',
      'Visible to anyone on or off LinkedIn',
      'About',
      'Radca prawny in Berlin for Polish companies',
      'Show all 12 posts',
      'Sworn translator for Berlin courts',
    ].join('\n');
    expect(cleanPageText(page)).toBe(
      ['Jakub Lipinski, LL.M.', 'Radca prawny in Berlin for Polish companies', 'About', 'Sworn translator for Berlin courts'].join('\n'),
    );
  });
});
