import { describe, expect, it } from 'vitest';
import type { Contact } from '../shared/outreach.types';
import { deriveNextStep } from './contactProgress';

const DAY_MS = 86_400_000;
const person = (changes: Partial<Contact>): Contact => ({ id: 'a', profileUrl: '#', personName: 'A', status: 'sent', draftedAt: 0, followUpCount: 0, ...changes });

describe('deriveNextStep', () => {
  it('asks for a follow-up after five quiet days', () => {
    expect(deriveNextStep(person({ sentAt: Date.now() - 6 * DAY_MS })).label).toBe('Follow up now');
  });
  it('counts down before that', () => {
    expect(deriveNextStep(person({ sentAt: Date.now() - 2 * DAY_MS })).label).toBe('Follow up in 3 d');
  });
  it('lets go after two follow-ups', () => {
    expect(deriveNextStep(person({ sentAt: Date.now() - 9 * DAY_MS, followUpCount: 2 })).tone).toBe('off');
  });
  it('puts replies before waiting people', () => {
    expect(deriveNextStep(person({ status: 'replied' })).rank).toBeLessThan(deriveNextStep(person({ sentAt: Date.now() })).rank);
  });
});
