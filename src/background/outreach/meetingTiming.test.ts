import { describe, expect, it } from 'vitest';
import { deriveMeetingTiming } from './meetingTiming';

// Times are given in UTC; Germany is UTC+1 in winter and UTC+2 in summer.
const at = (iso: string) => new Date(iso);

describe('deriveMeetingTiming', () => {
  it('weekday morning: today or the next working day', () => {
    expect(deriveMeetingTiming(at('2026-12-08T08:00:00Z'))).toBe('today or tomorrow'); // Tue 09:00
  });
  it('weekday afternoon: the next two working days', () => {
    expect(deriveMeetingTiming(at('2026-12-07T14:00:00Z'))).toBe('tomorrow or Wednesday'); // Mon 15:00
  });
  it('Friday afternoon and the weekend move to Monday or Tuesday', () => {
    expect(deriveMeetingTiming(at('2026-12-11T15:00:00Z'))).toBe('Monday or Tuesday'); // Fri 16:00
    expect(deriveMeetingTiming(at('2026-12-12T10:00:00Z'))).toBe('Monday or Tuesday'); // Sat
  });
  it('skips public holidays (German Unity Day, Easter Monday)', () => {
    expect(deriveMeetingTiming(at('2027-10-01T14:00:00Z'))).toBe('Monday or Tuesday'); // Fri 1 Oct 2027
    expect(deriveMeetingTiming(at('2026-10-02T14:00:00Z'))).toBe('Monday or Tuesday'); // Fri, Sat 3 Oct is a holiday anyway
    // Fri 26 Mar 2027 is Good Friday and Mon 29 Mar Easter Monday: first working days are Tue and Wed.
    expect(deriveMeetingTiming(at('2027-03-26T07:00:00Z'))).toBe('Tuesday or Wednesday');
  });
  it('around Christmas waits for January', () => {
    expect(deriveMeetingTiming(at('2026-12-22T09:00:00Z'))).toBe('in the first week of January');
  });
});
