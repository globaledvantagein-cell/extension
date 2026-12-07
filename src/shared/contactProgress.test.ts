import { describe, expect, it } from 'vitest';
import type { Contact } from './outreach.types';
import { deriveNextStep, isToDoToday } from './contactProgress';

const DAY_MS = 86_400_000;
// Mon 9 Dec 2026, 10:00 local time.
const NOW = new Date(2026, 11, 9, 10, 0).getTime();
const person = (changes: Partial<Contact>): Contact => ({ id: 'a', profileUrl: '#', personName: 'A', status: 'sent', draftedAt: 0, followUpCount: 0, ...changes });

describe('deriveNextStep', () => {
  it('asks for a follow-up after five quiet days, with the date it fell due', () => {
    const step = deriveNextStep(person({ sentAt: NOW - 6 * DAY_MS }), NOW);
    expect(step.label).toBe('Follow-up due since yesterday');
    expect(step.action?.kind).toBe('open');
  });
  it('shows the day the follow-up is due before that', () => {
    expect(deriveNextStep(person({ sentAt: NOW - 2 * DAY_MS }), NOW).label).toBe('Follow-up Sat 12 Dec');
  });
  it('names the second follow-up', () => {
    expect(deriveNextStep(person({ sentAt: NOW - 6 * DAY_MS, followUpCount: 1 }), NOW).label).toMatch(/^Second follow-up due/);
  });
  it('lets go after two follow-ups', () => {
    expect(deriveNextStep(person({ sentAt: NOW - 9 * DAY_MS, followUpCount: 2 }), NOW).tone).toBe('off');
  });
  it('puts replies first and books the meeting in one click', () => {
    const step = deriveNextStep(person({ status: 'replied' }), NOW);
    expect(step.rank).toBe(0);
    expect(step.action).toEqual({ kind: 'status', label: 'Meeting booked', status: 'meeting' });
  });
});

describe('meetings and reminders', () => {
  it('asks for the meeting date when it is missing', () => {
    expect(deriveNextStep(person({ status: 'meeting' }), NOW).label).toBe('Meeting booked: add the date');
  });
  it('shows a meeting today at the top, with its time', () => {
    const step = deriveNextStep(person({ status: 'meeting', meetingAt: new Date(2026, 11, 9, 14, 0).getTime() }), NOW);
    expect(step.label).toBe('Meeting today 14:00');
    expect(isToDoToday(person({ status: 'meeting', meetingAt: new Date(2026, 11, 9, 14, 0).getTime() }), NOW)).toBe(true);
  });
  it('after the meeting, asks to onboard them', () => {
    expect(deriveNextStep(person({ status: 'meeting', meetingAt: NOW - 2 * DAY_MS }), NOW).action).toEqual({ kind: 'status', label: 'Onboarded', status: 'onboarded' });
  });
  it('a reminder on its day comes first and can be marked done', () => {
    const step = deriveNextStep(person({ sentAt: NOW - DAY_MS, remindAt: NOW }), NOW);
    expect(step.label).toBe('Reminder today');
    expect(step.action?.kind).toBe('clearReminder');
  });
  it('a later reminder shows while you wait', () => {
    expect(deriveNextStep(person({ sentAt: NOW - 9 * DAY_MS, followUpCount: 2, remindAt: new Date(2027, 0, 15).getTime() }), NOW).label).toBe('Reminder Fri 15 Jan');
  });
});

describe('connection invites', () => {
  it('waits for the accept, with the day it was sent', () => {
    expect(deriveNextStep(person({ status: 'invited', invitedAt: NOW - DAY_MS, sentAt: NOW - DAY_MS }), NOW).label).toBe('Waiting to accept (sent yesterday)');
  });
  it('once accepted, the first message is due today', () => {
    const step = deriveNextStep(person({ status: 'invited', invitedAt: NOW - 3 * DAY_MS, acceptedAt: NOW }), NOW);
    expect(step.label).toBe('Accepted today: send the first message');
    expect(isToDoToday(person({ status: 'invited', acceptedAt: NOW }), NOW)).toBe(true);
  });
  it('an invite open for two weeks is let go', () => {
    expect(deriveNextStep(person({ status: 'invited', invitedAt: NOW - 15 * DAY_MS }), NOW).tone).toBe('off');
  });
  it('an invite never counts as a follow-up due', () => {
    expect(deriveNextStep(person({ status: 'invited', invitedAt: NOW - 6 * DAY_MS, sentAt: NOW - 6 * DAY_MS }), NOW).label).toMatch(/^Waiting to accept/);
  });
});
