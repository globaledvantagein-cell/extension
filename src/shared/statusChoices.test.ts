import { describe, expect, it } from 'vitest';
import type { Contact } from './outreach.types';
import { deriveStatusChoice, toContactChanges } from './statusChoices';

const person = (changes: Partial<Contact>): Contact => ({ id: 'a', profileUrl: '#', personName: 'A', status: 'sent', draftedAt: 0, sentAt: 1, followUpCount: 0, ...changes });

describe('status choices', () => {
  it('shows follow-ups as their own status', () => {
    expect(deriveStatusChoice(person({}))).toBe('sent');
    expect(deriveStatusChoice(person({ followUpCount: 1 }))).toBe('followUp1');
    expect(deriveStatusChoice(person({ followUpCount: 3 }))).toBe('followUp2');
    expect(deriveStatusChoice(person({ status: 'replied', followUpCount: 1 }))).toBe('replied');
  });
  it('marking a follow-up restarts its timer', () => {
    expect(toContactChanges('followUp1', person({}), 99)).toEqual({ status: 'sent', followUpCount: 1, sentAt: 99 });
  });
  it('choosing the same follow-up again keeps the date', () => {
    expect(toContactChanges('followUp1', person({ followUpCount: 1 }), 99)).toEqual({ status: 'sent', followUpCount: 1 });
  });
});
