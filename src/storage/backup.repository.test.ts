import { describe, expect, it } from 'vitest';
import type { Contact } from '../shared/outreach.types';
import { deriveSyncChunks } from './backup.repository';

const person = (index: number): Contact => ({
  id: `linkedin.com/in/p${index}`,
  profileUrl: `https://www.linkedin.com/in/p${index}/`,
  personName: `Person ${index}`,
  company: 'Some Relocation GmbH',
  role: 'Founder',
  category: 'Relocation help',
  status: 'sent',
  draftedAt: index,
  sentAt: index,
  followUpCount: 0,
  firstMessage: 'x'.repeat(900),
});

describe('deriveSyncChunks', () => {
  it('keeps every chunk under the 8 KB sync item limit and the whole under the quota', () => {
    const chunks = deriveSyncChunks(Array.from({ length: 300 }, (_, index) => person(index)));
    expect(chunks.every((chunk) => chunk.length <= 7000)).toBe(true);
    expect(chunks.join('').length).toBeLessThanOrEqual(85_000);
  });
  it('round-trips the people it keeps, newest first, first messages shortened', () => {
    const kept = JSON.parse(deriveSyncChunks([person(1), person(2)]).join('')) as Contact[];
    expect(kept.map((contact) => contact.personName)).toEqual(['Person 2', 'Person 1']);
    expect(kept[0].firstMessage?.length).toBe(300);
  });
});
