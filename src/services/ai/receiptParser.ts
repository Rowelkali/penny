import { SUPPORTED_CURRENCIES } from '@/constants/currencies';
import type {
  Category,
  DuplicateDetectionResult,
  OcrResult,
  ReceiptAiOutput,
  ReceiptAnalysisResult,
  ReceiptDocumentType,
  ReceiptLineItemDraft,
  ReceiptRecord,
  ScanMode,
  Transaction,
  TransactionType,
  Wallet,
} from '@/types/models';
import { isValidDateString } from '@/utils/dates';
import { assessReceiptConfidence } from './confidenceEngine';
import { detectDuplicateReceipt } from './duplicateDetection';

const SUPPORTED_CURRENCY_CODES = new Set(SUPPORTED_CURRENCIES.map((c) => c.code.toUpperCase()));

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function toMinorUnits(raw: string): number | null {
  let clean = raw.trim().replace(/[₱$€£¥\s]/g, '').replace(/^(?:PHP|Php|USD|EUR|GBP|JPY|SGD|AUD|CAD|P)\s*/i, '');
  // Handle European comma decimals vs standard comma thousands
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})$/.test(clean)) {
    clean = clean.replace(/\./g, '').replace(',', '.');
  } else {
    clean = clean.replace(/,/g, '');
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(clean)) return null;
  const num = Number(clean);
  if (!Number.isFinite(num) || num < 0) return null;
  const minor = Math.round(num * 100);
  return Number.isSafeInteger(minor) ? minor : null;
}

function extractMoneyValues(line: string, opts: { allowBareIntegerCurrency?: boolean } = {}): number[] {
  const results: number[] = [];
  // Normalize OCR spaces around decimal dots ("350 . 00" -> "350.00")
  const normalized = line.replace(/(\d)\s*\.\s*(\d{2})(?!\d)/g, '$1.$2');
  const regex = opts.allowBareIntegerCurrency
    ? /(?:₱|PHP|Php|\$|€|£|¥|\bP(?=\s*\d))?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})|\d+\.\d{2})|(?:₱|PHP|Php|\$|€|£|¥|\bP\s*)(\d{1,3}(?:,\d{3})+|\d{2,7})\b/g
    : /(?:₱|PHP|Php|\$|€|£|¥|\bP(?=\s*\d))?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})|\d+\.\d{2})/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(normalized)) !== null) {
    // Skip percentages like "12.00%"
    const after = normalized.slice(match.index + match[0].length).trimStart();
    if (after.startsWith('%')) continue;
    const rawNum = match[1] ?? match[2] ?? '';
    const val = toMinorUnits(rawNum);
    if (val !== null) results.push(val);
  }
  return results;
}

/**
 * Returns the minor-unit amount if the entire line is purely a monetary value
 * (with optional leading currency symbol, minus sign, or trailing VAT marker like 'V'/'T').
 */
function parsePureMoneyLine(line: string): number | null {
  const normalized = line
    .trim()
    .replace(/(\d)\s*\.\s*(\d{2})(?!\d)/g, '$1.$2')
    .replace(/\s+[VTEXvt*#]$/g, '')
    .trim();
  const match =
    /^[\-\u2212(]?\s*(?:₱|PHP|Php|\$|€|£|¥|P)?\s*(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})\)?$/.exec(
      normalized
    );
  if (match && match[1]) {
    return toMinorUnits(match[1]);
  }
  // Allow currency-prefixed integer line like "₱ 350" or "PHP 500"
  const intMatch = /^(?:₱|PHP|Php|\$|€|£|¥|P)\s*(\d{1,3}(?:,\d{3})+|\d{2,7})$/.exec(normalized);
  if (intMatch && intMatch[1]) {
    return toMinorUnits(intMatch[1]);
  }
  return null;
}

function isCurrencyOnlyLine(line: string): boolean {
  return /^(?:₱|PHP|Php|\$|€|£|¥|P)$/i.test(line.trim());
}

type SummaryFieldKind =
  | 'vatable_sales'
  | 'vat_exempt'
  | 'zero_rated'
  | 'change'
  | 'tendered'
  | 'discount'
  | 'service_charge'
  | 'tax'
  | 'subtotal'
  | 'cash_bare'
  | 'total_high'
  | 'total_mid'
  | 'total_low'
  | 'amount_hint';

function classifySummaryLabel(lower: string): SummaryFieldKind | null {
  if (/\bvatable\s+sales\b/.test(lower)) return 'vatable_sales';
  if (/\bvat\s+exempt/.test(lower)) return 'vat_exempt';
  if (/\bzero[-\s]?rated\b/.test(lower)) return 'zero_rated';
  if (/\b(?:change|sukli)\b/.test(lower) && !/\bservice\s+charge\b/.test(lower)) return 'change';
  if (/\b(?:cash\s+tendered|amount\s+tendered|tendered)\b/.test(lower)) return 'tendered';
  if (/\b(?:sc\/pwd\s+disc|senior\s+citizen\s+disc|pwd\s+disc|less\s*:?\s*disc|discount|disc\.?)\b/.test(lower)) {
    return 'discount';
  }
  if (/\b(?:service\s+charge|s\.?c\.?)\b/.test(lower) && !/\bdiscount\b/.test(lower)) {
    return 'service_charge';
  }
  if (/\b(?:vat\s+amount|12%\s*vat|output\s+vat|sales\s+tax|incl\.?\s*gst|gst\s+included|gst|tax\s*:?)\b/.test(lower)) return 'tax';
  if (/\b(?:sub\s*total|subtotal)\b/.test(lower)) return 'subtotal';
  if (/^cash\b/.test(lower)) return 'cash_bare';
  if (/\b(?:grand\s+total|total\s+amount\s+due|total\s+due|amount\s+due|balance\s+due|net\s+total|current\s+amount\s+due)\b/.test(lower)) {
    return 'total_high';
  }
  if (/\b(?:total\s+sales|amount\s+received|total\s+received|you\s+received|total\s+paid|amount\s+paid|bill\s+amount|current\s+charges)\b/.test(lower)) {
    return 'total_mid';
  }
  if (/(?:^|\s)total\b/.test(lower) && !/\b(?:qty|items?|count|lines?)\b/.test(lower)) {
    return 'total_low';
  }
  if (/\b(?:amount|payment\s+amount)\b/.test(lower)) return 'amount_hint';
  return null;
}

function extractCurrency(text: string, fallbackCurrency: string): { code: string; recognized: boolean } {
  if (/₱|\bPHP\b|\bPhp\b|Philippine\s+Peso|\bP\s*\d{1,3}(?:,\d{3})*\.\d{2}/i.test(text)) {
    return { code: 'PHP', recognized: true };
  }
  const hasDollar = /\$/.test(text);
  // Check specific regional dollar currencies before falling back to USD
  if (
    /\bAUD\b|\bA\$|\bAU\$/i.test(text) ||
    (hasDollar && /\b(?:ABN\s*\d|Woolworths|Coles|Aldi|Bunnings|EFTPOS|GST\s+Incl|Incl\.?\s*GST|NSW|VIC|QLD|ACT)\b/i.test(text))
  ) {
    return { code: 'AUD', recognized: true };
  }
  if (
    /\bSGD\b|\bS\$|\bSG\$/i.test(text) ||
    (hasDollar && /\b(?:FairPrice|NTUC|Cold\s+Storage|NETS)\b/i.test(text))
  ) {
    return { code: 'SGD', recognized: true };
  }
  if (
    /\bCAD\b|\bC\$|\bCA\$/i.test(text) ||
    (hasDollar && /\b(?:Loblaws|Tim\s+Hortons|Shoppers\s+Drug\s+Mart|HST)\b/i.test(text))
  ) {
    return { code: 'CAD', recognized: true };
  }
  if (/\bUSD\b|\bUS\$|\$\s*\d{1,3}(?:,\d{3})*\.\d{2}/i.test(text)) {
    return { code: 'USD', recognized: true };
  }
  if (/\bEUR\b|€/i.test(text)) {
    return { code: 'EUR', recognized: true };
  }
  if (/\bGBP\b|£/i.test(text)) {
    return { code: 'GBP', recognized: true };
  }
  if (/\bJPY\b|¥/i.test(text)) {
    return { code: 'JPY', recognized: true };
  }
  if (/\bKRW\b|₩/i.test(text)) {
    return { code: 'KRW', recognized: true };
  }
  if (/\bINR\b|₹/i.test(text)) {
    return { code: 'INR', recognized: true };
  }
  // Check common Philippine receipt markers even without explicit symbol
  if (/\b(?:VATable\s+Sales|VAT\s+Exempt|SC\/PWD|BIR|TIN\s*:?\s*\d{3}-\d{3}-\d{3}|GCash|Maya|Meralco|Maynilad|SM\s+Supermarket|Jollibee|Puregold)\b/i.test(text)) {
    return { code: 'PHP', recognized: true };
  }
  return { code: fallbackCurrency.toUpperCase(), recognized: false };
}

function formatDateYmd(year: number, month: number, day: number): string | null {
  const fullYear = year < 100 ? (year >= 70 ? 1900 + year : 2000 + year) : year;
  if (fullYear < 1990 || fullYear > 2100) return null;
  const candidate = `${String(fullYear).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isValidDateString(candidate) ? candidate : null;
}

export function parseReceiptDate(text: string): string | null {
  // 1. ISO YYYY-MM-DD or YYYY/MM/DD
  const iso = /\b((?:19|20)\d{2})[\/\-](\d{1,2})[\/\-](\d{1,2})\b/.exec(text);
  if (iso) {
    const parsed = formatDateYmd(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    if (parsed) return parsed;
  }

  // 2. Named month: "Dec 21, 2026" or "21 December 2026"
  const named1 = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{2,4})\b/i.exec(text);
  if (named1) {
    const m = MONTH_MAP[(named1[1] ?? '').toLowerCase()];
    if (m) {
      const parsed = formatDateYmd(Number(named1[3]), m, Number(named1[2]));
      if (parsed) return parsed;
    }
  }

  const named2 = /\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?\s+(\d{2,4})\b/i.exec(text);
  if (named2) {
    const m = MONTH_MAP[(named2[2] ?? '').toLowerCase()];
    if (m) {
      const parsed = formatDateYmd(Number(named2[3]), m, Number(named2[1]));
      if (parsed) return parsed;
    }
  }

  // 3. Numeric MM/DD/YYYY or DD/MM/YYYY (Philippines predominantly uses MM/DD/YYYY)
  const numeric = /\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\b/.exec(text);
  if (numeric) {
    const a = Number(numeric[1]);
    const b = Number(numeric[2]);
    const y = Number(numeric[3]);
    if (a > 12 && b <= 12) {
      return formatDateYmd(y, b, a);
    }
    return formatDateYmd(y, a, b);
  }

  return null;
}

function isBoilerplateLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 2) return true;
  if (/^[\-*=_#.:/\\|\s]+$/.test(trimmed)) return true;
  if (
    /^(?:official\s+receipt|sales\s+invoice|tax\s+invoice|acknowledg?ement\s+receipt|payment\s+confirmation|transaction\s+receipt|receipt|invoice|vat\s+reg|non[-\s]?vat|tin\b|min\b|ptu\b|sn\b|s\/n|pos\b|terminal|tel\b|phone|mobile|www\.|http|email|date\b|time\b|cashier|staff|server|table|or\s*#?|si\s*#?|ref\s*#?|reference|thank\s+you|this\s+serves\s+as|bir\s+permit|serial\s+no|accred)/i.test(
      trimmed
    )
  ) {
    return true;
  }
  // Mostly digits/punctuation (phones, TINs, dates, invoice numbers)
  const letters = (trimmed.match(/[a-zA-Z]/g) ?? []).length;
  if (letters < 2) return true;
  return false;
}

function cleanMerchantName(raw: string): string {
  return raw
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\-*#.\s]+|[\-*#.\s]+$/g, '')
    .slice(0, 80)
    .trim();
}

export function extractMerchantName(lines: string[]): string | null {
  // Check explicit "Paid to / Merchant / Store / Biller / From" labels first
  for (const line of lines) {
    const labeled = /^(?:merchant|store|biller|vendor|paid\s+to|sent\s+to|received\s+from|from)\s*[:\-]\s*(.+)$/i.exec(line);
    if (labeled && labeled[1]) {
      const cleaned = cleanMerchantName(labeled[1]);
      if (cleaned.length >= 2 && !isBoilerplateLine(cleaned)) return cleaned;
    }
  }

  // Otherwise inspect the first 6 lines for the header business name
  for (const line of lines.slice(0, 6)) {
    if (isBoilerplateLine(line)) continue;
    // Skip street address-like lines (e.g., "123 Ayala Ave., Brgy. San Lorenzo")
    if (/^(?:\d{1,5}[A-Z]?\s+|\b(?:unit|flr|floor|suite|lot|blk)\b)/i.test(line)) {
      continue;
    }
    if (/\b(?:brgy\.?|barangay|street|st\.|ave\.?|avenue|blvd\.?|boulevard|highway|hwy|road|rd\.)\b/i.test(line)) {
      continue;
    }
    if (extractMoneyValues(line).length > 0 && line.length < 20) continue;
    const cleaned = cleanMerchantName(line);
    if (cleaned.length >= 2) return cleaned;
  }
  return null;
}

function extractPaymentMethod(text: string): string | null {
  if (/\bgcash\b/i.test(text)) return 'GCash';
  if (/\b(?:maya|paymaya)\b/i.test(text)) return 'Maya';
  if (/\bgrabpay\b/i.test(text)) return 'GrabPay';
  if (/\bshopeepay\b/i.test(text)) return 'ShopeePay';
  if (/\binstapay\b/i.test(text)) return 'InstaPay';
  if (/\bpesonet\b/i.test(text)) return 'PESONet';
  if (/\b(?:visa|mastercard|credit\s+card|debit\s+card|card\s+payment|amex|eftpos|apple\s+pay|google\s+pay|paywave|contactless)\b/i.test(text)) return 'Card';
  if (/\b(?:bank\s+transfer|online\s+transfer|bdo|bpi|unionbank|metrobank|landbank|gotyme|seabank)\b/i.test(text)) {
    return 'Bank Transfer';
  }
  if (/\bcash(?:\s+tendered)?\b/i.test(text)) return 'Cash';
  return null;
}

const INCOME_STRONG_PATTERNS = [
  /\bpayment\s+received\b/i,
  /\byou\s+received\b/i,
  /\bamount\s+received\b/i,
  /\bfunds\s+received\b/i,
  /\breceived\s+from\b/i,
  /\bcredited\s+to\s+your\b/i,
  /\btransfer\s+received\b/i,
  /\bsalary\b/i,
  /\bpayroll\b/i,
  /\bpayout\b/i,
  /\bcommission\s+paid\b/i,
  /\bdividend\b/i,
  /\brefund\s+received\b/i,
  /\bcashback\s+received\b/i,
  /\bcustomer\s+payment\b/i,
];

const EXPENSE_STRONG_PATTERNS = [
  /\bvatable\s+sales\b/i,
  /\bvat\s+exempt\s+sales\b/i,
  /\bcash\s+tendered\b/i,
  /\bamount\s+tendered\b/i,
  /\bchange\b/i,
  /\bsukli\b/i,
  /\bservice\s+charge\b/i,
  /\btable\s*#?\s*\d+/i,
  /\bcashier\b/i,
  /\bpos\b/i,
  /\bsc\/pwd\b/i,
  /\bsenior\s+citizen\b/i,
  /\bstatement\s+of\s+account\b/i,
  /\bbill\s+amount\b/i,
  /\bcurrent\s+charges\b/i,
  /\bmeralco\b/i,
  /\bmaynilad\b/i,
  /\bmanila\s+water\b/i,
  /\bpldt\b/i,
  /\bglobe\b/i,
  /\bsmart\b/i,
  /\bsupermarket\b/i,
  /\bgrocery\b/i,
  /\brestaurant\b/i,
  /\bpharmacy\b/i,
  /\bdrugstore\b/i,
  /\byou\s+paid\b/i,
  /\bsuccessfully\s+paid\b/i,
  /\bsent\s+to\b/i,
  /\bwoolworths\b/i,
  /\bcoles\b/i,
  /\baldi\b/i,
  /\bwalmart\b/i,
  /\btarget\b/i,
  /\bcostco\b/i,
  /\beftpos\b/i,
  /\bgst\b/i,
  /\bsub\s*total\b/i,
  /\btotal\s+for\s+\d+\s+items?\b/i,
];

export function classifyDocumentAndType(
  text: string,
  scanMode: ScanMode
): { documentType: ReceiptDocumentType; transactionType: TransactionType; uncertain: boolean } {
  const isUtility = /\b(?:meralco|maynilad|manila\s+water|pldt|converge|electric\s+bill|water\s+bill|internet\s+bill|statement\s+of\s+account|kwh|meter\s+no|billing\s+period|current\s+charges|due\s+date)\b/i.test(text);
  const isSalesInvoice = /\b(?:sales\s+invoice|tax\s+invoice|commercial\s+invoice)\b/i.test(text);
  const isPaymentConfirm = /\b(?:payment\s+received|you\s+received|transfer\s+received|funds\s+received|successfully\s+paid|express\s+send|ref(?:erence)?\s*(?:no|#))\b/i.test(text);

  const incomeHits = INCOME_STRONG_PATTERNS.reduce((n, re) => n + (re.test(text) ? 1 : 0), 0);
  const expenseHits = EXPENSE_STRONG_PATTERNS.reduce((n, re) => n + (re.test(text) ? 1 : 0), 0);

  let documentType: ReceiptDocumentType = 'unknown';
  if (isUtility) documentType = 'utility_bill';
  else if (incomeHits > 0 && expenseHits === 0) documentType = 'income_receipt';
  else if (isPaymentConfirm && incomeHits === 0) documentType = 'payment_confirmation';
  else if (isSalesInvoice) documentType = 'invoice';
  else if (expenseHits > 0 || /\bofficial\s+receipt\b/i.test(text)) documentType = 'expense_receipt';

  // User explicitly selected Expense or Income mode
  if (scanMode === 'expense') {
    return {
      documentType: documentType === 'unknown' ? 'expense_receipt' : documentType,
      transactionType: 'expense',
      uncertain: false,
    };
  }
  if (scanMode === 'income') {
    return {
      documentType: documentType === 'unknown' ? 'income_receipt' : documentType,
      transactionType: 'income',
      uncertain: false,
    };
  }

  // Auto Detect mode
  if (incomeHits > 0 && expenseHits === 0) {
    return {
      documentType: documentType === 'unknown' ? 'income_receipt' : documentType,
      transactionType: 'income',
      uncertain: false,
    };
  }

  if (expenseHits > 0 || isUtility) {
    return {
      documentType: documentType === 'unknown' ? 'expense_receipt' : documentType,
      transactionType: 'expense',
      uncertain: false,
    };
  }

  // Ambiguous standalone Sales Invoice / bare document with no clear payer/payee cues
  if (isSalesInvoice || documentType === 'unknown') {
    return {
      documentType: isSalesInvoice ? 'invoice' : 'unknown',
      transactionType: 'expense',
      uncertain: true,
    };
  }

  // Default store Official Receipt with no income signals -> expense
  return {
    documentType: 'expense_receipt',
    transactionType: 'expense',
    uncertain: false,
  };
}

const CATEGORY_KEYWORDS: { categoryNames: string[]; patterns: RegExp[] }[] = [
  {
    categoryNames: ['Food', 'Dining', 'Groceries'],
    patterns: [
      /\b(?:jollibee|mcdonald|kfc|chowking|mang\s+inasal|inasal|starbucks|coffee|cafe|bakery|bakeshop|restaurant|diner|ramen|pizza|burger|milk\s*tea|boba|zagu|supermarket|hypermarket|grocery|puregold|sm\s+markets|robinsons\s+supermarket|savemore|waltermart|landmark|allday|dali|osave|s&r|landers|alfamart|7-?eleven|ministop|uncle\s+john|manok|lechon|chon|chooks|baliwag|andok|sr\.?\s*pedro|silog|tapsi|pares|lugaw|kainan|karinderya|carinderia|eatery|grill|ihaw|bbq|kitchen|bistro|canteen|samgyup|goldilocks|red\s+ribbon|pan\s+de\s+manila|max'?s|shakey|greenwich|yellow\s+cab|bonchon|tokyo\s+tokyo|dunkin|krispy|donut|potato\s+corner|sisig|shawarma|woolworths|coles|aldi|walmart|costco|kroger|tesco|fairprice|cold\s+storage|fresh\s+market|sausage|noodle|energy\s+drink|bread|milk|chicken|beef)\b/i,
    ],
  },
  {
    categoryNames: ['Transport', 'Transportation', 'Travel'],
    patterns: [
      /\b(?:grab|angkas|joyride|move\s*it|shell|petron|caltex|seaoil|cleanfuel|phoenix|fuel|gasoline|diesel|parking|toll|autosweep|easytrip|mrt|lrt|bus|airline|cebu\s+pacific|philippine\s+airlines|uber|lyft|taxi)\b/i,
    ],
  },
  {
    categoryNames: ['Bills', 'Utilities'],
    patterns: [
      /\b(?:meralco|maynilad|manila\s+water|pldt|globe\s+telecom|smart\s+comm|converge|dito|electric\s+bill|water\s+bill|internet\s+bill|statement\s+of\s+account|kwh|utility|netflix|spotify|icloud|postpaid)\b/i,
    ],
  },
  {
    categoryNames: ['Health', 'Medical', 'Pharmacy'],
    patterns: [
      /\b(?:mercury\s+drug|watsons|southstar|rose\s+pharmacy|tgp|hospital|clinic|dental|lab(?:oratory)?|diagnostic|doctor|medical|pharmacy|drugstore|medicine|vitamin|health)\b/i,
    ],
  },
  {
    categoryNames: ['Education', 'Tuition'],
    patterns: [
      /\b(?:tuition|university|college|school|bookstore|national\s+book\s*store|fully\s+booked|udemy|coursera|seminar|textbook|enrollment)\b/i,
    ],
  },
  {
    categoryNames: ['Rent', 'Housing'],
    patterns: [
      /\b(?:rent|lease|landlord|condo\s+dues|hoa\s+dues|association\s+dues|dormitory|apartment)\b/i,
    ],
  },
  {
    categoryNames: ['Entertainment'],
    patterns: [
      /\b(?:cinema|movie|imax|concert|ticketnet|steam|playstation|nintendo|karaoke|arcade|bowling|resort)\b/i,
    ],
  },
  {
    categoryNames: ['Shopping'],
    patterns: [
      /\b(?:uniqlo|h&m|zara|nike|adidas|shopee|lazada|tiktok\s+shop|ikea|ace\s+hardware|handyman|sm\s+store|department\s+store|mall|miniso|daiso|decathlon|apple\s+store|power\s+mac)\b/i,
    ],
  },
  {
    categoryNames: ['Salary'],
    patterns: [/\b(?:salary|payroll|wages|compensation|payslip|13th\s+month)\b/i],
  },
  {
    categoryNames: ['Freelance', 'Business'],
    patterns: [/\b(?:freelance|client\s+payment|project\s+fee|retainer|consulting|sales\s+revenue|payout|commission)\b/i],
  },
];

export function matchCategory(
  hintOrText: string,
  txType: TransactionType,
  categories: Category[]
): Category | null {
  const pool = categories.filter((c) => c.type === txType && !c.isArchived);
  if (pool.length === 0) return null;

  // 1. Direct category name match
  const lowerHint = hintOrText.toLowerCase();
  const exact = pool.find((c) => c.name.toLowerCase() === lowerHint.trim());
  if (exact) return exact;

  // 2. Keyword matching
  for (const rule of CATEGORY_KEYWORDS) {
    if (rule.patterns.some((re) => re.test(hintOrText))) {
      for (const candidateName of rule.categoryNames) {
        const hit = pool.find((c) => c.name.toLowerCase() === candidateName.toLowerCase());
        if (hit) return hit;
      }
      const partial = pool.find((c) =>
        rule.categoryNames.some((n) => c.name.toLowerCase().includes(n.toLowerCase()))
      );
      if (partial) return partial;
    }
  }

  // 3. Fallback to "Other" / "Other Income"
  const other = pool.find((c) => c.name.toLowerCase().includes('other'));
  return other ?? pool[0] ?? null;
}

function matchWallet(paymentMethod: string | null, wallets: Wallet[]): Wallet | null {
  const active = wallets.filter((w) => !w.isArchived);
  if (active.length === 0) return null;
  if (!paymentMethod) return active[0] ?? null;

  const lower = paymentMethod.toLowerCase();
  const byName = active.find((w) => w.name.toLowerCase().includes(lower));
  if (byName) return byName;

  if (['gcash', 'maya', 'grabpay', 'shopeepay'].some((k) => lower.includes(k))) {
    return active.find((w) => w.accountType === 'ewallet') ?? active[0] ?? null;
  }
  if (['card', 'bank', 'instapay', 'pesonet'].some((k) => lower.includes(k))) {
    return active.find((w) => w.accountType === 'bank') ?? active[0] ?? null;
  }
  if (lower.includes('cash')) {
    return active.find((w) => w.accountType === 'cash') ?? active[0] ?? null;
  }
  return active[0] ?? null;
}

const SKIP_ITEM_LINE =
  /\b(?:sub\s*total|subtotal|grand\s+total|total\s+due|amount\s+due|total\s+amount|amount\s+paid|total\s+sales|net\s+total|balance\s+due|current\s+charges|total\s*[:\s]|vatable|vat\s+exempt|vat\s+amount|12%\s*vat|zero[-\s]?rated|output\s+vat|discount|sc\/pwd|senior\s+citizen|service\s+charge|delivery\s+fee|cash\b|tendered|change\b|sukli|card\s+payment|gcash|maya|visa|mastercard|qty\s+item|description|tin\b|date\b|time\b|ref\b|or\s*#)\b/i;

function extractLineItems(lines: string[], categories: Category[]): ReceiptLineItemDraft[] {
  const items: ReceiptLineItemDraft[] = [];

  for (const line of lines) {
    if (SKIP_ITEM_LINE.test(line)) continue;
    const amounts = extractMoneyValues(line);
    if (amounts.length === 0) continue;

    // Pattern A: "2 x Coffee Latte 150.00" or "2x Burger 120.00 240.00"
    const qtyPrefix = /^(\d+(?:\.\d+)?)\s*[xX@]\s+(.+?)\s+(?:₱|PHP|Php|\$|€|£)?\s*(\d{1,3}(?:,\d{3})*\.\d{2})(?:\s+(?:₱|PHP|Php|\$|€|£)?\s*(\d{1,3}(?:,\d{3})*\.\d{2}))?\s*$/.exec(line);
    if (qtyPrefix) {
      const qty = Number(qtyPrefix[1]) || 1;
      const name = (qtyPrefix[2] ?? '').trim();
      const firstVal = toMinorUnits(qtyPrefix[3] ?? '');
      const secondVal = qtyPrefix[4] ? toMinorUnits(qtyPrefix[4]) : null;
      if (name.length >= 2 && firstVal !== null && firstVal > 0) {
        const totalMinor = secondVal ?? firstVal;
        const unitPriceMinor = secondVal !== null ? firstVal : Math.round(totalMinor / qty);
        const cat = matchCategory(name, 'expense', categories);
        items.push({
          name: name.slice(0, 80),
          quantity: qty,
          unitPriceMinor,
          totalMinor,
          suggestedCategory: cat?.name ?? null,
          categoryId: cat?.id ?? null,
        });
        continue;
      }
    }

    // Pattern B: "Item Name    125.00"
    const simple = /^(.+?)\s+(?:₱|PHP|Php|\$|€|£)?\s*(\d{1,3}(?:,\d{3})*\.\d{2})\s*[A-Z]?\s*$/.exec(line);
    if (simple) {
      const name = (simple[1] ?? '').trim().replace(/\.+$/, '');
      const totalMinor = toMinorUnits(simple[2] ?? '');
      if (name.length >= 2 && /[a-zA-Z]/.test(name) && totalMinor !== null && totalMinor > 0) {
        const cat = matchCategory(name, 'expense', categories);
        items.push({
          name: name.slice(0, 80),
          quantity: 1,
          unitPriceMinor: totalMinor,
          totalMinor,
          suggestedCategory: cat?.name ?? null,
          categoryId: cat?.id ?? null,
        });
      }
    }
  }

  return items;
}

export interface ParsedReceiptFields {
  documentType: ReceiptDocumentType;
  merchantName: string | null;
  transactionType: TransactionType;
  transactionTypeUncertain: boolean;
  transactionDate: string | null;
  currencyCode: string;
  currencyRecognized: boolean;
  subtotalMinor: number | null;
  discountMinor: number | null;
  serviceChargeMinor: number | null;
  taxMinor: number | null;
  totalMinor: number | null;
  tenderedMinor: number | null;
  changeMinor: number | null;
  paymentMethod: string | null;
  items: ReceiptLineItemDraft[];
  competingTotalsMinor: number[];
  detectedAmountsMinor: number[];
  vatInclusiveHint: boolean;
  mathCheckPassed: boolean | null;
  warnings: string[];
  missingFields: string[];
}

/**
 * Deterministic Philippine & international receipt parser.
 * Carefully separates total due vs subtotal vs tax vs discount vs cash tendered vs change.
 */
export function parseReceiptTextDeterministic(
  ocrText: string,
  scanMode: ScanMode,
  categories: Category[],
  fallbackCurrency = 'PHP'
): ParsedReceiptFields {
  const lines = ocrText
    .split(/\r?\n/)
    .map((l) => l.replace(/\u00A0/g, ' ').replace(/[ \t]+/g, ' ').trim())
    .filter((l) => l.length > 0);

  const warnings: string[] = [];
  const missingFields: string[] = [];

  const { code: currencyCode, recognized: currencyRecognized } = extractCurrency(
    ocrText,
    fallbackCurrency
  );
  const { documentType, transactionType, uncertain: transactionTypeUncertain } =
    classifyDocumentAndType(ocrText, scanMode);
  const merchantName = extractMerchantName(lines);
  const transactionDate = parseReceiptDate(ocrText);
  const paymentMethod = extractPaymentMethod(ocrText);

  let subtotalMinor: number | null = null;
  let discountMinor: number | null = null;
  let serviceChargeMinor: number | null = null;
  let taxMinor: number | null = null;
  let tenderedMinor: number | null = null;
  let changeMinor: number | null = null;
  const totalCandidates: { value: number; priority: number }[] = [];

  let vatInclusiveHint = false;
  let vatableSalesMinor: number | null = null;
  let vatExemptMinor: number | null = null;

  const applySummaryValue = (kind: SummaryFieldKind, val: number | null) => {
    switch (kind) {
      case 'vatable_sales':
        vatInclusiveHint = true;
        if (val !== null) vatableSalesMinor = val;
        break;
      case 'vat_exempt':
        vatInclusiveHint = true;
        if (val !== null) vatExemptMinor = val;
        break;
      case 'zero_rated':
        vatInclusiveHint = true;
        break;
      case 'change':
        if (val !== null) changeMinor = val;
        break;
      case 'tendered':
      case 'cash_bare':
        if (val !== null) tenderedMinor = val;
        break;
      case 'discount':
        if (val !== null) discountMinor = (discountMinor ?? 0) + val;
        break;
      case 'service_charge':
        if (val !== null) serviceChargeMinor = val;
        break;
      case 'tax':
        if (val !== null) taxMinor = val;
        break;
      case 'subtotal':
        if (val !== null) subtotalMinor = val;
        break;
      case 'total_high':
        if (val !== null && val > 0) totalCandidates.push({ value: val, priority: 100 });
        break;
      case 'total_mid':
        if (val !== null && val > 0) totalCandidates.push({ value: val, priority: 90 });
        break;
      case 'total_low':
        if (val !== null && val > 0) totalCandidates.push({ value: val, priority: 80 });
        break;
      case 'amount_hint':
        if (val !== null && val > 0) totalCandidates.push({ value: val, priority: 70 });
        break;
    }
  };

  // Track lines already paired by column-block or adjacent lookahead/lookbehind
  const consumedLabelLines = new Set<number>();
  const consumedAmountLines = new Set<number>();

  // Pass 1: Column-grouped OCR blocks (Apple Vision & ML Kit frequently output
  // stacked label lines [TOTAL, CASH, CHANGE] followed by stacked amounts [385.00, 500.00, 115.00]).
  for (let i = 0; i < lines.length; i += 1) {
    if (consumedLabelLines.has(i)) continue;
    const labelBlock: { lineIdx: number; kind: SummaryFieldKind }[] = [];
    let j = i;
    while (j < lines.length) {
      const candidateLine = lines[j] ?? '';
      const hasInlineMoney =
        extractMoneyValues(candidateLine, { allowBareIntegerCurrency: true }).length > 0;
      const kind = !hasInlineMoney ? classifySummaryLabel(candidateLine.toLowerCase()) : null;
      if (kind && candidateLine.length <= 36) {
        labelBlock.push({ lineIdx: j, kind });
        j += 1;
      } else {
        break;
      }
    }

    if (labelBlock.length >= 2) {
      const valueBlock: { lineIdx: number; val: number }[] = [];
      let k = j;
      while (k < lines.length && valueBlock.length < labelBlock.length) {
        const valLine = lines[k] ?? '';
        if (isCurrencyOnlyLine(valLine)) {
          k += 1;
          continue;
        }
        const pure = parsePureMoneyLine(valLine);
        if (pure !== null && !consumedAmountLines.has(k)) {
          valueBlock.push({ lineIdx: k, val: pure });
          k += 1;
        } else {
          break;
        }
      }

      if (valueBlock.length === labelBlock.length) {
        for (let idx = 0; idx < labelBlock.length; idx += 1) {
          const lbl = labelBlock[idx]!;
          const amt = valueBlock[idx]!;
          applySummaryValue(lbl.kind, amt.val);
          consumedLabelLines.add(lbl.lineIdx);
          consumedAmountLines.add(amt.lineIdx);
        }
        i = k - 1;
      }
    }
  }

  // Pass 2: Standard inline lines + adjacent split-line lookahead / lookbehind
  for (let i = 0; i < lines.length; i += 1) {
    if (consumedLabelLines.has(i) || consumedAmountLines.has(i)) continue;
    const line = lines[i] ?? '';
    const lower = line.toLowerCase();
    const kind = classifySummaryLabel(lower);
    if (!kind) continue;

    const allowIntCurrency =
      kind === 'total_high' ||
      kind === 'total_mid' ||
      kind === 'total_low' ||
      kind === 'cash_bare' ||
      kind === 'tendered' ||
      kind === 'change';
    const amounts = extractMoneyValues(line, { allowBareIntegerCurrency: allowIntCurrency });
    let val = amounts.length > 0 ? (amounts[amounts.length - 1] ?? null) : null;

    if (val === null) {
      // Lookahead 1 (or 2 if next line is only currency symbol like "₱" / "PHP")
      let nextIdx = i + 1;
      if (nextIdx < lines.length && isCurrencyOnlyLine(lines[nextIdx] ?? '')) {
        nextIdx += 1;
      }
      if (nextIdx < lines.length && !consumedAmountLines.has(nextIdx)) {
        const nextVal = parsePureMoneyLine(lines[nextIdx] ?? '');
        if (nextVal !== null) {
          val = nextVal;
          consumedAmountLines.add(nextIdx);
        }
      }
      // Lookbehind 1 if nothing found ahead
      if (val === null && i - 1 >= 0 && !consumedAmountLines.has(i - 1)) {
        const prevVal = parsePureMoneyLine(lines[i - 1] ?? '');
        if (prevVal !== null) {
          val = prevVal;
          consumedAmountLines.add(i - 1);
        }
      }
    }

    applySummaryValue(kind, val);
  }

  // Collect all plausible standalone receipt monetary amounts for quick-select chips & fallback
  const plausibleSet = new Set<number>();
  for (const line of lines) {
    if (/\b(?:tin|tel|phone|mobile|min|ptu|sn|s\/n|serial|or\s*#|si\s*#|ref(?:erence)?\s*(?:no|#)|receipt\s*no|invoice\s*no|date|time|bir|permit|accred)\b/i.test(line)) {
      continue;
    }
    const vals = extractMoneyValues(line, { allowBareIntegerCurrency: false });
    for (const v of vals) {
      if (v >= 100 && v <= 100_000_000) {
        plausibleSet.add(v);
      }
    }
  }
  const detectedAmountsMinor = Array.from(plausibleSet).sort((a, b) => b - a).slice(0, 8);

  // Sort candidates by priority desc
  totalCandidates.sort((a, b) => b.priority - a.priority);
  const topPriority = totalCandidates[0]?.priority ?? 0;
  const distinctTopTotals = Array.from(
    new Set(totalCandidates.filter((c) => c.priority >= topPriority - 10).map((c) => c.value))
  );

  let totalMinor: number | null = totalCandidates[0]?.value ?? null;
  let totalEstimatedFallback = false;

  // Handle "Total Due" vs "Cash Tendered - Change" sanity check
  if (totalMinor === null && tenderedMinor !== null && changeMinor !== null && tenderedMinor > changeMinor) {
    totalMinor = tenderedMinor - changeMinor;
    warnings.push('Total was inferred from Cash Tendered minus Change. Please verify.');
  }

  // Smart fallback: when no labeled total was found, suggest largest plausible detected amount
  if (totalMinor === null && detectedAmountsMinor.length > 0) {
    totalMinor = detectedAmountsMinor[0] ?? null;
    totalEstimatedFallback = true;
    warnings.push(
      'Total was estimated from detected receipt amounts — please verify before saving.'
    );
  }

  if (distinctTopTotals.length > 1) {
    warnings.push(
      `Multiple possible totals detected (${distinctTopTotals.map((v) => (v / 100).toFixed(2)).join(', ')}). Please confirm the final total.`
    );
  }

  // If subtotal is printed AND explicit VAT is printed alongside vatableSales, check if VAT is inclusive
  if (vatableSalesMinor !== null && taxMinor !== null && totalMinor !== null) {
    const sumIncl = vatableSalesMinor + taxMinor + (vatExemptMinor ?? 0) - (discountMinor ?? 0);
    if (Math.abs(sumIncl - totalMinor) <= 5) {
      vatInclusiveHint = true;
    }
  }

  // Extract itemized lines
  const items = extractLineItems(lines, categories);

  // Mathematical consistency check when line items are present
  let mathCheckPassed: boolean | null = null;
  if (items.length > 0 && totalMinor !== null) {
    const itemSum = items.reduce((s, item) => s + item.totalMinor, 0);
    const disc = discountMinor ?? 0;
    const svc = serviceChargeMinor ?? 0;
    const tax = taxMinor ?? 0;

    // Two valid presentations:
    // (a) VAT-inclusive (standard PH): items - discount + serviceCharge ≈ total
    const expectedInclusive = itemSum - disc + svc;
    // (b) VAT-exclusive: items - discount + serviceCharge + tax ≈ total
    const expectedExclusive = itemSum - disc + svc + tax;

    if (
      Math.abs(expectedInclusive - totalMinor) <= 5 ||
      (!vatInclusiveHint && Math.abs(expectedExclusive - totalMinor) <= 5) ||
      Math.abs(expectedExclusive - totalMinor) <= 5
    ) {
      mathCheckPassed = true;
    } else {
      mathCheckPassed = false;
      warnings.push(
        `Line items total (${(itemSum / 100).toFixed(2)}) does not match the printed final total (${(totalMinor / 100).toFixed(2)}) after tax/discount/charges. Please verify.`
      );
    }
  } else if (subtotalMinor !== null && totalMinor !== null) {
    const disc = discountMinor ?? 0;
    const svc = serviceChargeMinor ?? 0;
    const tax = taxMinor ?? 0;
    const expectedIncl = subtotalMinor - disc + svc;
    const expectedExcl = subtotalMinor - disc + svc + tax;
    if (Math.abs(expectedIncl - totalMinor) <= 5 || Math.abs(expectedExcl - totalMinor) <= 5) {
      mathCheckPassed = true;
    } else if (disc === 0 && svc === 0 && tax === 0 && subtotalMinor !== totalMinor) {
      mathCheckPassed = false;
      warnings.push('Subtotal differs from the printed final total. Please double-check the amount.');
    }
  }

  // Flag missing & ambiguous fields
  if (!merchantName) missingFields.push('merchant');
  if (totalMinor === null || totalMinor <= 0) {
    missingFields.push('total');
    warnings.push('Could not identify a clear final total on this document.');
  } else if (totalEstimatedFallback) {
    missingFields.push('total');
  }
  if (!transactionDate) {
    missingFields.push('transaction_date');
    warnings.push('Transaction date was not found on this document. Please select the correct date.');
  }
  if (!currencyRecognized) {
    warnings.push(`Currency symbol not found; defaulting to ${currencyCode}. Please confirm.`);
  }
  if (scanMode === 'auto' && transactionTypeUncertain) {
    warnings.push('Could not reliably determine whether this is an Expense or Income. Please verify transaction type.');
  }

  return {
    documentType,
    merchantName,
    transactionType,
    transactionTypeUncertain,
    transactionDate,
    currencyCode,
    currencyRecognized,
    subtotalMinor,
    discountMinor,
    serviceChargeMinor,
    taxMinor,
    totalMinor,
    tenderedMinor,
    changeMinor,
    paymentMethod,
    items,
    competingTotalsMinor: distinctTopTotals,
    detectedAmountsMinor,
    vatInclusiveHint,
    mathCheckPassed,
    warnings,
    missingFields,
  };
}

export interface ReconcileParams {
  aiOutput: ReceiptAiOutput | null;
  ocr: OcrResult;
  scanMode: ScanMode;
  categories: Category[];
  wallets: Wallet[];
  defaultCurrency: string;
  autoSaveEnabled: boolean;
  existingReceipts: ReceiptRecord[];
  existingTransactions: Transaction[];
  imageHash?: string | null;
  excludeReceiptId?: string | null;
}

/**
 * Reconciles optional local LLM JSON output with the deterministic receipt validator.
 * Financial totals, change/tendered separation, duplicate checks, and confidence
 * gating are ALWAYS verified deterministically.
 */
export function validateAndReconcileExtraction(params: ReconcileParams): ReceiptAnalysisResult {
  const {
    aiOutput,
    ocr,
    scanMode,
    categories,
    wallets,
    defaultCurrency,
    autoSaveEnabled,
    existingReceipts,
    existingTransactions,
    imageHash,
    excludeReceiptId,
  } = params;

  const det = parseReceiptTextDeterministic(ocr.text, scanMode, categories, defaultCurrency);
  const warnings = [...ocr.warnings, ...det.warnings];
  const missingFields = new Set(det.missingFields);

  let documentType = det.documentType;
  let merchantName = det.merchantName;
  let transactionType = det.transactionType;
  let transactionTypeUncertain = det.transactionTypeUncertain;
  let transactionDate = det.transactionDate;
  let currencyCode = det.currencyCode;
  let currencyRecognized = det.currencyRecognized;
  let subtotalMinor = det.subtotalMinor;
  let discountMinor = det.discountMinor;
  const serviceChargeMinor = det.serviceChargeMinor;
  let taxMinor = det.taxMinor;
  let totalMinor = det.totalMinor;
  let paymentMethod = det.paymentMethod;
  let items = det.items;
  let notes: string | null = null;
  let extractionEngine: 'executorch_llm' | 'deterministic_parser' = 'deterministic_parser';

  if (aiOutput) {
    extractionEngine = 'executorch_llm';
    if (aiOutput.document_type !== 'unknown') documentType = aiOutput.document_type;
    if (aiOutput.merchant && !merchantName) merchantName = aiOutput.merchant;
    if (aiOutput.transaction_date && !transactionDate && isValidDateString(aiOutput.transaction_date)) {
      transactionDate = aiOutput.transaction_date;
      missingFields.delete('transaction_date');
    }
    if (aiOutput.currency && !currencyRecognized && SUPPORTED_CURRENCY_CODES.has(aiOutput.currency)) {
      currencyCode = aiOutput.currency;
      currencyRecognized = true;
    }
    if (aiOutput.payment_method && !paymentMethod) paymentMethod = aiOutput.payment_method;
    if (aiOutput.subtotal_minor !== null && subtotalMinor === null) subtotalMinor = aiOutput.subtotal_minor;
    if (aiOutput.discount_minor !== null && discountMinor === null) discountMinor = aiOutput.discount_minor;
    if (aiOutput.tax_minor !== null && taxMinor === null) taxMinor = aiOutput.tax_minor;
    if (aiOutput.notes) notes = aiOutput.notes;

    // Never let LLM override a deterministic explicit final total silently; warn on disagreement.
    if (aiOutput.total_minor !== null && aiOutput.total_minor > 0) {
      if (totalMinor === null) {
        totalMinor = aiOutput.total_minor;
        missingFields.delete('total');
      } else if (Math.abs(aiOutput.total_minor - totalMinor) > 1) {
        warnings.push(
          `AI suggested total (${(aiOutput.total_minor / 100).toFixed(2)}) differs from detected receipt total (${(totalMinor / 100).toFixed(2)}). Please confirm.`
        );
      }
    }

    // Respect explicit user scanMode override; only consult AI type in Auto mode when uncertain.
    if (scanMode === 'auto' && transactionTypeUncertain && aiOutput.transaction_type !== 'unknown') {
      transactionType = aiOutput.transaction_type;
      transactionTypeUncertain = false;
    }

    if (items.length === 0 && aiOutput.items.length > 0) {
      items = aiOutput.items.map((it) => {
        const cat = matchCategory(
          it.suggested_category ?? it.name,
          transactionType,
          categories
        );
        return {
          name: it.name,
          quantity: it.quantity,
          unitPriceMinor: it.unit_price_minor,
          totalMinor: it.total_minor,
          suggestedCategory: it.suggested_category ?? cat?.name ?? null,
          categoryId: cat?.id ?? null,
        };
      });
    }

    for (const w of aiOutput.warnings) warnings.push(w);
    for (const f of aiOutput.missing_fields) missingFields.add(f);
  }

  // Deduplicate warnings
  const uniqueWarnings = Array.from(new Set(warnings));

  // Build category & wallet suggestions from the user's real SQLite records
  const categoryHint = [aiOutput?.suggested_category, merchantName, ...items.map((i) => i.name)]
    .filter(Boolean)
    .join(' ');
  const matchedCategory = matchCategory(categoryHint, transactionType, categories);
  const matchedWallet = matchWallet(paymentMethod, wallets);

  // Duplicate detection across saved receipts AND existing transactions
  const duplicates: DuplicateDetectionResult = detectDuplicateReceipt(
    {
      imageHash: imageHash ?? null,
      merchantName,
      transactionDate,
      amountMinor: totalMinor,
      currencyCode,
      type: transactionType,
      excludeReceiptId: excludeReceiptId ?? null,
    },
    existingReceipts,
    existingTransactions
  );

  const currencySupported = SUPPORTED_CURRENCY_CODES.has(currencyCode.toUpperCase());
  const currencyMismatch = currencyCode.toUpperCase() !== defaultCurrency.toUpperCase();
  const confidence = assessReceiptConfidence({
    ocrQualityScore: ocr.qualityScore,
    merchantName,
    totalMinor,
    competingTotalsCount: det.competingTotalsMinor.length,
    transactionDate,
    currencyRecognized,
    currencySupported,
    currencyMismatch,
    transactionTypeUncertain,
    scanMode,
    mathCheckPassed: det.mathCheckPassed,
    warnings: uniqueWarnings,
    duplicates,
    autoSaveEnabled,
  });

  // Helpful summary note when tax/discount/payment details exist
  if (!notes) {
    const parts: string[] = [];
    if (paymentMethod) parts.push(`Paid via ${paymentMethod}`);
    if (discountMinor && discountMinor > 0) parts.push(`Discount: ${(discountMinor / 100).toFixed(2)}`);
    if (serviceChargeMinor && serviceChargeMinor > 0) {
      parts.push(`Service Charge: ${(serviceChargeMinor / 100).toFixed(2)}`);
    }
    if (taxMinor && taxMinor > 0) {
      parts.push(`${det.vatInclusiveHint ? 'Incl. VAT' : 'Tax/VAT'}: ${(taxMinor / 100).toFixed(2)}`);
    }
    notes = parts.length > 0 ? parts.join(' • ') : null;
  }

  return {
    ocr,
    extractionEngine,
    documentType,
    merchantName,
    transactionType,
    transactionTypeUncertain,
    transactionDate,
    currencyCode,
    currencyRecognized,
    subtotalMinor,
    discountMinor,
    serviceChargeMinor,
    taxMinor,
    totalMinor,
    tenderedMinor: det.tenderedMinor,
    changeMinor: det.changeMinor,
    paymentMethod,
    items,
    suggestedCategoryId: matchedCategory?.id ?? null,
    suggestedCategoryName: matchedCategory?.name ?? null,
    suggestedWalletId: matchedWallet?.id ?? null,
    notes,
    missingFields: Array.from(missingFields),
    warnings: uniqueWarnings,
    mathCheckPassed: det.mathCheckPassed,
    competingTotalsMinor: det.competingTotalsMinor,
    detectedAmountsMinor: det.detectedAmountsMinor,
    confidence,
    duplicates,
  };
}
