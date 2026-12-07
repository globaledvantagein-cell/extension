import { describe, expect, it } from 'vitest';
import type { Contact, ProfileSnapshot } from '../../shared/outreach.types';
import { checkBeforeWriting, checkBusiness } from './contactChecks';

const NOW = Date.UTC(2026, 11, 7, 12);
const DAY = 86_400_000;
const snapshot: ProfileSnapshot = { profileUrl: 'https://www.linkedin.com/in/jen/', personName: 'Jen Palacios', profileText: 'x'.repeat(400) };
const contact = (overrides: Partial<Contact>): Contact => ({
  id: 'linkedin.com/in/jen',
  profileUrl: '',
  personName: 'Jen Palacios',
  status: 'sent',
  draftedAt: NOW - 10 * DAY,
  followUpCount: 0,
  ...overrides,
});

describe('checkBeforeWriting', () => {
  it('refuses your own profile, hidden members and unloaded profiles', () => {
    expect(() => checkBeforeWriting({ snapshot: { ...snapshot, isOwnProfile: true }, goal: 'first', contacts: [] })).toThrow(/your own profile/);
    expect(() => checkBeforeWriting({ snapshot: { ...snapshot, personName: 'LinkedIn Member' }, goal: 'first', contacts: [] })).toThrow(/outside your network/);
    expect(() => checkBeforeWriting({ snapshot: { ...snapshot, profileText: 'short' }, goal: 'first', contacts: [] })).toThrow(/not loaded/);
  });
  it('warns about people who already replied, met, were onboarded or said no', () => {
    for (const status of ['replied', 'meeting', 'onboarded', 'notInterested'] as const)
      expect(checkBeforeWriting({ snapshot, goal: 'first', contact: contact({ status, sentAt: NOW - 3 * DAY }), contacts: [], now: NOW })).toHaveLength(1);
  });
  it('suggests a follow-up instead of a second first message, and guards follow-ups', () => {
    const sent = contact({ sentAt: NOW - 2 * DAY, firstMessage: 'Hi' });
    expect(checkBeforeWriting({ snapshot, goal: 'first', contact: sent, contacts: [], now: NOW }).join()).toMatch(/Follow-up/);
    expect(checkBeforeWriting({ snapshot, goal: 'followUp', contact: sent, contacts: [], now: NOW }).join()).toMatch(/5 to 7 days/);
    expect(() => checkBeforeWriting({ snapshot, goal: 'followUp', contacts: [], now: NOW })).toThrow(/open your chat/);
  });
  it('allows a follow-up to someone written to before the extension, from the open or pasted chat', () => {
    expect(checkBeforeWriting({ snapshot, goal: 'followUp', contacts: [], earlierConversation: 'Ashish: Hi Jen, ...', now: NOW })).toEqual([]);
  });
  it('warns when today is over the safe pace', () => {
    const contacts = Array.from({ length: 15 }, (_, index) => contact({ id: `p${index}`, sentAt: NOW - 1000 }));
    expect(checkBeforeWriting({ snapshot, goal: 'first', contacts, now: NOW }).join()).toMatch(/15 today/);
  });
});

describe('checkBusiness', () => {
  const colleague = contact({ id: 'linkedin.com/in/tom', personName: 'Tom', company: 'Settle Smart GmbH', sentAt: NOW - DAY });
  it('warns about a second person at the same business, ignoring legal forms', () => {
    const notices = checkBusiness({ profileId: 'linkedin.com/in/jen', business: 'Settle Smart', personName: 'Jen', contacts: [colleague], listedBusinesses: [] });
    expect(notices.join()).toMatch(/already wrote to Tom/);
  });
  it('notices a business that is already on the Services page', () => {
    const notices = checkBusiness({
      profileId: 'x',
      business: '',
      personName: 'Alexander von Engelhardt',
      contacts: [],
      listedBusinesses: ['Foreigners Lawyer Alexander von Engelhardt'],
    });
    expect(notices.join()).toMatch(/already on our Services page/);
  });
  it('stays quiet for unrelated businesses', () => {
    expect(checkBusiness({ profileId: 'x', business: 'Kanzlei Lipinski', personName: 'Jakub Lipinski', contacts: [colleague], listedBusinesses: ['Expat Tax'] })).toEqual([]);
  });
});
