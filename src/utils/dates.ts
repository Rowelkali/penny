import type { ChartRangeKey, CustomDateRange, DateFormatOption, WeekStartDay } from '@/types/models';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function toLocalDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayString(): string {
  return toLocalDateString(new Date());
}

export function parseLocalDate(dateStr: string): Date {
  const parts = dateStr.split('-').map(Number);
  const y = parts[0] ?? 2026;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function addDays(dateStr: string, days: number): string {
  const dt = parseLocalDate(dateStr);
  dt.setDate(dt.getDate() + days);
  return toLocalDateString(dt);
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function getMonthBounds(year: number, month: number): { startDate: string; endDate: string } {
  const lastDay = getDaysInMonth(year, month);
  const mm = String(month).padStart(2, '0');
  return {
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function getPreviousMonth(year: number, month: number): { year: number; month: number } {
  if (month === 1) return { year: year - 1, month: 12 };
  return { year, month: month - 1 };
}

export function getNextMonth(year: number, month: number): { year: number; month: number } {
  if (month === 12) return { year: year + 1, month: 1 };
  return { year, month: month + 1 };
}

export function getWeekStart(dateStr: string, weekStartDay: WeekStartDay = 1): string {
  const dt = parseLocalDate(dateStr);
  const dow = dt.getDay();
  const diff = (dow - weekStartDay + 7) % 7;
  dt.setDate(dt.getDate() - diff);
  return toLocalDateString(dt);
}

export function getMonthName(month: number, short = false): string {
  const idx = Math.max(0, Math.min(11, month - 1));
  return short ? (MONTH_SHORT[idx] ?? 'Jan') : (MONTH_NAMES[idx] ?? 'January');
}

export function getShortDayName(dateStr: string): string {
  const dt = parseLocalDate(dateStr);
  return DAY_SHORT[dt.getDay()] ?? 'Mon';
}

export function formatMonthYear(year: number, month: number, short = false): string {
  return `${getMonthName(month, short)} ${year}`;
}

export function formatDisplayDate(dateStr: string, format: DateFormatOption = 'MMM D, YYYY'): string {
  if (!isValidDateString(dateStr)) return dateStr;
  const parts = dateStr.split('-').map(Number);
  const y = parts[0] ?? 2026;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  const mm = String(m).padStart(2, '0');
  const dd = String(d).padStart(2, '0');

  switch (format) {
    case 'YYYY-MM-DD':
      return `${y}-${mm}-${dd}`;
    case 'MM/DD/YYYY':
      return `${mm}/${dd}/${y}`;
    case 'DD/MM/YYYY':
      return `${dd}/${mm}/${y}`;
    case 'MMM D, YYYY':
    default:
      return `${getMonthName(m, true)} ${d}, ${y}`;
  }
}

export function formatShortMonthDay(dateStr: string): string {
  if (!isValidDateString(dateStr)) return dateStr;
  const parts = dateStr.split('-').map(Number);
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  return `${getMonthName(m, true)} ${d}`;
}

export function formatRelativeGroupHeader(dateStr: string, referenceToday?: string): string {
  const today = referenceToday ?? getTodayString();
  const yesterday = addDays(today, -1);

  if (dateStr === today) {
    return `Today · ${formatShortMonthDay(dateStr)}`;
  }
  if (dateStr === yesterday) {
    return `Yesterday · ${formatShortMonthDay(dateStr)}`;
  }
  return formatDisplayDate(dateStr, 'MMM D, YYYY');
}

export function formatMonthGroupHeader(dateStr: string): string {
  if (!isValidDateString(dateStr)) return dateStr;
  const parts = dateStr.split('-').map(Number);
  const y = parts[0] ?? 2026;
  const m = parts[1] ?? 1;
  return formatMonthYear(y, m);
}

export function formatRelativeTimeAgo(isoTimestamp: string): string {
  const then = Date.parse(isoTimestamp);
  if (Number.isNaN(then)) return 'Saved locally';
  const diffSec = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (diffSec < 60) return 'Updated just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Updated ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Updated ${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Updated yesterday';
  return `Updated ${diffDays}d ago`;
}

export function getRangeBounds(
  rangeKey: ChartRangeKey,
  referenceDate: string,
  customRange?: CustomDateRange
): { startDate: string; endDate: string } {
  if (rangeKey === 'CUSTOM' && customRange && isValidDateString(customRange.startDate) && isValidDateString(customRange.endDate)) {
    return customRange.startDate <= customRange.endDate
      ? customRange
      : { startDate: customRange.endDate, endDate: customRange.startDate };
  }
  const ref = parseLocalDate(referenceDate);
  const year = ref.getFullYear();
  const month = ref.getMonth() + 1;

  switch (rangeKey) {
    case '7D':
      return { startDate: addDays(referenceDate, -6), endDate: referenceDate };
    case '1M':
      return getMonthBounds(year, month);
    case '3M': {
      let y = year;
      let m = month;
      for (let i = 0; i < 2; i++) {
        const prev = getPreviousMonth(y, m);
        y = prev.year;
        m = prev.month;
      }
      return { startDate: getMonthBounds(y, m).startDate, endDate: getMonthBounds(year, month).endDate };
    }
    case '1Y': {
      let y = year;
      let m = month;
      for (let i = 0; i < 11; i++) {
        const prev = getPreviousMonth(y, m);
        y = prev.year;
        m = prev.month;
      }
      return { startDate: getMonthBounds(y, m).startDate, endDate: getMonthBounds(year, month).endDate };
    }
    case '6M':
    default: {
      let y = year;
      let m = month;
      for (let i = 0; i < 5; i++) {
        const prev = getPreviousMonth(y, m);
        y = prev.year;
        m = prev.month;
      }
      return { startDate: getMonthBounds(y, m).startDate, endDate: getMonthBounds(year, month).endDate };
    }
  }
}

export function diffDaysInclusive(startDate: string, endDate: string): number {
  const start = parseLocalDate(startDate).getTime();
  const end = parseLocalDate(endDate).getTime();
  return Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1);
}
