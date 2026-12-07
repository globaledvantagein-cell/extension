import { describe, expect, it } from 'vitest';
import type { Contact } from '../shared/outreach.types';
import { countDueToday, deriveTodaySummary } from './reminders';

const DAY_MS = 86_400_000;
const NOW = new Date(2026, 11, 9, 9, 0).getTime();
const person = (changes: Partial<Contact>): Contact => ({ id: Math.random().toString(), profileUrl: '#', personName: 'Hiromi Kuehn', status: 'sent', draftedAt: 0, followUpCount: 0, ...changes });

describe('reminders', () => {
  const contacts = [
    person({ status: 'replied' }),
    person({ sentAt: NOW - 6 * DAY_MS }),
    person({ status: 'meeting', meetingAt: new Date(2026, 11, 9, 14, 0).getTime() }),
    person({ sentAt: NOW - DAY_MS }),
  ];
  it('counts what needs you today for the badge', () => {
    expect(countDueToday(contacts, NOW)).toBe(3);
  });
  it('writes one summary line with the meeting time', () => {
    expect(deriveTodaySummary(contacts, NOW)).toBe('1 reply to answer · 1 follow-up due · Meeting with Hiromi Kuehn today 14:00');
  });
});
