import { DEFAULT_CATEGORIES } from '@/constants/categories';
import { buildManualOcrResult } from '@/services/ai/ocrEngine';
import { checkModelDeviceCompatibility, runLocalAiReceiptExtraction } from '@/services/ai/localAiEngine';
import { computeSafeResizeDimensions } from '@/services/ai/receiptImageService';
import { mergeMultiPageOcrResults } from '@/services/ai/longReceiptService';
import { normalizeMessyOcrText, validateAndReconcileExtraction } from '@/services/ai/receiptParser';
import { parseAndValidateAiJson } from '@/services/ai/receiptSchemas';
import type { Category, Wallet } from '@/types/models';

jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
}));
jest.mock('expo-file-system', () => ({
  Directory: jest.fn(),
  File: jest.fn(),
  Paths: { document: '' },
}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA256' },
  digestStringAsync: jest.fn(),
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  manipulateAsync: jest.fn(),
}));

const TEST_CATEGORIES: Category[] = DEFAULT_CATEGORIES.map((c) => ({
  ...c,
  isDefault: true,
  isArchived: false,
  createdAt: '2026-01-01T00:00:00Z',
}));

const TEST_WALLETS: Wallet[] = [
  {
    id: 'w_cash',
    name: 'Cash Wallet',
    accountType: 'cash',
    openingBalanceMinor: 0,
    icon: 'cash-bills',
    color: '#22C55E',
    isArchived: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'w_gcash',
    name: 'GCash',
    accountType: 'ewallet',
    openingBalanceMinor: 0,
    icon: 'preset:gcash',
    color: '#007DFE',
    isArchived: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'w_bpi',
    name: 'BPI Account',
    accountType: 'bank',
    openingBalanceMinor: 0,
    icon: 'preset:bpi',
    color: '#B11116',
    isArchived: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

function analyze(
  text: string,
  opts: {
    scanMode?: 'auto' | 'expense' | 'income';
    autoSaveEnabled?: boolean;
    aiOutput?: Parameters<typeof validateAndReconcileExtraction>[0]['aiOutput'];
  } = {}
) {
  return validateAndReconcileExtraction({
    aiOutput: opts.aiOutput ?? null,
    ocr: buildManualOcrResult(text),
    scanMode: opts.scanMode ?? 'auto',
    categories: TEST_CATEGORIES,
    wallets: TEST_WALLETS,
    defaultCurrency: 'PHP',
    autoSaveEnabled: opts.autoSaveEnabled ?? false,
    existingReceipts: [],
    existingTransactions: [],
  });
}

describe('Penny AI — Receipt parsing, Philippine formats, validation & confidence gating', () => {
  test('parses Philippine supermarket receipt with VAT, cash tendered, and change correctly', () => {
    const receipt = `
SM SUPERMARKET MANILA
VAT REG TIN: 000-123-456-000
OFFICIAL RECEIPT
Date: 2026-12-20
2 x Fresh Milk 1L    95.00    190.00
Whole Wheat Bread              85.00
Subtotal                      275.00
VATable Sales                 245.54
12% VAT                        29.46
TOTAL DUE                   ₱ 275.00
Cash Tendered                 500.00
Change                        225.00
`;
    const res = analyze(receipt, { autoSaveEnabled: true });

    expect(res.merchantName).toContain('SM SUPERMARKET');
    expect(res.transactionType).toBe('expense');
    expect(res.transactionTypeUncertain).toBe(false);
    expect(res.transactionDate).toBe('2026-12-20');
    expect(res.currencyCode).toBe('PHP');
    expect(res.totalMinor).toBe(27500); // NOT 50000 tendered, NOT 22500 change!
    expect(res.tenderedMinor).toBe(50000);
    expect(res.changeMinor).toBe(22500);
    expect(res.taxMinor).toBe(2946);
    expect(res.items.length).toBe(2);
    expect(res.mathCheckPassed).toBe(true);
    expect(res.suggestedCategoryName).toBe('Food');
    expect(res.suggestedWalletId).toBe('w_cash');
    expect(res.confidence.level).toBe('high');
    expect(res.confidence.canAutoSave).toBe(true);
  });

  test('parses restaurant receipt with service charge and SC/PWD discount', () => {
    const receipt = `
Jollibee Greenbelt
Date: Dec 18, 2026
Chickenjoy Meal              250.00
Spaghetti Family Pan         350.00
Subtotal                     600.00
Service Charge                30.00
SC/PWD Discount              120.00
TOTAL DUE                  PHP 510.00
Cash                         600.00
Change                        90.00
`;
    const res = analyze(receipt);

    expect(res.transactionType).toBe('expense');
    expect(res.totalMinor).toBe(51000);
    expect(res.serviceChargeMinor).toBe(3000);
    expect(res.discountMinor).toBe(12000);
    expect(res.mathCheckPassed).toBe(true);
    expect(res.suggestedCategoryName).toBe('Food');
  });

  test('parses Meralco utility bill as expense & Bills category', () => {
    const receipt = `
MERALCO
Statement of Account
Billing Period: Nov 2026
Due Date: 12/28/2026
Total kWh: 320
Total Amount Due: ₱ 3,842.75
`;
    const res = analyze(receipt);

    expect(res.documentType).toBe('utility_bill');
    expect(res.transactionType).toBe('expense');
    expect(res.totalMinor).toBe(384275);
    expect(res.transactionDate).toBe('2026-12-28');
    expect(res.suggestedCategoryName).toBe('Bills');
  });

  test('classifies GCash payment received confirmation as income and selects GCash wallet', () => {
    const receipt = `
GCash
Payment Received
Received from: Maria Santos
Date: 2026-12-19
Amount Received: ₱ 2,500.00
Ref No. 8932049182
`;
    const res = analyze(receipt);

    expect(res.documentType).toBe('income_receipt');
    expect(res.transactionType).toBe('income');
    expect(res.transactionTypeUncertain).toBe(false);
    expect(res.totalMinor).toBe(250000);
    expect(res.paymentMethod).toBe('GCash');
    expect(res.suggestedWalletId).toBe('w_gcash');
  });

  test('classifies store Official Receipt as expense (NOT income just for saying "receipt")', () => {
    const receipt = `
Mercury Drug Makati
OFFICIAL RECEIPT
Date: 2026-12-14
Total Due: ₱ 420.00
Cash Tendered: 500.00
Change: 80.00
`;
    const res = analyze(receipt, { scanMode: 'auto' });

    expect(res.transactionType).toBe('expense');
    expect(res.suggestedCategoryName).toBe('Health');
  });

  test('flags standalone ambiguous Sales Invoice as uncertain and blocks auto-save', () => {
    const receipt = `
ACME SERVICES
SALES INVOICE
Date: 2026-12-20
TOTAL DUE: ₱ 1,500.00
`;
    const res = analyze(receipt, { scanMode: 'auto', autoSaveEnabled: true });

    expect(res.documentType).toBe('invoice');
    expect(res.transactionTypeUncertain).toBe(true);
    expect(res.confidence.canAutoSave).toBe(false);
    expect(res.warnings.some((w) => /expense or income/i.test(w))).toBe(true);

    // Explicit user override resolves ambiguity
    const forcedIncome = analyze(receipt, { scanMode: 'income', autoSaveEnabled: false });
    expect(forcedIncome.transactionType).toBe('income');
    expect(forcedIncome.transactionTypeUncertain).toBe(false);
  });

  test('warns on missing transaction date and blocks auto-save', () => {
    const receipt = `
PUREGOLD SUPERMARKET
OFFICIAL RECEIPT
TOTAL DUE: ₱ 310.00
Cash Tendered: 500.00
Change: 190.00
`;
    const res = analyze(receipt, { autoSaveEnabled: true });

    expect(res.transactionDate).toBeNull();
    expect(res.missingFields).toContain('transaction_date');
    expect(res.confidence.canAutoSave).toBe(false);
  });

  test('warns on missing merchant name', () => {
    const receipt = `
OFFICIAL RECEIPT
Date: 2026-12-20
TOTAL DUE: ₱ 199.00
`;
    const res = analyze(receipt);

    expect(res.merchantName).toBeNull();
    expect(res.missingFields).toContain('merchant');
  });

  test('detects multiple competing final totals and warns user', () => {
    const receipt = `
TEST STORE
Date: 2026-12-20
Amount Due: ₱ 350.00
Grand Total: ₱ 385.00
`;
    const res = analyze(receipt, { autoSaveEnabled: true });

    expect(res.competingTotalsMinor.length).toBe(2);
    expect(res.warnings.some((w) => /multiple possible totals/i.test(w))).toBe(true);
    expect(res.confidence.canAutoSave).toBe(false);
  });

  test('warns on line-item math mismatch without silently overwriting printed final total', () => {
    const receipt = `
LOCAL GROCERY
Date: 2026-12-20
Coffee Beans                 200.00
Fresh Eggs                   150.00
TOTAL DUE                  ₱ 500.00
Cash Tendered                500.00
Change                         0.00
`;
    const res = analyze(receipt, { autoSaveEnabled: true });

    expect(res.totalMinor).toBe(50000); // Preserves printed final total!
    expect(res.mathCheckPassed).toBe(false);
    expect(res.warnings.some((w) => /does not match/i.test(w))).toBe(true);
    expect(res.confidence.canAutoSave).toBe(false);
  });

  test('handles garbled/blurry OCR text safely with low confidence', () => {
    const res = analyze('@@@ ### %%% !! **', { autoSaveEnabled: true });

    expect(res.totalMinor).toBeNull();
    expect(res.confidence.level).toBe('low');
    expect(res.confidence.canAutoSave).toBe(false);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  test('validates AI JSON schema strictly via Zod and rejects invalid structures', () => {
    const validRaw = `\`\`\`json
{
  "document_type": "expense_receipt",
  "merchant": "Example Cafe",
  "transaction_type": "expense",
  "transaction_date": "2026-12-21",
  "currency": "PHP",
  "subtotal_minor": 15000,
  "discount_minor": 0,
  "tax_minor": 0,
  "total_minor": 15000,
  "payment_method": "cash",
  "items": [
    {
      "name": "Iced Latte",
      "quantity": 1,
      "unit_price_minor": 15000,
      "total_minor": 15000,
      "suggested_category": "Food"
    }
  ],
  "suggested_category": "Food",
  "notes": null,
  "missing_fields": [],
  "warnings": []
}
\`\`\``;
    const ok = parseAndValidateAiJson(validRaw);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.data.total_minor).toBe(15000);
      expect(ok.data.currency).toBe('PHP');
    }

    const badJson = parseAndValidateAiJson('not json at all');
    expect(badJson.ok).toBe(false);

    const negativeAmount = parseAndValidateAiJson(
      JSON.stringify({ total_minor: -500, currency: 'PHP' })
    );
    expect(negativeAmount.ok).toBe(false);
  });

  test('never auto-saves when autoSaveEnabled is false even with high confidence', () => {
    const receipt = `
SM SUPERMARKET
OFFICIAL RECEIPT
Date: 2026-12-20
Bread Loaf                     85.00
TOTAL DUE                    ₱ 85.00
Cash Tendered                 100.00
Change                         15.00
`;
    const res = analyze(receipt, { autoSaveEnabled: false });

    expect(res.confidence.level).toBe('high');
    expect(res.confidence.canAutoSave).toBe(false);
    expect(res.confidence.blockingReasons[0]).toMatch(/disabled/i);
  });

  test('falls back cleanly when local ExecuTorch AI runtime is unavailable', async () => {
    const res = await runLocalAiReceiptExtraction({
      ocrText: 'Jollibee\nDate: 2026-12-20\nTOTAL DUE ₱ 150.00',
      scanMode: 'expense',
      categories: TEST_CATEGORIES,
      preferredCurrency: 'PHP',
      activeModelId: 'qwen25-05b-instruct',
      aiEnabled: true,
    });
    expect(res.aiOutput).toBeNull();
  });

  test('extracts split-line Apple Vision receipt (CHON MANOK with TOTAL and amount on separate lines)', () => {
    const receipt = `
CHON MANOK
OFFICIAL RECEIPT
Date: Jul 8, 2026
1 Whole Roasted Chicken
TOTAL
350.00
Cash
500.00
Change
150.00
`;
    const res = analyze(receipt);

    expect(res.merchantName).toBe('CHON MANOK');
    expect(res.transactionType).toBe('expense');
    expect(res.transactionDate).toBe('2026-07-08');
    expect(res.totalMinor).toBe(35000);
    expect(res.tenderedMinor).toBe(50000);
    expect(res.changeMinor).toBe(15000);
    expect(res.suggestedCategoryName).toBe('Food');
    expect(res.suggestedWalletId).toBe('w_cash');
  });

  test('pairs stacked column-grouped OCR blocks (labels block followed by amounts block)', () => {
    const receipt = `
BALIWAG LECHON MANOK
Date: 2026-12-20
TOTAL
CASH
CHANGE
385.00
500.00
115.00
`;
    const res = analyze(receipt);

    expect(res.totalMinor).toBe(38500);
    expect(res.tenderedMinor).toBe(50000);
    expect(res.changeMinor).toBe(11500);
    expect(res.suggestedCategoryName).toBe('Food');
  });

  test('handles spaced decimal OCR tokens like "₱ 275 . 00"', () => {
    const receipt = `
LOCAL BAKERY
Date: 2026-12-20
TOTAL DUE
₱ 275 . 00
`;
    const res = analyze(receipt);

    expect(res.totalMinor).toBe(27500);
    expect(res.currencyCode).toBe('PHP');
    expect(res.suggestedCategoryName).toBe('Food');
  });

  test('falls back to largest plausible detected amount when unlabeled, with warning & auto-save blocked', () => {
    const receipt = `
CHON MANOK
Date: 2026-12-20
180.00
350.00
`;
    const res = analyze(receipt, { autoSaveEnabled: true });

    expect(res.totalMinor).toBe(35000);
    expect(res.detectedAmountsMinor).toEqual([35000, 18000]);
    expect(res.warnings.some((w) => /estimated from detected receipt amounts/i.test(w))).toBe(true);
    expect(res.confidence.canAutoSave).toBe(false);
  });

  test('detects Woolworths Australia receipt as AUD expense in Food and blocks silent auto-save for PHP user', () => {
    const receipt = `
Woolworths Metro
ABN 88 000 014 675
TAX INVOICE
Date: 2026-12-21
Woolworths Energy Drink             8.60
Chicken Tenders 750g               13.00
Beef Sausages 400g                  7.00
Noodles                             6.50
Fresh Bread                        18.98
SUBTOTAL                           54.08
TOTAL                              $54.08
GST Included                        0.00
EFTPOS                             54.08
`;
    const res = analyze(receipt, { autoSaveEnabled: true });

    expect(res.currencyCode).toBe('AUD');
    expect(res.transactionType).toBe('expense');
    expect(res.transactionTypeUncertain).toBe(false);
    expect(res.suggestedCategoryName).toBe('Food');
    expect(res.totalMinor).toBe(5408);
    expect(res.confidence.canAutoSave).toBe(false);
    expect(
      res.confidence.blockingReasons.some((r) => /differs from your app currency/i.test(r))
    ).toBe(true);
  });

  test('detects US $54.08 receipt as USD and blocks silent auto-save when app currency is PHP', () => {
    const receipt = `
FRESH MARKET NYC
Date: 2026-12-21
Milk                                6.50
Bread                               8.00
Steak                              39.58
TOTAL DUE                         $54.08
`;
    const res = analyze(receipt, { autoSaveEnabled: true });

    expect(res.currencyCode).toBe('USD');
    expect(res.totalMinor).toBe(5408);
    expect(res.transactionType).toBe('expense');
    expect(res.confidence.canAutoSave).toBe(false);
    expect(
      res.confidence.blockingReasons.some((r) => /differs from your app currency/i.test(r))
    ).toBe(true);
  });

  test('normalizes messy OCR typos (T0TAL, T O T A L, 54,08, 12O.OO, $54 08) and ignores Total Savings', () => {
    const normalized = normalizeMessyOcrText(
      'T O T A L   $54 08\nSUB-T0TAL 12O.OO\nT0TAL 54,08\nTotal Savings 4.50'
    );
    expect(normalized).toContain('TOTAL $54.08');
    expect(normalized).toContain('SUBTOTAL 120.00');
    expect(normalized).toContain('TOTAL 54.08');

    const receipt = `
MESSY GROCER
Date: 2026-12-21
Rice 5kg             12O.OO
Total Savings          4.50
T0TAL                12O.OO
`;
    const res = analyze(receipt);
    expect(res.totalMinor).toBe(12000);
    expect(res.discountMinor).toBe(450);
  });

  test('calculates missing TOTAL accurately from itemized lines minus discount plus charges & tax', () => {
    const receipt = `
CAFE BISTRO
Date: 2026-12-21
Latte                150.00
Pasta                250.00
Service Charge        40.00
Discount              50.00
Tax                   12.00
`;
    const res = analyze(receipt);
    // 150 + 250 - 50 + 40 + 12 = 402.00
    expect(res.totalMinor).toBe(40200);
    expect(res.calculatedItemsTotalMinor).toBe(40200);
    expect(res.mathCheckPassed).toBe(true);
    expect(res.totalCalculationSummary).toMatch(/Calculated from 2 receipt items/i);
  });

  test('parses multi-line supermarket Qty @ price without double-counting and calculates missing total', () => {
    const receipt = `
Woolworths Metro
ABN 88 000 014 675
Date: 2026-12-21
Woolworths Energy Drink
Qty 2 @ $4.30 each
8.60
Chicken Tenders 750g
13.00
Beef Sausages 400g
7.00
Noodles
6.50
Fresh Bread
18.98
`;
    const res = analyze(receipt);
    expect(res.currencyCode).toBe('AUD');
    expect(res.items.length).toBe(5);
    expect(res.totalMinor).toBe(5408);
    expect(res.calculatedItemsTotalMinor).toBe(5408);
    expect(res.mathCheckPassed).toBe(true);
  });

  test('reconstructs missing TOTAL from PH BIR VATable Sales + 12% VAT breakdown', () => {
    const receipt = `
HARDWARE DEPOT
VAT REG TIN: 123-456-789-000
Date: 2026-12-21
VATable Sales    892.86
12% VAT          107.14
`;
    const res = analyze(receipt);
    expect(res.totalMinor).toBe(100000);
    expect(res.totalCalculationSummary).toMatch(/VAT breakdown/i);
  });

  test('detects missing TOTAL from EFTPOS / VISA card payment line', () => {
    const receipt = `
WOOLWORTHS
ABN 88 000 014 675
Date: 2026-12-21
EFTPOS    $54.08
`;
    const res = analyze(receipt);
    expect(res.totalMinor).toBe(5408);
    expect(res.currencyCode).toBe('AUD');
    expect(res.totalCalculationSummary).toMatch(/Card|E-Wallet/i);
  });

  test('handles messy unlabeled receipts via subset-sum match or summing 3+ bare prices', () => {
    const subsetReceipt = `
CORNER STORE
8.60
13.00
7.00
6.50
18.98
54.08
`;
    const subsetRes = analyze(subsetReceipt);
    expect(subsetRes.totalMinor).toBe(5408);
    expect(subsetRes.totalCalculationSummary).toMatch(/Matched total/i);

    const sumReceipt = `
CORNER STORE
10.50
20.25
15.00
8.25
`;
    const sumRes = analyze(sumReceipt);
    expect(sumRes.totalMinor).toBe(5400);
    expect(sumRes.totalCalculationSummary).toMatch(/summing 4/i);
  });

  test('enforces OS & RAM compatibility gate to prevent Llama 3.2 1B iOS Jetsam crash', () => {
    const llamaOnIos = checkModelDeviceCompatibility('llama32-1b-spinquant', {
      platformOs: 'ios',
      deviceRamGb: 6,
    });
    expect(llamaOnIos.safe).toBe(false);
    expect(llamaOnIos.reason).toMatch(/iOS/i);

    const llamaOnLowRamAndroid = checkModelDeviceCompatibility('llama32-1b-spinquant', {
      platformOs: 'android',
      deviceRamGb: 6,
    });
    expect(llamaOnLowRamAndroid.safe).toBe(false);

    const llamaOnHighRamAndroid = checkModelDeviceCompatibility('llama32-1b-spinquant', {
      platformOs: 'android',
      deviceRamGb: 12,
    });
    expect(llamaOnHighRamAndroid.safe).toBe(true);

    expect(
      checkModelDeviceCompatibility('hammer21-05b-json', { platformOs: 'ios', deviceRamGb: 4 })
        .safe
    ).toBe(true);
    expect(
      checkModelDeviceCompatibility('qwen25-05b-instruct', { platformOs: 'ios', deviceRamGb: 4 })
        .safe
    ).toBe(true);
    expect(
      checkModelDeviceCompatibility('smollm2-135m-instruct', { platformOs: 'ios', deviceRamGb: 3 })
        .safe
    ).toBe(true);
  });

  test('pairs stacked column OCR blocks across separator lines without shifting totals', () => {
    const receipt = `
CITY MART
Date: 2026-12-22
Coffee Beans        150.00
Oat Milk            125.00
SUBTOTAL
VAT
TOTAL
CASH
CHANGE
------
245.54
29.46
275.00
500.00
225.00
`;
    const res = analyze(receipt);
    expect(res.totalMinor).toBe(27500);
    expect(res.tenderedMinor).toBe(50000);
    expect(res.changeMinor).toBe(22500);
    expect(res.taxMinor).toBe(2946);
  });

  test('classifies CASH TOTAL and TOTAL AMOUNT as explicit final totals (never tendered)', () => {
    const cashTotalReceipt = `
NEIGHBORHOOD BAKERY
Date: 2026-12-22
Ensaymada          120.00
Coffee              95.00
CASH TOTAL: ₱ 215.00
Change              85.00
`;
    expect(analyze(cashTotalReceipt).totalMinor).toBe(21500);

    const totalAmountReceipt = `
METRO PHARMACY
Date: 2026-12-22
Vitamins           450.00
TOTAL AMOUNT: ₱ 450.00
`;
    expect(analyze(totalAmountReceipt).totalMinor).toBe(45000);
  });

  test('does not sum VAT, cash, and change into a wildly inflated total when TOTAL label is missing', () => {
    const receipt = `
CORNER STORE
Date: 2026-12-22
Bread               80.00
Milk               120.00
VATable Sales      178.57
12% VAT             21.43
Cash               500.00
Change             300.00
`;
    const res = analyze(receipt);
    expect(res.totalMinor).toBe(20000);
  });

  test('ignores loyalty points and footer lines when computing line items', () => {
    const receipt = `
SUPER GROCER
Date: 2026-12-22
Rice 5kg           280.00
Cooking Oil        140.00
TOTAL DUE          420.00
Cash               500.00
Change              80.00
Loyalty Points      42.00
Rewards Balance    120.00
`;
    const res = analyze(receipt);
    expect(res.totalMinor).toBe(42000);
    expect(res.items.length).toBe(2);
    expect(res.mathCheckPassed).toBe(true);
  });

  test('parses local LLM major decimals, float minor units, and truncated JSON cleanly', () => {
    const major = parseAndValidateAiJson(
      '{"merchant":"Woolworths","total":54.08,"subtotal":49.16,"tax":4.92,"currency":"AUD"}'
    );
    expect(major.ok).toBe(true);
    if (major.ok) {
      expect(major.data.total_minor).toBe(5408);
      expect(major.data.subtotal_minor).toBe(4916);
      expect(major.data.tax_minor).toBe(492);
    }

    const floatMinor = parseAndValidateAiJson(
      '{"merchant":"Cafe","total_minor":125.50,"currency":"PHP"}'
    );
    expect(floatMinor.ok).toBe(true);
    if (floatMinor.ok) {
      expect(floatMinor.data.total_minor).toBe(12550);
    }

    const truncated = parseAndValidateAiJson(
      '{"merchant":"Store","total":275.00,"items":[{"name":"Milk","total":190.00}'
    );
    expect(truncated.ok).toBe(true);
    if (truncated.ok) {
      expect(truncated.data.total_minor).toBe(27500);
      expect(truncated.data.items.length).toBe(1);
    }
  });

  test('repairs 100x under-scaled LLM integer totals and rejects ungrounded hallucinations', () => {
    const receipt = `
GREEN CAFE
Date: 2026-12-22
Matcha Latte       150.00
Croissant          125.00
TOTAL DUE          275.00
`;
    // LLM returns integer 275 meaning ₱275.00 (off by 100x) -> auto-repaired to 27500, no false mismatch warning
    const scaled = analyze(receipt, {
      aiOutput: {
        document_type: 'expense_receipt',
        merchant: 'GREEN CAFE',
        transaction_type: 'expense',
        transaction_date: '2026-12-22',
        currency: 'PHP',
        subtotal_minor: null,
        discount_minor: null,
        tax_minor: null,
        total_minor: 275,
        payment_method: null,
        items: [],
        suggested_category: 'Food',
        notes: null,
        missing_fields: [],
        warnings: [],
      },
    });
    expect(scaled.totalMinor).toBe(27500);
    expect(scaled.warnings.some((w) => /differs from detected/i.test(w))).toBe(false);

    // LLM hallucinates 99999 which doesn't exist anywhere on receipt -> rejected in favor of real 27500
    const hallucinated = analyze(receipt, {
      aiOutput: {
        document_type: 'expense_receipt',
        merchant: 'GREEN CAFE',
        transaction_type: 'expense',
        transaction_date: '2026-12-22',
        currency: 'PHP',
        subtotal_minor: null,
        discount_minor: null,
        tax_minor: null,
        total_minor: 99999,
        payment_method: null,
        items: [],
        suggested_category: 'Food',
        notes: null,
        missing_fields: [],
        warnings: [],
      },
    });
    expect(hallucinated.totalMinor).toBe(27500);
    expect(hallucinated.warnings.some((w) => /unverified/i.test(w))).toBe(true);
  });

  test('grounded local LLM total overrides weak unlabeled fallback', () => {
    const messyReceipt = `
QUICK STOP
Date: 2026-12-22
45.00
60.00
80.00
120.00
`;
    const res = analyze(messyReceipt, {
      aiOutput: {
        document_type: 'expense_receipt',
        merchant: 'QUICK STOP',
        transaction_type: 'expense',
        transaction_date: '2026-12-22',
        currency: 'PHP',
        subtotal_minor: null,
        discount_minor: null,
        tax_minor: null,
        total_minor: 12000,
        payment_method: null,
        items: [],
        suggested_category: 'Shopping',
        notes: null,
        missing_fields: [],
        warnings: [],
      },
    });
    expect(res.totalMinor).toBe(12000);
  });

  test('fixes all 5 BIR handwritten Cash Invoice bugs deterministically and with buggy 0.5B LLM output', () => {
    const birInvoice = `
LECHON MANOK
SANDRA MASA K. LABRADOR - Prop.
VAT Reg.TIN: 148-281-194-00000
National Highway, Kalawag III, Isulan,
Sultan Kudarat, Philippines
CASH INVOICE
DATE: 12 / 12 20 26
SOLD TO: PAHATUD
Registered Name: ISULAN
Item Description/ Nature of Service
Quantity Unit Price Amount
TOTAL SALES (VAT INCLUSIVE) 223.20
Less: VAT 16.80
TOTAL AMOUNT DUE 250
BIR ATP No. 109AU20260000003734
Date Issued: 7-08-26
NR PRINTING PRESS, Tacurong City
Date of Accreditation: 1-19-2024
`;
    const detRes = analyze(birInvoice, { scanMode: 'auto' });
    expect(detRes.merchantName).toBe('LECHON MANOK');
    expect(detRes.totalMinor).toBe(25000);
    expect(detRes.transactionDate).toBe('2026-12-12');
    expect(detRes.transactionType).toBe('expense');
    expect(detRes.documentType).toBe('invoice');
    expect(detRes.suggestedCategoryName).toBe('Food');
    expect(detRes.taxMinor).toBe(1680);
    expect(detRes.items).toHaveLength(0);

    // Simulate the exact buggy 0.5B LLM output seen in real-world testing
    const validatedAi = parseAndValidateAiJson(
      JSON.stringify({
        document_type: 'income_receipt',
        merchant: 'Sultan Kudarat, Philippines',
        transaction_type: 'income',
        transaction_date: '2026-07-08',
        currency: 'PHP',
        total: 16.8,
        items: [
          { name: 'Revolbered Name', quantity: 1, total: 250 },
          { name: 'Item Description', quantity: 1, total: 250 },
          { name: 'Item Description', quantity: 1, total: 250 },
          { name: 'Item Description', quantity: 1, total: 250 },
          { name: 'Item Description', quantity: 1, total: 250 },
          { name: 'Item Description', quantity: 1, total: 250 },
          { name: 'Item Description', quantity: 1, total: 250 },
        ],
      })
    );
    expect(validatedAi.ok).toBe(true);
    if (validatedAi.ok) {
      expect(validatedAi.data.items).toHaveLength(0);
      const llmRes = analyze(birInvoice, { scanMode: 'auto', aiOutput: validatedAi.data });
      expect(llmRes.merchantName).toBe('LECHON MANOK');
      expect(llmRes.totalMinor).toBe(25000);
      expect(llmRes.transactionDate).toBe('2026-12-12');
      expect(llmRes.transactionType).toBe('expense');
      expect(llmRes.documentType).toBe('invoice');
      expect(llmRes.suggestedCategoryName).toBe('Food');
      expect(llmRes.items).toHaveLength(0);
    }
  });

  test('reads split-line bare integer TOTAL AMOUNT DUE without confusing Less: VAT', () => {
    const receipt = `
LECHON MANOK
CASH INVOICE
VAT Reg.TIN: 148-281-194-00000
DATE: 12 / 12 20 26
Less: VAT
16.80
TOTAL AMOUNT DUE
250
`;
    const res = analyze(receipt, { scanMode: 'auto' });
    expect(res.totalMinor).toBe(25000);
    expect(res.taxMinor).toBe(1680);
    expect(res.transactionType).toBe('expense');
    expect(res.transactionDate).toBe('2026-12-12');
  });

  test('ignores BIR permit footer dates when handwritten top date is missing', () => {
    const receipt = `
LOCAL BAKERY
CASH INVOICE
VAT Reg.TIN: 148-281-194-00000
TOTAL AMOUNT DUE 180
BIR ATP No. 109AU20260000003734
Date Issued: 7-08-26
Date of Accreditation: 1-19-2024
`;
    const res = analyze(receipt, {
      scanMode: 'auto',
      aiOutput: {
        document_type: 'income_receipt',
        merchant: 'Sultan Kudarat, Philippines',
        transaction_type: 'unknown',
        transaction_date: '2026-07-08',
        currency: 'PHP',
        subtotal_minor: null,
        discount_minor: null,
        tax_minor: null,
        total_minor: 18000,
        payment_method: null,
        items: [],
        suggested_category: null,
        notes: null,
        missing_fields: [],
        warnings: [],
      },
    });
    expect(res.transactionDate).toBeNull();
    expect(res.merchantName).toBe('LOCAL BAKERY');
    expect(res.totalMinor).toBe(18000);
    expect(res.documentType).toBe('invoice');
    expect(res.transactionType).toBe('expense');
  });

  test('computeSafeResizeDimensions safely handles any receipt image size and aspect ratio', () => {
    // Tiny, square, and standard images stay untouched (never upscaled)
    expect(computeSafeResizeDimensions(240, 320)).toBeNull();
    expect(computeSafeResizeDimensions(1000, 1000)).toBeNull();
    expect(computeSafeResizeDimensions(1200, 1600)).toBeNull();
    // Missing/invalid dimensions return null cleanly
    expect(computeSafeResizeDimensions(0, 0)).toBeNull();
    expect(computeSafeResizeDimensions(-10, 500)).toBeNull();

    // 48MP & 108MP phone photos downscale proportionally within 10MP & 2400px width
    const mp48 = computeSafeResizeDimensions(6000, 8000);
    expect(mp48).not.toBeNull();
    expect(mp48!.width).toBeLessThanOrEqual(2400);
    expect(mp48!.width * mp48!.height).toBeLessThanOrEqual(10_000_000);
    expect(Math.abs(mp48!.height / mp48!.width - 8000 / 6000)).toBeLessThan(0.01);

    const mp108 = computeSafeResizeDimensions(9000, 12000);
    expect(mp108).not.toBeNull();
    expect(mp108!.width).toBeLessThanOrEqual(2400);
    expect(mp108!.width * mp108!.height).toBeLessThanOrEqual(10_000_000);

    // Ultra-tall stitched receipt preserves aspect ratio within 6400px height
    const ultraTall = computeSafeResizeDimensions(1080, 9000);
    expect(ultraTall).not.toBeNull();
    expect(ultraTall!.height).toBeLessThanOrEqual(6400);
    expect(Math.abs(ultraTall!.height / ultraTall!.width - 9000 / 1080)).toBeLessThan(0.02);

    // Ultra-wide invoice downscales cleanly within 2400px width
    const ultraWide = computeSafeResizeDimensions(5000, 900);
    expect(ultraWide).not.toBeNull();
    expect(ultraWide!.width).toBeLessThanOrEqual(2400);
    expect(Math.abs(ultraWide!.width / ultraWide!.height - 5000 / 900)).toBeLessThan(0.02);
  });

  test('extracts column-grouped Apple Vision grocery items stacked above stacked prices', () => {
    const receipt = `
PUREGOLD SUPERMARKET
OFFICIAL RECEIPT
Date: 2026-12-22
Fresh Milk 1L
Whole Wheat Bread
Brown Eggs 12s
Ground Beef 500g
Cooking Oil 1L
Jasmine Rice 2kg
95.00
85.00
115.00
240.00
135.00
130.00
TOTAL DUE 800.00
Cash 1000.00
Change 200.00
`;
    const res = analyze(receipt, { scanMode: 'auto' });
    expect(res.items).toHaveLength(6);
    expect(res.items[0]?.name).toBe('Fresh Milk 1L');
    expect(res.items[0]?.totalMinor).toBe(9500);
    expect(res.items[5]?.name).toBe('Jasmine Rice 2kg');
    expect(res.items[5]?.totalMinor).toBe(13000);
    expect(res.totalMinor).toBe(80000);
    expect(res.mathCheckPassed).toBe(true);
  });

  test('strips barcodes, parses leading integer qty, and does not truncate items at CASH INVOICE', () => {
    const receipt = `
METRO GROCERY
CASH INVOICE
VAT Reg.TIN: 123-456-789-000
Date: 2026-12-22
4800016644801 LUCKY ME PANCIT CANTON 18.50
2 CHICKENJOY SOLO 250.00
4800016644999 COCA COLA 1.5L 75.00
TOTAL DUE 343.50
`;
    const res = analyze(receipt, { scanMode: 'auto' });
    expect(res.items).toHaveLength(3);
    expect(res.items[0]?.name).toBe('LUCKY ME PANCIT CANTON');
    expect(res.items[0]?.totalMinor).toBe(1850);
    expect(res.items[1]?.quantity).toBe(2);
    expect(res.items[1]?.name).toBe('CHICKENJOY SOLO');
    expect(res.items[1]?.totalMinor).toBe(25000);
    expect(res.items[2]?.name).toBe('COCA COLA 1.5L');
    expect(res.totalMinor).toBe(34350);
    expect(res.mathCheckPassed).toBe(true);
  });

  test('merges 3 overlapping long grocery receipt pages without duplicating boundary items', () => {
    const page1 = buildManualOcrResult(`
SM SUPERMARKET
OFFICIAL RECEIPT
Date: 2026-12-22
Fresh Milk 1L 95.00
Whole Wheat Bread 85.00
Brown Eggs 12s 115.00
Butter Salted 120.00
`);
    const page2 = buildManualOcrResult(`
Brown Eggs 12s 115.00
Butter Salted 120.00
Ground Beef 500g 240.00
Chicken Breast 1kg 260.00
Garlic Pack 45.00
`);
    const page3 = buildManualOcrResult(`
Chicken Breast 1kg 260.00
Garlic Pack 45.00
Cooking Oil 1L 135.00
Jasmine Rice 5kg 290.00
TOTAL DUE 1385.00
Cash 1500.00
Change 115.00
`);

    const merged = mergeMultiPageOcrResults([page1, page2, page3]);
    const res = validateAndReconcileExtraction({
      aiOutput: null,
      ocr: merged,
      scanMode: 'auto',
      categories: TEST_CATEGORIES,
      wallets: TEST_WALLETS,
      defaultCurrency: 'PHP',
      autoSaveEnabled: false,
      existingReceipts: [],
      existingTransactions: [],
    });

    expect(res.items).toHaveLength(9);
    expect(res.totalMinor).toBe(138500);
    expect(res.mathCheckPassed).toBe(true);
  });

  test('parses Riverside Market inline 4-column table receipt accurately (15 items, $128.76, Food, USD)', () => {
    const receipt = `
Riverside Market
FRESH FOOD • GREAT PRICES • LOCAL
8421 West Maple Ave
Riverton, TX 78662
(830) 555-0199
Store #0427 Reg 3 Tran #689423
09/27/2026 04:18 PM Cashier: JESS
ITEM QTY PRICE TOTAL
Good Warrior Meat Sticks 1 $6.99 $6.99
WASA Crispbread 1 $3.49 $3.49
Hellmann's Mayonnaise 1 $5.29 $5.29
Seedlip 1 $27.99 $27.99
Apothic Wine 1 $11.99 $11.99
Marca Prosecco 1 $16.99 $16.99
Dark Horse Wine 1 $10.99 $10.99
Pepsi 2 $2.49 $4.98
CESAR Wet Dog Food 3 $1.29 $3.87
TEMPTATIONS Lickable Spoons 1 $4.99 $4.99
TEMPTATIONS Lickable Puree 1 $4.99 $4.99
Clos du Bois Wine 1 $12.99 $12.99
OLIPOP Caramel Apple 1 $2.79 $2.79
Klondike Bars 1 $5.99 $5.99
Klondike Sandwiches 1 $5.99 $5.99
SUBTOTAL $118.95
TAX (8.25%) $9.81
TOTAL $128.76
DEBIT CARD $128.76
Card #: **** ***** **** 4128
Auth #: 682971
Ref #: 309482
Thank you for shopping at Riverside Market!
`;
    const res = analyze(receipt, { scanMode: 'auto', autoSaveEnabled: true });

    expect(res.merchantName).toBe('Riverside Market');
    expect(res.currencyCode).toBe('USD');
    expect(res.transactionDate).toBe('2026-09-27');
    expect(res.transactionType).toBe('expense');
    expect(res.subtotalMinor).toBe(11895);
    expect(res.taxMinor).toBe(981);
    expect(res.totalMinor).toBe(12876);
    expect(res.paymentMethod).toBe('Card');
    expect(res.suggestedCategoryName).toBe('Food');
    expect(res.items).toHaveLength(15);
    const pepsi = res.items.find((it) => it.name === 'Pepsi');
    expect(pepsi?.quantity).toBe(2);
    expect(pepsi?.unitPriceMinor).toBe(249);
    expect(pepsi?.totalMinor).toBe(498);
    const cesar = res.items.find((it) => /CESAR/i.test(it.name));
    expect(cesar?.quantity).toBe(3);
    expect(cesar?.totalMinor).toBe(387);
    // Printed items sum to $130.32 while printed subtotal is $118.95 — must keep printed $128.76 & warn honestly
    expect(res.mathCheckPassed).toBe(false);
    expect(res.confidence.level).not.toBe('high');
    expect(res.confidence.canAutoSave).toBe(false);
  });

  test('parses Riverside Market in Apple Vision column-major order and rejects hallucinated 0.5B LLM values', () => {
    const columnMajorReceipt = `
Riverside Market
FRESH FOOD • GREAT PRICES • LOCAL
8421 West Maple Ave
Riverton, TX 78662
(830) 555-0199
Store #0427
Reg 3
Tran #689423
09/27/2026 04:18 PM
Cashier: JESS
ITEM
Good Warrior Meat Sticks
WASA Crispbread
Hellmann's Mayonnaise
Seedlip
Apothic Wine
Marca Prosecco
Dark Horse Wine
Pepsi
CESAR Wet Dog Food
TEMPTATIONS Lickable Spoons
TEMPTATIONS Lickable Puree
Clos du Bois Wine
OLIPOP Caramel Apple
Klondike Bars
Klondike Sandwiches
QTY
1
1
1
1
1
1
1
2
3
1
1
1
1
1
1
PRICE
$6.99
$3.49
$5.29
$27.99
$11.99
$16.99
$10.99
$2.49
$1.29
$4.99
$4.99
$12.99
$2.79
$5.99
$5.99
TOTAL
$6.99
$3.49
$5.29
$27.99
$11.99
$16.99
$10.99
$4.98
$3.87
$4.99
$4.99
$12.99
$2.79
$5.99
$5.99
SUBTOTAL
TAX (8.25%)
TOTAL
DEBIT CARD
Card #: **** ***** **** 4128
Auth #: 682971
Ref #: 309482
$118.95
$9.81
$128.76
$128.76
Thank you for shopping at Riverside Market!
`;
    const buggyAi = parseAndValidateAiJson(
      JSON.stringify({
        document_type: 'expense_receipt',
        merchant: 'Riverside Market',
        transaction_type: 'expense',
        transaction_date: '2026-09-27',
        currency: 'USD',
        subtotal: 699,
        tax: 0.25,
        total: 699,
        payment_method: 'card',
        items: [],
      })
    );
    expect(buggyAi.ok).toBe(true);

    const res = analyze(columnMajorReceipt, {
      scanMode: 'auto',
      autoSaveEnabled: true,
      aiOutput: buggyAi.ok ? buggyAi.data : null,
    });

    expect(res.merchantName).toBe('Riverside Market');
    expect(res.currencyCode).toBe('USD');
    expect(res.transactionDate).toBe('2026-09-27');
    expect(res.subtotalMinor).toBe(11895); // NOT hallucinated 69900!
    expect(res.taxMinor).toBe(981); // NOT hallucinated 25!
    expect(res.totalMinor).toBe(12876); // NOT column-header $6.99!
    expect(res.items).toHaveLength(15);
    expect(res.suggestedCategoryName).toBe('Food');
    expect(res.confidence.level).not.toBe('high');
    expect(res.confidence.score).toBeLessThanOrEqual(72);
    expect(res.confidence.canAutoSave).toBe(false);
  });

  test('never adopts ungrounded LLM subtotal/tax/discount, guards TAX (8.25), and categorizes WHOLE FOODS as Food', () => {
    const wholeFoods = `
WHOLE FOODS
Date: 2023-09-18
SUBTOTAL
TAX (8.25)
TOTAL
$55.62
`;
    const wfRes = analyze(wholeFoods, {
      aiOutput: {
        document_type: 'expense_receipt',
        merchant: 'WHOLE FOODS',
        transaction_type: 'expense',
        transaction_date: '2023-09-18',
        currency: 'USD',
        subtotal_minor: 69900,
        discount_minor: 50000,
        tax_minor: 25,
        total_minor: 5562,
        payment_method: null,
        items: [],
        suggested_category: null,
        notes: null,
        missing_fields: [],
        warnings: [],
      },
    });
    expect(wfRes.suggestedCategoryName).toBe('Food');
    expect(wfRes.subtotalMinor).toBeNull(); // ungrounded 69900 rejected
    expect(wfRes.discountMinor).toBeNull(); // ungrounded 50000 rejected
    expect(wfRes.taxMinor).toBeNull(); // ungrounded 25 rejected, and (8.25) not read as money
    expect(wfRes.totalMinor).toBe(5562);

    // Also test stacked headers [ITEM, QTY, PRICE, TOTAL] followed by columns with consistent math -> HIGH confidence
    const consistent4Col = `
CORNER MARKET
Date: 2026-10-01
ITEM
QTY
PRICE
TOTAL
Milk
Bread
2
1
$3.00
$4.00
$6.00
$4.00
SUBTOTAL $10.00
TAX (8.25%) $0.83
TOTAL $10.83
DEBIT CARD $10.83
`;
    const cleanRes = analyze(consistent4Col, { scanMode: 'auto' });
    expect(cleanRes.items).toHaveLength(2);
    expect(cleanRes.items[0]?.quantity).toBe(2);
    expect(cleanRes.items[0]?.unitPriceMinor).toBe(300);
    expect(cleanRes.items[0]?.totalMinor).toBe(600);
    expect(cleanRes.subtotalMinor).toBe(1000);
    expect(cleanRes.taxMinor).toBe(83);
    expect(cleanRes.totalMinor).toBe(1083);
    expect(cleanRes.suggestedCategoryName).toBe('Food');
    expect(cleanRes.mathCheckPassed).toBe(true);
    expect(cleanRes.confidence.level).toBe('high');
  });
});
