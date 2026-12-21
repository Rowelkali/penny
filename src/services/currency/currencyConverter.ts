import { SUPPORTED_CURRENCIES } from '@/constants/currencies';

/**
 * Offline reference exchange rates expressed as units of currency per 1.00 USD.
 * Zero network calls are ever made — users can override the rate directly inside
 * the receipt review screen whenever a receipt uses a foreign currency.
 */
export const USD_REFERENCE_RATES: Record<string, number> = {
  USD: 1,
  PHP: 58.0,
  EUR: 0.92,
  GBP: 0.79,
  JPY: 154.0,
  SGD: 1.34,
  AUD: 1.54,
  CAD: 1.4,
  KRW: 1410.0,
  INR: 85.0,
};

export const RECEIPT_CURRENCY_CODES: readonly string[] = SUPPORTED_CURRENCIES.map((c) => c.code);

function roundRate(rate: number): number {
  if (!Number.isFinite(rate) || rate <= 0) return 1;
  if (rate >= 10) {
    return Math.round(rate * 100) / 100;
  }
  return Math.round(rate * 10000) / 10000;
}

/**
 * Returns the bundled offline reference exchange rate for converting
 * 1 unit of `fromCode` into `toCode` (e.g. `getDefaultExchangeRate('USD', 'PHP') === 58`).
 * Returns `1` when codes match or either currency is unknown.
 */
export function getDefaultExchangeRate(fromCode: string, toCode: string): number {
  const from = fromCode.trim().toUpperCase();
  const to = toCode.trim().toUpperCase();
  if (!from || !to || from === to) return 1;

  const fromRate = USD_REFERENCE_RATES[from];
  const toRate = USD_REFERENCE_RATES[to];
  if (!fromRate || !toRate || fromRate <= 0 || toRate <= 0) {
    return 1;
  }
  return roundRate(toRate / fromRate);
}

/**
 * Converts an integer minor-unit amount (Penny stores all currencies as major * 100)
 * from `fromCode` to `toCode` using either a user-provided `rateOverride` or the
 * bundled offline reference rate.
 */
export function convertMinorUnits(
  amountMinor: number,
  fromCode: string,
  toCode: string,
  rateOverride?: number
): { convertedMinor: number; rateUsed: number; isConverted: boolean } {
  const from = fromCode.trim().toUpperCase();
  const to = toCode.trim().toUpperCase();

  if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
    return { convertedMinor: 0, rateUsed: from === to ? 1 : getDefaultExchangeRate(from, to), isConverted: false };
  }

  if (!from || !to || from === to) {
    return { convertedMinor: Math.round(amountMinor), rateUsed: 1, isConverted: false };
  }

  const effectiveRate =
    rateOverride !== undefined && Number.isFinite(rateOverride) && rateOverride > 0
      ? rateOverride
      : getDefaultExchangeRate(from, to);

  const convertedMinor = Math.round(amountMinor * effectiveRate);
  return {
    convertedMinor: Number.isSafeInteger(convertedMinor) ? convertedMinor : Math.round(amountMinor),
    rateUsed: effectiveRate,
    isConverted: true,
  };
}

/**
 * Formats an exchange rate string cleanly, e.g. `1 USD = 58.00 PHP`.
 */
export function formatExchangeRateLabel(fromCode: string, toCode: string, rate: number): string {
  const from = fromCode.trim().toUpperCase();
  const to = toCode.trim().toUpperCase();
  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
  const formatted = safeRate >= 10 ? safeRate.toFixed(2) : safeRate.toFixed(4);
  return `1 ${from} = ${formatted} ${to}`;
}
