import {
  ALL_WALLET_PRESETS,
  BANK_PRESETS,
  EWALLET_PRESETS,
  getWalletPresetByIcon,
} from '@/constants/wallets';
import {
  budgetFormSchema,
  categoryFormSchema,
  transactionFormSchema,
  walletFormSchema,
} from '@/features/validation/schemas';

describe('Form validation schemas', () => {
  test('accepts valid transaction input', () => {
    const res = transactionFormSchema.safeParse({
      type: 'expense',
      amount: '150.25',
      title: 'Coffee',
      categoryId: 'cat_food',
      walletId: 'w_1',
      transactionDate: '2026-12-20',
      notes: 'Morning latte',
    });
    expect(res.success).toBe(true);
  });

  test('rejects invalid transaction amounts and missing fields', () => {
    const base = {
      type: 'expense',
      title: 'Coffee',
      categoryId: 'cat_food',
      walletId: 'w_1',
      transactionDate: '2026-12-20',
    };
    expect(transactionFormSchema.safeParse({ ...base, amount: '' }).success).toBe(false);
    expect(transactionFormSchema.safeParse({ ...base, amount: '0' }).success).toBe(false);
    expect(transactionFormSchema.safeParse({ ...base, amount: '-50' }).success).toBe(false);
    expect(transactionFormSchema.safeParse({ ...base, amount: 'abc' }).success).toBe(false);
    expect(transactionFormSchema.safeParse({ ...base, amount: '12.345' }).success).toBe(false);
    expect(transactionFormSchema.safeParse({ ...base, amount: '50', title: '   ' }).success).toBe(false);
    expect(transactionFormSchema.safeParse({ ...base, amount: '50', transactionDate: '2026-02-30' }).success).toBe(false);
  });

  test('validates wallet, category, and budget schemas', () => {
    expect(
      walletFormSchema.safeParse({
        name: 'Cash',
        accountType: 'cash',
        openingBalance: '0',
        icon: 'banknote',
        color: '#64D891',
      }).success
    ).toBe(true);

    expect(
      categoryFormSchema.safeParse({
        name: 'Coffee',
        type: 'expense',
        icon: 'coffee',
        color: '#FFF65C',
      }).success
    ).toBe(true);

    expect(
      budgetFormSchema.safeParse({
        categoryId: 'cat_food',
        amount: '5000',
        month: 12,
        year: 2026,
      }).success
    ).toBe(true);

    expect(
      budgetFormSchema.safeParse({
        categoryId: 'cat_food',
        amount: '0',
        month: 13,
        year: 2026,
      }).success
    ).toBe(false);
  });

  test('provides unique Bank and E-Wallet presets with valid icon lookups', () => {
    const ids = new Set(ALL_WALLET_PRESETS.map((p) => p.id));
    expect(ids.size).toBe(ALL_WALLET_PRESETS.length);
    expect(BANK_PRESETS.length).toBeGreaterThanOrEqual(25);
    expect(EWALLET_PRESETS.length).toBeGreaterThanOrEqual(12);

    expect(getWalletPresetByIcon('preset:bdo')?.name).toBe('BDO');
    expect(getWalletPresetByIcon('preset:bpi')?.name).toBe('BPI');
    expect(getWalletPresetByIcon('preset:gcash')?.name).toBe('GCash');
    expect(getWalletPresetByIcon('preset:maya')?.name).toBe('Maya');
    expect(getWalletPresetByIcon('preset:paypal')?.name).toBe('PayPal');
  });
});
