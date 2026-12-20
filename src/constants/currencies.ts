export interface CurrencyInfo {
  code: string;
  symbol: string;
  name: string;
  locale: string;
  minorUnitDigits: number;
}

export const DEFAULT_CURRENCY_CODE = 'PHP';
export const DEFAULT_LOCALE = 'en-PH';

export const SUPPORTED_CURRENCIES: readonly CurrencyInfo[] = [
  { code: 'PHP', symbol: '₱', name: 'Philippine Peso', locale: 'en-PH', minorUnitDigits: 2 },
  { code: 'USD', symbol: '$', name: 'US Dollar', locale: 'en-US', minorUnitDigits: 2 },
  { code: 'EUR', symbol: '€', name: 'Euro', locale: 'de-DE', minorUnitDigits: 2 },
  { code: 'GBP', symbol: '£', name: 'British Pound', locale: 'en-GB', minorUnitDigits: 2 },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', locale: 'ja-JP', minorUnitDigits: 2 },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', locale: 'en-SG', minorUnitDigits: 2 },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', locale: 'en-AU', minorUnitDigits: 2 },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', locale: 'en-CA', minorUnitDigits: 2 },
  { code: 'KRW', symbol: '₩', name: 'South Korean Won', locale: 'ko-KR', minorUnitDigits: 2 },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', locale: 'en-IN', minorUnitDigits: 2 },
] as const;

export function getCurrencyInfo(code: string): CurrencyInfo {
  return (
    SUPPORTED_CURRENCIES.find((c) => c.code === code) ?? {
      code: 'PHP',
      symbol: '₱',
      name: 'Philippine Peso',
      locale: 'en-PH',
      minorUnitDigits: 2,
    }
  );
}
