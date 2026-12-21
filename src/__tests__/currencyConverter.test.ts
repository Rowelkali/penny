import {
  convertMinorUnits,
  formatExchangeRateLabel,
  getDefaultExchangeRate,
} from '@/services/currency/currencyConverter';

describe('Offline currency conversion service', () => {
  test('converts USD 54.08 to PHP accurately using bundled reference rate', () => {
    const res = convertMinorUnits(5408, 'USD', 'PHP');
    expect(res.isConverted).toBe(true);
    expect(res.rateUsed).toBe(58);
    expect(res.convertedMinor).toBe(313664); // ₱3,136.64
  });

  test('converts AUD to PHP using bundled reference rate', () => {
    const rate = getDefaultExchangeRate('AUD', 'PHP');
    expect(rate).toBeGreaterThan(30);
    const res = convertMinorUnits(5408, 'AUD', 'PHP');
    expect(res.isConverted).toBe(true);
    expect(res.convertedMinor).toBe(Math.round(5408 * rate));
  });

  test('supports user-provided custom exchange rate override', () => {
    const res = convertMinorUnits(5408, 'USD', 'PHP', 56.5);
    expect(res.isConverted).toBe(true);
    expect(res.rateUsed).toBe(56.5);
    expect(res.convertedMinor).toBe(Math.round(5408 * 56.5));
  });

  test('returns no-op for same currency', () => {
    const res = convertMinorUnits(15000, 'PHP', 'PHP');
    expect(res.isConverted).toBe(false);
    expect(res.rateUsed).toBe(1);
    expect(res.convertedMinor).toBe(15000);
  });

  test('ignores invalid override rate and falls back to reference rate', () => {
    const res = convertMinorUnits(1000, 'USD', 'PHP', -5);
    expect(res.isConverted).toBe(true);
    expect(res.rateUsed).toBe(58);
    expect(res.convertedMinor).toBe(58000);
  });

  test('formats exchange rate label cleanly', () => {
    expect(formatExchangeRateLabel('USD', 'PHP', 58)).toBe('1 USD = 58.00 PHP');
    expect(formatExchangeRateLabel('PHP', 'USD', 0.0172)).toBe('1 PHP = 0.0172 USD');
  });
});
