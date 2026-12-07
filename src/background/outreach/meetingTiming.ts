/**
 * When to suggest the meeting, worked out from the date and time in Germany (never guessed by
 * the AI): as soon as is polite, skipping weekends and the holidays every German state shares.
 * "Today" only on a weekday morning; Friday afternoon and weekends move to Monday or Tuesday;
 * late December waits for January.
 */
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LATEST_HOUR_FOR_TODAY = 12;
// Public holidays in all of Germany on fixed dates (MM-DD). Easter-based ones are computed below.
const FIXED_HOLIDAYS = ['01-01', '05-01', '10-03', '12-25', '12-26'];

export type MeetingKind = 'online' | 'call' | 'inPerson';

export const MEETING_PHRASES: Record<MeetingKind, string> = {
  online: 'a short online meeting (15 minutes on Google Meet or Zoom)',
  call: 'a short phone call (15 minutes)',
  inPerson: 'a coffee in person (if you are in the same city), or a short online meeting',
};

interface BerlinDate {
  year: number;
  month: number;
  day: number;
  weekday: number;
  hour: number;
}

function readBerlinDate(now: Date): BerlinDate {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    hourCycle: 'h23',
    weekday: 'short',
  }).formatToParts(now);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return {
    year: Number(read('year')),
    month: Number(read('month')),
    day: Number(read('day')),
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(read('weekday')),
    hour: Number(read('hour')),
  };
}

/** Easter Sunday (Gregorian, anonymous algorithm), as a UTC date. */
function deriveEasterSunday(year: number): Date {
  const golden = year % 19;
  const century = Math.floor(year / 100);
  const yearInCentury = year % 100;
  const leapCorrection = (19 * golden + century - Math.floor(century / 4) - Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3) + 15) % 30;
  const weekdayCorrection = (32 + 2 * (century % 4) + 2 * Math.floor(yearInCentury / 4) - leapCorrection - (yearInCentury % 4)) % 7;
  const offset = Math.floor((golden + 11 * leapCorrection + 22 * weekdayCorrection) / 451);
  const month = Math.floor((leapCorrection + weekdayCorrection - 7 * offset + 114) / 31);
  const day = ((leapCorrection + weekdayCorrection - 7 * offset + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

const DAY_MS = 86_400_000;
const toKey = (date: Date) => `${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;

/** Good Friday, Easter Monday, Ascension and Whit Monday are holidays in every state. */
function isGermanHoliday(date: Date): boolean {
  if (FIXED_HOLIDAYS.includes(toKey(date))) return true;
  const easter = deriveEasterSunday(date.getUTCFullYear()).getTime();
  return [-2, 1, 39, 50].some((offsetDays) => easter + offsetDays * DAY_MS === date.getTime());
}

const isWorkingDay = (date: Date) => date.getUTCDay() !== 0 && date.getUTCDay() !== 6 && !isGermanHoliday(date);

/** The next working days after a date, as UTC dates. */
function nextWorkingDays(start: Date, count: number): Date[] {
  const days: Date[] = [];
  let cursor = new Date(start.getTime() + DAY_MS);
  while (days.length < count) {
    if (isWorkingDay(cursor)) days.push(cursor);
    cursor = new Date(cursor.getTime() + DAY_MS);
  }
  return days;
}

/** e.g. "today or tomorrow", "tomorrow or Wednesday", "Monday or Tuesday", "in the first week of January". */
export function deriveMeetingTiming(now = new Date()): string {
  const berlin = readBerlinDate(now);
  const today = new Date(Date.UTC(berlin.year, berlin.month - 1, berlin.day));
  if ((berlin.month === 12 && berlin.day >= 21) || (berlin.month === 1 && berlin.day <= 2)) return 'in the first week of January';
  const canDoToday = isWorkingDay(today) && berlin.hour < LATEST_HOUR_FOR_TODAY;
  const [firstDay, secondDay] = nextWorkingDays(today, 2);
  const isTomorrow = (date: Date) => date.getTime() - today.getTime() === DAY_MS;
  const name = (date: Date) => (isTomorrow(date) ? 'tomorrow' : WEEKDAY_NAMES[date.getUTCDay()]);
  return canDoToday ? `today or ${name(firstDay)}` : `${name(firstDay)} or ${name(secondDay)}`;
}

/** "Monday, 7 December 2026, 14:00 in Germany": so the model never invents the day. */
export function describeBerlinNow(now = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(now);
}
