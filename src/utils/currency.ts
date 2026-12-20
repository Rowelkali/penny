import { getCurrencyInfo } from '@/constants/currencies';

const MAX_SAFE_MINOR = 999_999_999_999; // ~10 billion major units

/**
 * Parses a human-entered decimal string (e.g. "1,234.56", "₱500", "19.99")
 * into exact integer minor units (centavos) WITHOUT floating-point drift.
 * Returns null if invalid, empty, or overly precise (> 2 decimals).
 */
export function parseAmountToMinor(
  input: string,
  options?: { allowZero?: boolean; allowNegative?: boolean }
): number | null {
  const allowZero = options?.allowZero ?? false;
  const allowNegative = options?.allowNegative ?? false;

  const trimmed = input.trim();
  if (!trimmed) return null;

  // Strip currency symbols, spaces, and thousands commas
  const cleaned = trimmed.replace(/[₱$€£¥₩₹,\s]/g, '');
  if (!cleaned) return null;

  const match = /^([+-])?(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;

  const signStr = match[1] ?? '+';
  const wholeStr = match[2] ?? '0';
  const fracStr = (match[3] ?? '').padEnd(2, '0');

  if (signStr === '-' && !allowNegative) return null;

  const whole = Number(wholeStr);
  const frac = Number(fracStr);
  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(frac)) return null;

  const magnitude = whole * 100 + frac;
  if (magnitude > MAX_SAFE_MINOR || !Number.isSafeInteger(magnitude)) return null;
  if (magnitude === 0 && !allowZero) return null;

  return signStr === '-' && magnitude !== 0 ? -magnitude : magnitude;
}

/**
 * Converts integer minor units into an editable major-unit string ("1250.50").
 */
export function minorToMajorInput(amountMinor: number): string {
  const isNegative = amountMinor < 0;
  const abs = Math.abs(Math.round(amountMinor));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const base = frac === 0 ? `${whole}` : `${whole}.${String(frac).padStart(2, '0')}`;
  return isNegative ? `-${base}` : base;
}

/**
 * Converts integer minor units into a fixed 2-decimal CSV-safe string ("1250.50").
 */
export function minorToCsvDecimal(amountMinor: number): string {
  const isNegative = amountMinor < 0;
  const abs = Math.abs(Math.round(amountMinor));
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${isNegative ? '-' : ''}${whole}.${frac}`;
}

export interface FormatCurrencyOptions {
  showDecimals?: boolean;
  hideSymbol?: boolean;
  signDisplay?: 'auto' | 'always' | 'never';
}

/**
 * Formats integer minor units with locale-aware grouping and currency symbol.
 * Never converts values across currencies.
 */
export function formatCurrency(
  amountMinor: number,
  currencyCode: string,
  locale?: string,
  options?: FormatCurrencyOptions
): string {
  const info = getCurrencyInfo(currencyCode);
  const abs = Math.abs(Math.round(amountMinor));
  const isNegative = amountMinor < 0;
  const showDecimals = options?.showDecimals ?? true;
  const decimals = showDecimals ? 2 : abs % 100 === 0 ? 0 : 2;
  const major = abs / 100;

  let formattedNumber: string;
  try {
    formattedNumber = new Intl.NumberFormat(locale || info.locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(major);
  } catch {
    formattedNumber = major.toFixed(decimals);
  }

  const symbol = options?.hideSymbol ? '' : info.symbol;
  const signDisplay = options?.signDisplay ?? 'auto';
  let prefix = '';
  if (signDisplay === 'always') {
    prefix = isNegative ? '-' : amountMinor > 0 ? '+' : '';
  } else if (signDisplay === 'auto' && isNegative) {
    prefix = '-';
  }

  return `${prefix}${symbol}${formattedNumber}`;
}

/**
 * Formats transaction amounts with explicit "+" (income) or "-" (expense).
 */
export function formatSignedCurrency(
  amountMinor: number,
  type: 'income' | 'expense',
  currencyCode: string,
  locale?: string
): string {
  const signed = type === 'income' ? Math.abs(amountMinor) : -Math.abs(amountMinor);
  return formatCurrency(signed, currencyCode, locale, { signDisplay: 'always', showDecimals: true });
}

/**
 * Formats compact chart axis values (e.g. "0", "500", "2k", "15k").
 */
export function formatCompactCurrency(
  amountMinor: number,
  currencyCode: string,
  withSymbol = false
): string {
  const absMajor = Math.abs(amountMinor) / 100;
  const sign = amountMinor < 0 ? '-' : '';
  const symbol = withSymbol ? getCurrencyInfo(currencyCode).symbol : '';

  if (absMajor >= 1_000_000) {
    const val = (absMajor / 1_000_000).toFixed(absMajor >= 10_000_000 ? 0 : 1).replace(/\.0$/, '');
    return `${sign}${symbol}${val}M`;
  }
  if (absMajor >= 1_000) {
    const val = (absMajor / 1_000).toFixed(absMajor >= 10_000 ? 0 : 1).replace(/\.0$/, '');
    return `${sign}${symbol}${val}k`;
  }
  if (absMajor === 0) return `${symbol}0`;
  return `${sign}${symbol}${Math.round(absMajor)}`;
}
