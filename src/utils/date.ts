const POLISH_WEEKDAYS_SHORT = ['Ndz', 'Pon', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob'];
const POLISH_WEEKDAYS_FULL = [
  'Niedziela',
  'Poniedziałek',
  'Wtorek',
  'Środa',
  'Czwartek',
  'Piątek',
  'Sobota',
];
const POLISH_MONTHS_GENITIVE = [
  'stycznia',
  'lutego',
  'marca',
  'kwietnia',
  'maja',
  'czerwca',
  'lipca',
  'sierpnia',
  'września',
  'października',
  'listopada',
  'grudnia',
];
const POLISH_MONTHS_SHORT = [
  'sty',
  'lut',
  'mar',
  'kwi',
  'maj',
  'cze',
  'lip',
  'sie',
  'wrz',
  'paź',
  'lis',
  'gru',
];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function formatDateLocal(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map((part) => Number(part));
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function getTodayDateStr(): string {
  return formatDateLocal(new Date());
}

export function addDays(dateStr: string, days: number): string {
  const date = parseLocalDate(dateStr);
  date.setDate(date.getDate() + days);
  return formatDateLocal(date);
}

export function getDateRange(startDate: string, count: number): string[] {
  const result: string[] = [];
  for (let i = 0; i < count; i += 1) {
    result.push(addDays(startDate, i));
  }
  return result;
}

export function isSameDay(a: string, b: string): boolean {
  return a === b;
}

export function formatPolishDateHeader(dateStr: string): string {
  const today = getTodayDateStr();
  const yesterday = addDays(today, -1);
  const tomorrow = addDays(today, 1);
  const date = parseLocalDate(dateStr);
  const day = date.getDate();
  const month = POLISH_MONTHS_GENITIVE[date.getMonth()] ?? '';

  if (dateStr === today) return `Dziś, ${day} ${month}`;
  if (dateStr === yesterday) return `Wczoraj, ${day} ${month}`;
  if (dateStr === tomorrow) return `Jutro, ${day} ${month}`;
  const weekday = POLISH_WEEKDAYS_FULL[date.getDay()] ?? '';
  return `${weekday}, ${day} ${month}`;
}

export function formatPolishShortDay(dateStr: string): {
  weekday: string;
  dayNumber: string;
  monthShort: string;
} {
  const date = parseLocalDate(dateStr);
  return {
    weekday: POLISH_WEEKDAYS_SHORT[date.getDay()] ?? '',
    dayNumber: String(date.getDate()),
    monthShort: POLISH_MONTHS_SHORT[date.getMonth()] ?? '',
  };
}

export function formatPolishDateCompact(dateStr: string): string {
  const date = parseLocalDate(dateStr);
  return `${date.getDate()} ${POLISH_MONTHS_SHORT[date.getMonth()] ?? ''}`;
}

export function formatPolishWeekdayDotDate(dateStr: string): string {
  const date = parseLocalDate(dateStr);
  const weekday = POLISH_WEEKDAYS_SHORT[date.getDay()] ?? '';
  return `${weekday} ${pad2(date.getDate())}.${pad2(date.getMonth() + 1)}`;
}

export function formatPolishDateRange(startDate: string, endDate: string): string {
  if (startDate === endDate) {
    return formatPolishDateCompact(startDate);
  }
  return `${formatPolishDateCompact(startDate)} – ${formatPolishDateCompact(endDate)}`;
}

export function formatPolishTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatPolishDaysWord(count: number): string {
  const abs = Math.abs(count);
  if (abs === 1) return '1 dzień';
  return `${abs} dni`;
}

export function formatSignedNumber(value: number, unit = ''): string {
  const rounded = Math.round(value);
  const prefix = rounded > 0 ? '+' : '';
  return `${prefix}${rounded}${unit ? ` ${unit}` : ''}`;
}

export function defaultMealTimesForCount(count: number): string[] {
  const presets: Record<number, string[]> = {
    3: ['08:00', '13:30', '19:00'],
    4: ['08:00', '12:30', '16:30', '20:00'],
    5: ['07:30', '10:30', '13:30', '16:30', '19:30'],
    6: ['07:30', '10:00', '12:30', '15:30', '18:00', '20:30'],
  };
  return presets[count] ? [...presets[count]] : presets[4];
}
