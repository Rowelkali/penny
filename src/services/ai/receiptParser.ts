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
import { isPlaceholderOrFormHeaderItem, stripRepetitionLoopItems } from './receiptSchemas';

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

/**
 * Repairs common OCR artifacts (fullwidth digits, spaced/mangled summary words,
 * O->0 and l/I->1 inside prices, comma decimals, faded decimal dots) ONLY for
 * internal parsing — the original raw OCR text stays untouched for display.
 */
export function normalizeMessyOcrText(rawText: string): string {
  // 1. Convert fullwidth ASCII Unicode characters (０-９, ．, ，, ＄, ￥)
  let text = rawText.replace(/[\uFF01-\uFF5E]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
  );
  text = text.replace(/\u00A0/g, ' ').replace(/\uFFE5/g, '¥');

  // 2. Repair spaced or OCR-corrupted summary keywords per line
  const lines = text.split(/\r?\n/).map((rawLine) => {
    let line = rawLine.replace(/[ \t]+/g, ' ').trim();
    if (!line) return '';

    line = line
      .replace(/\bS\s*U\s*B\s*[\-\s]*T\s*[0O]\s*T\s*A\s*[L1I|]\b/gi, 'SUBTOTAL')
      .replace(/\bG\s*R\s*[A4]\s*N\s*D\s+T\s*[0O]\s*T\s*A\s*[L1I|]\b/gi, 'GRAND TOTAL')
      .replace(/\bT\s+O\s+T\s+A\s+L\b/gi, 'TOTAL')
      .replace(/\bT[0O]TA[L1I|]\b/gi, 'TOTAL')
      .replace(/\bT[0O]T[A4][L1I|]\b/gi, 'TOTAL')
      .replace(/\bC\s+A\s+S\s+H\b/gi, 'CASH')
      .replace(/\bC\s+H\s+A\s+N\s+G\s+E\b/gi, 'CHANGE')
      .replace(/\bA\s*M\s*[0O]\s*U\s*N\s*T\b/gi, 'AMOUNT');

    // 3. Repair O/o -> 0 and l/I -> 1 ONLY inside monetary tokens (containing digits + separator or currency prefix)
    line = line.replace(
      /(?:^|(?<=[\s₱$€£¥P:(]))([0-9OoIl,]{1,9})[.,]([0-9OoIl]{2})(?=\s|$|[VTEXvt*#)])/g,
      (_m, intPart: string, decPart: string) => {
        const cleanInt = intPart.replace(/[Oo]/g, '0').replace(/[lI]/g, '1');
        const cleanDec = decPart.replace(/[Oo]/g, '0').replace(/[lI]/g, '1');
        if (!/\d/.test(cleanInt) && !/\d/.test(cleanDec)) return _m;
        return `${cleanInt}.${cleanDec}`;
      }
    );

    // 4. Repair currency-prefixed faded dot prices: "$54 08" -> "$54.08", "₱ 275 00" -> "₱ 275.00"
    line = line.replace(
      /(₱|PHP|Php|\$|€|£|¥)\s*(\d{1,3}(?:,\d{3})*|\d{1,6})\s+(\d{2})(?=\s|$|[VTEXvt*#)])/g,
      (_m, sym: string, whole: string, cents: string) => {
        const sep = /^[A-Za-z]+$/.test(sym) ? ' ' : '';
        return `${sym}${sep}${whole}.${cents}`;
      }
    );

    // 5. Repair comma-decimal prices inside clean digit pairs ("54,08" -> "54.08", not "1,250")
    line = line.replace(
      /(?<![\d,.])(\d{1,6}),(\d{2})(?![\d.,])/g,
      '$1.$2'
    );

    // 6. Repair "l25.00" / "O.50" right after currency symbols
    line = line.replace(
      /(₱|PHP|Php|\$|€|£|¥)\s*([0-9OoIl,]+(?:\.[0-9OoIl]{1,2})?)/g,
      (_m, sym: string, num: string) => {
        const repaired = num.replace(/[Oo]/g, '0').replace(/[lI]/g, '1');
        if (!/\d/.test(repaired)) return _m;
        const sep = /^[A-Za-z]+$/.test(sym) ? ' ' : '';
        return `${sym}${sep}${repaired}`;
      }
    );

    return line;
  });

  return lines.join('\n');
}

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

function isSafeBareIntegerToken(rawNum: string, fullLine: string): boolean {
  const digits = rawNum.replace(/,/g, '');
  if (!digits || /^0\d/.test(digits)) return false;
  const num = Number(digits);
  if (!Number.isFinite(num) || num < 10 || num > 9_999_999) return false;
  if (
    /\b(?:tin|abn|tel|phone|mobile|bir\s+atp|atp\s+no|ptu|accred|bks|serial|invoice\s*no|receipt\s*no|ref\s*(?:no|#)|auth\s*(?:no|#)|card\s*#|tran\s*#|trans\s*#|store\s*#|reg\s+\d|order\s*#|acct|account|batch|trace|seq|check\s*#|zip)\b/i.test(
      fullLine
    )
  ) {
    return false;
  }
  return true;
}

function isCardOrReceiptMetaLine(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  return (
    /^(?:card\s*(?:#|no\.?|number)?|auth(?:orization)?\s*(?:#|no\.?|code)?|approval\s*(?:#|code)?|ref(?:erence)?\s*(?:#|no\.?)?|tran(?:s|saction)?\s*(?:#|no\.?)?|store\s*(?:#|no\.?)?|reg(?:ister)?\s*#?\s*\d+|terminal\s*(?:#|id)?|tid\b|mid\b|aid\b|tvr\b|tsi\b|batch\s*(?:#|no\.?)?|trace\s*(?:#|no\.?)?|seq\s*(?:#|no\.?)?|acct\s*(?:#|no\.?)?|account\s*(?:#|no\.?)?|entry\s*(?:mode|method)?|chip|swipe|contactless|thank\s+you|visit\s+us|please\s+come\s+again|customer\s+copy|merchant\s+copy|\*{3,})/i.test(
      t
    ) ||
    /^\(?\d{3}\)?[\s\-]\d{3}[\s\-]\d{4}$/.test(t)
  );
}

const SINGLE_TABLE_HEADER_TOKEN_RE =
  /^(?:item|items|item\s+name|item\s+desc(?:ription)?|desc(?:ription)?|product|products|particulars|qty\.?|quantity|pcs\.?|unit|units|price|unit\s+price|unit\s+cost|rate|amount|amt\.?|ext\.?\s*price|line\s+total|total)$/i;

const NON_TOTAL_TABLE_HEADER_TOKEN_RE =
  /^(?:item|items|item\s+name|item\s+desc(?:ription)?|desc(?:ription)?|product|products|particulars|qty\.?|quantity|pcs\.?|unit|units|price|unit\s+price|unit\s+cost|rate)$/i;

const INLINE_TABLE_HEADER_TOKEN_SRC =
  '(?:item\\s+desc(?:ription)?|item\\s+name|unit\\s+price|unit\\s+cost|ext\\.?\\s*price|line\\s+total|description|particulars|quantity|products?|items?|desc|qty\\.?|pcs\\.?|units?|price|rate|amount|amt\\.?|total)';

const INLINE_TABLE_HEADER_RE = new RegExp(
  `^${INLINE_TABLE_HEADER_TOKEN_SRC}(?:[\\s|/:,]+${INLINE_TABLE_HEADER_TOKEN_SRC}){1,}$`,
  'i'
);

const AMBIGUOUS_VALUE_HEADER_RE = /^(?:total|amount|amt\.?|ext\.?\s*price|line\s+total)$/i;

const SUMMARY_BEFORE_TOTAL_RE =
  /\b(?:sub\s*total|subtotal|tax|vat|gst|evat|discount|disc\.?|service\s+charge|savings?|vatable|vat\s+exempt|zero[-\s]?rated)\b/i;

function isInlineTableHeaderLine(line: string): boolean {
  const cleaned = line.trim().replace(/^[\s|:\-*]+|[\s|:\-*]+$/g, '');
  if (!cleaned || extractMoneyValues(cleaned).length > 0) return false;
  return INLINE_TABLE_HEADER_RE.test(cleaned);
}

function normalizeHeaderToken(line: string): string {
  return line.trim().replace(/^[\s|:\-*]+|[\s|:\-*]+$/g, '');
}

/**
 * Identifies table column headers such as `ITEM  QTY  PRICE  TOTAL` (single-line,
 * stacked header block, OR column-major per-column headers where `TOTAL` sits
 * directly above a column of item prices) so they are never mistaken for the
 * receipt's final TOTAL summary line.
 */
function findTableHeaderLineIndices(lines: string[]): Set<number> {
  const indices = new Set<number>();
  let sawNonTotalColumnHeader = false;
  let lastColumnBlockCount = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const token = normalizeHeaderToken(line);
    if (!token || extractMoneyValues(line).length > 0) continue;

    if (isInlineTableHeaderLine(line)) {
      indices.add(i);
      sawNonTotalColumnHeader = true;
      continue;
    }

    if (SINGLE_TABLE_HEADER_TOKEN_RE.test(token)) {
      // Case 1: Stacked run of 2+ single-token headers containing at least one non-total header
      let j = i;
      let hasNonTotal = false;
      while (j < lines.length) {
        const nextToken = normalizeHeaderToken(lines[j] ?? '');
        if (!nextToken || extractMoneyValues(lines[j] ?? '').length > 0) break;
        if (!SINGLE_TABLE_HEADER_TOKEN_RE.test(nextToken)) break;
        if (NON_TOTAL_TABLE_HEADER_TOKEN_RE.test(nextToken)) hasNonTotal = true;
        j += 1;
      }
      if (j - i >= 2 && hasNonTotal) {
        for (let k = i; k < j; k += 1) indices.add(k);
        sawNonTotalColumnHeader = true;
        i = j - 1;
        continue;
      }

      // Case 2: Standalone non-total column header (e.g., `ITEM`, `QTY`, `PRICE`)
      if (NON_TOTAL_TABLE_HEADER_TOKEN_RE.test(token)) {
        indices.add(i);
        sawNonTotalColumnHeader = true;
        // Estimate how many rows sit under this column header
        let rows = 0;
        let p = i + 1;
        while (p < lines.length && rows < 60) {
          const pl = lines[p] ?? '';
          const pt = normalizeHeaderToken(pl);
          if (SINGLE_TABLE_HEADER_TOKEN_RE.test(pt) || isInlineTableHeaderLine(pl)) break;
          if (/^(?:sub\s*total|subtotal|tax\b|vat\b|gst\b|debit\b|credit\b|cash\b|change\b)/i.test(pl)) {
            break;
          }
          rows += 1;
          p += 1;
        }
        if (rows >= 2) lastColumnBlockCount = rows;
        continue;
      }

      // Case 3: Standalone `TOTAL` / `AMOUNT` acting as the final column header in
      // column-major Apple Vision output (preceded by earlier ITEM/QTY/PRICE column,
      // NOT preceded by SUBTOTAL/TAX/VAT, followed by >= 2 pure-money lines, AND a
      // real summary section appears later in the receipt).
      if (AMBIGUOUS_VALUE_HEADER_RE.test(token) && sawNonTotalColumnHeader) {
        const prevLine = i > 0 ? (lines[i - 1] ?? '') : '';
        const prevPrevLine = i > 1 ? (lines[i - 2] ?? '') : '';
        const precededBySummary =
          SUMMARY_BEFORE_TOTAL_RE.test(prevLine) || SUMMARY_BEFORE_TOTAL_RE.test(prevPrevLine);

        if (!precededBySummary) {
          let moneyRun = 0;
          let k = i + 1;
          while (k < lines.length) {
            const cand = lines[k] ?? '';
            if (isCurrencyOnlyLine(cand)) {
              k += 1;
              continue;
            }
            if (parsePureMoneyLine(cand) !== null) {
              moneyRun += 1;
              k += 1;
            } else {
              break;
            }
          }

          let hasLaterSummary = false;
          for (let s = k; s < lines.length; s += 1) {
            const sl = (lines[s] ?? '').toLowerCase();
            if (
              /\b(?:sub\s*total|subtotal|tax\b|vat\b|gst\b|grand\s+total|debit\s+card|credit\s+card|eftpos|cash\s+tendered|change\b|amount\s+due|total\s+due)\b/.test(
                sl
              ) ||
              /^total\b/.test(sl)
            ) {
              hasLaterSummary = true;
              break;
            }
          }

          if (moneyRun >= 2 && (hasLaterSummary || (lastColumnBlockCount >= 2 && moneyRun >= lastColumnBlockCount))) {
            indices.add(i);
          }
        }
      }
    }
  }

  return indices;
}

function extractMoneyValues(
  line: string,
  opts: { allowBareIntegerCurrency?: boolean; allowBareInteger?: boolean } = {}
): number[] {
  const results: number[] = [];
  // Normalize OCR spaces around decimal dots ("350 . 00" -> "350.00")
  const normalized = line.replace(/(\d)\s*\.\s*(\d{2})(?!\d)/g, '$1.$2');
  const regex = opts.allowBareIntegerCurrency
    ? /(?:₱|PHP|Php|\$|€|£|¥|\bP(?=\s*\d))?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})|\d+\.\d{2})|(?:₱|PHP|Php|\$|€|£|¥|\bP\s*)(\d{1,3}(?:,\d{3})+|\d{2,7})\b/g
    : /(?:₱|PHP|Php|\$|€|£|¥|\bP(?=\s*\d))?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})|\d+\.\d{2})/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(normalized)) !== null) {
    // Skip percentages like "12.00%" and parenthetical tax rates like "TAX (8.25)"
    const after = normalized.slice(match.index + match[0].length).trimStart();
    const before = normalized.slice(0, match.index);
    if (after.startsWith('%')) continue;
    if (/(?:tax|vat|gst|disc(?:ount)?)\s*\($/i.test(before) && after.startsWith(')')) continue;
    const rawNum = match[1] ?? match[2] ?? '';
    const val = toMinorUnits(rawNum);
    if (val !== null) results.push(val);
  }
  if (opts.allowBareInteger && results.length === 0) {
    const bareRe = /(?<![\d.,/\-])(\d{1,3}(?:,\d{3})+|\d{2,7})(?![\d.,/\-%])/g;
    const looksLikeDateLine = /\bdate\b|[\/\-]/i.test(normalized);
    let bareMatch: RegExpExecArray | null;
    while ((bareMatch = bareRe.exec(normalized)) !== null) {
      const rawNum = bareMatch[1] ?? '';
      const after = normalized.slice(bareMatch.index + bareMatch[0].length).trimStart();
      if (/^(?:%|x\b|bks\b)/i.test(after)) continue;
      if (!isSafeBareIntegerToken(rawNum, normalized)) continue;
      const numericInt = Number(rawNum.replace(/,/g, ''));
      if (looksLikeDateLine && numericInt >= 1990 && numericInt <= 2099) continue;
      const val = toMinorUnits(rawNum);
      if (val !== null) results.push(val);
    }
  }
  return results;
}

/**
 * Returns the minor-unit amount if the entire line is purely a monetary value
 * (with optional leading currency symbol, minus sign, or trailing VAT marker like 'V'/'T').
 */
function parsePureMoneyLine(line: string, opts?: { allowBareInteger?: boolean }): number | null {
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
  if (opts?.allowBareInteger) {
    const bareIntMatch = /^(?:₱|PHP|Php|\$|€|£|¥|P)?\s*(\d{1,3}(?:,\d{3})+|\d{2,7})$/.exec(
      normalized
    );
    if (bareIntMatch && bareIntMatch[1] && !/^0\d/.test(bareIntMatch[1].replace(/,/g, ''))) {
      const val = toMinorUnits(bareIntMatch[1]);
      if (val !== null && val >= 1000 && val <= 999_999_900) {
        return val;
      }
    }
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
  | 'card_paid'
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
  // Guard BIR non-money footer / ID labels first
  if (
    /\b(?:sc\/pwd.*(?:id|signature)|solo\s+parent\s+id|authorized\s+person|bir\s+atp|date\s+issued|date\s+of\s+accreditation|printer'?s?\s+accred|printing\s+press|100\s+bks)\b/.test(
      lower
    )
  ) {
    return null;
  }
  // Classify Less: VAT / Add: VAT / Withholding Tax strictly as 'tax' before discount/amount_hint
  if (
    /\b(?:less\s*:?\s*vat|add\s*:?\s*vat|withholding\s+tax|less\s*:?\s*withholding\s+tax)\b/.test(
      lower
    )
  ) {
    return 'tax';
  }
  if (/\b(?:amount\s+net\s+of\s+vat|net\s+of\s+vat)\b/.test(lower)) {
    return 'vatable_sales';
  }
  // Guard false totals FIRST so savings/tax/item-count/change rows are never mistaken for final total!
  if (
    /\b(?:total\s+savings?|total\s+saved|you\s+saved|savings?|promo|voucher|coupon)\b/.test(lower)
  ) {
    return 'discount';
  }
  if (/\b(?:total\s+discount|sc\/pwd\s+disc|senior\s+citizen\s+disc|pwd\s+disc|less\s*:?\s*disc|discount|disc\.?)\b/.test(lower)) {
    return 'discount';
  }
  if (/\b(?:total\s+tax|total\s+vat|total\s+gst|vat\s+amount|12%\s*vat|output\s+vat|sales\s+tax|incl\.?\s*gst|gst\s+included|gst|tax\s*:?)\b/.test(lower)) {
    return 'tax';
  }
  if (/\b(?:total\s+(?:items?|qty|quantity|pieces?|pcs?|units?|points?|pts?|weight|kg|lb|lines?|count)|items?\s+count|number\s+of\s+items?|qty\s+total)\b/.test(lower)) {
    return null;
  }
  if (/\bvatable\s+sales\b/.test(lower)) return 'vatable_sales';
  if (/\bvat\s+exempt/.test(lower)) return 'vat_exempt';
  if (/\bzero[-\s]?rated\b/.test(lower)) return 'zero_rated';
  if (/^(?:vat|tax|gst|evat|s\.?t\.?)\b/.test(lower)) return 'tax';
  if (/\b(?:total\s+change|change\s+due|change|sukli)\b/.test(lower) && !/\bservice\s+charge\b/.test(lower)) {
    return 'change';
  }
  if (/\b(?:cash\s+tendered|amount\s+tendered|tendered)\b/.test(lower)) return 'tendered';
  if (
    /\b(?:service\s+charge|s\.?c\.?|delivery\s+fee|shipping(?:\s+fee)?|handling\s+fee|tip|gratuity)\b/.test(lower) &&
    !/\bdiscount\b/.test(lower)
  ) {
    return 'service_charge';
  }
  if (/\b(?:sub\s*total|subtotal)\b/.test(lower)) return 'subtotal';
  // Explicit final totals MUST win over bare cash/card keywords (e.g., "CASH TOTAL 275.00", "CARD TOTAL DUE")
  if (
    /\b(?:grand\s+total|total\s+amount\s+due|total\s+amount|total\s+due|amount\s+due|balance\s+due|net\s+total|net\s+amount|net\s+payable|total\s+payable|amount\s+payable|amount\s+to\s+pay|to\s+pay|final\s+total|current\s+amount\s+due|cash\s+total|card\s+total|gcash\s+total|total\s*\(?\s*incl\.?\s*(?:vat|gst)\s*\)?)\b/.test(lower)
  ) {
    return 'total_high';
  }
  if (
    /\b(?:total\s+sales|invoice\s+total|order\s+total|bill\s+total|receipt\s+total|purchase\s+total|sale\s+total|check\s+total|amount\s+received|total\s+received|you\s+received|total\s+paid|amount\s+paid|bill\s+amount|current\s+charges|total\s+(?:php|usd|aud|sgd|eur|gbp|cad|jpy)|net\s+amt|amt\s+due|amt\s+paid)\b/.test(lower)
  ) {
    return 'total_mid';
  }
  if (
    /\b(?:eftpos|visa|mastercard|debit\s+card|credit\s+card|card\s+payment|apple\s+pay|google\s+pay|paywave|contactless|gcash|maya|paymaya|grabpay|shopeepay)\b/.test(lower) ||
    /^(?:debit|credit|paid)\b/.test(lower)
  ) {
    return 'card_paid';
  }
  if (
    /^cash\b/.test(lower) &&
    !/^cash\s+(?:invoice|receipt|sale|register|memo|slip|voucher|drawer)\b/.test(lower) &&
    !/^cashier\b/.test(lower)
  ) {
    return 'cash_bare';
  }
  if (
    /(?:^|\s)(?:total|tot\.?|ttl|grand\s+ttl)\b/.test(lower) &&
    !/\b(?:qty|items?|count|lines?|savings?|saved|disc|tax|vat|gst|points?|weight)\b/.test(lower)
  ) {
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

function isBirPermitFooterLine(line: string): boolean {
  return /\b(?:date\s+issued|issued\s+date|date\s+of\s+accreditation|accreditation|valid\s+until|validity|expiry|exp\.?\s*date|bir\s+atp|atp\s+no|ptu\s+no|permit\s+to\s+use|printing\s+press|printer'?s?\s+accred|serial\s+no|series\s+from|100\s+bks)\b/i.test(
    line
  );
}

function extractFirstDateFromText(segment: string): string | null {
  // 1. ISO YYYY-MM-DD or YYYY/MM/DD (allowing optional spaces around separators)
  const iso = /\b((?:19|20)\d{2})\s*[\/\-]\s*(\d{1,2})\s*[\/\-]\s*(\d{1,2})\b/.exec(segment);
  if (iso) {
    const parsed = formatDateYmd(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    if (parsed) return parsed;
  }

  // 2. Named month: "Dec 21, 2026" or "21 December 2026"
  const named1 = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{2,4})\b/i.exec(segment);
  if (named1) {
    const m = MONTH_MAP[(named1[1] ?? '').toLowerCase()];
    if (m) {
      const parsed = formatDateYmd(Number(named1[3]), m, Number(named1[2]));
      if (parsed) return parsed;
    }
  }

  const named2 = /\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?\s+(\d{2,4})\b/i.exec(segment);
  if (named2) {
    const m = MONTH_MAP[(named2[2] ?? '').toLowerCase()];
    if (m) {
      const parsed = formatDateYmd(Number(named2[3]), m, Number(named2[1]));
      if (parsed) return parsed;
    }
  }

  // 3. BIR pre-printed spaced-year handwritten format: "12 / 12 20 26" or "12/12 2026"
  const birSpaced =
    /\b(\d{1,2})\s*[\/\-]\s*(\d{1,2})\s+(?:20\s*(\d{2})|((?:19|20)\d{2}))\b/.exec(segment);
  if (birSpaced) {
    const a = Number(birSpaced[1]);
    const b = Number(birSpaced[2]);
    const y = birSpaced[3] ? 2000 + Number(birSpaced[3]) : Number(birSpaced[4]);
    if (a > 12 && b <= 12) {
      const parsed = formatDateYmd(y, b, a);
      if (parsed) return parsed;
    }
    const parsed = formatDateYmd(y, a, b);
    if (parsed) return parsed;
  }

  // 4. Numeric MM/DD/YYYY or DD/MM/YYYY (Philippines predominantly uses MM/DD/YYYY)
  const numeric = /\b(\d{1,2})\s*[\/\-]\s*(\d{1,2})\s*[\/\-]\s*(\d{2,4})\b/.exec(segment);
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

function extractBirFooterDates(text: string): Set<string> {
  const dates = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    if (!isBirPermitFooterLine(line)) continue;
    const found = extractFirstDateFromText(line);
    if (found) dates.add(found);
  }
  return dates;
}

export function parseReceiptDate(text: string): string | null {
  const nonFooterLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !isBirPermitFooterLine(l));

  // Prioritize explicit DATE / Due Date lines outside BIR permit footers
  for (const line of nonFooterLines) {
    if (/\b(?:date|due\s+date)\b/i.test(line)) {
      const parsed = extractFirstDateFromText(line);
      if (parsed) return parsed;
    }
  }

  return extractFirstDateFromText(nonFooterLines.join('\n'));
}

const BUSINESS_LINE_KEYWORD_RE =
  /\b(?:corp|inc|ltd|store|mart|shop|cafe|bakery|restaurant|manok|lechon|drug|pharmacy|trading|enterprises|services|depot|bistro|grocery|supermarket|hotel|clinic|hospital|grill|kitchen|hardware|market)\b/i;

export function isAddressOrLocationLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (
    /^(?:\d{1,5}[A-Z]?\s+|\b(?:unit|flr|floor|suite|lot|blk|purok|sitio|zone|phase|bldg\.?|building)\b)/i.test(
      trimmed
    )
  ) {
    return true;
  }
  if (
    /\b(?:brgy\.?|barangay|street|st\.|ave\.?|avenue|blvd\.?|boulevard|highway|hwy|road|rd\.|purok|sitio|subd\.?|subdivision|bldg\.?|building)\b/i.test(
      trimmed
    )
  ) {
    return true;
  }
  if (
    /(?:^|,|\s)philippines\b/i.test(trimmed) ||
    /,\s*(?:metro\s+manila|ncr|nsw|vic|qld|act|singapore|australia|usa)\b/i.test(trimmed) ||
    /\b(?:province\s+of|municipality\s+of|city\s+of|zip\s*code)\b/i.test(trimmed)
  ) {
    return true;
  }
  if (
    /^[A-Za-z0-9.\-\s]+,\s*[A-Za-z.\-\s]+(?:,\s*[A-Za-z.\-\s]+)?$/.test(trimmed) &&
    !BUSINESS_LINE_KEYWORD_RE.test(trimmed)
  ) {
    return true;
  }
  return false;
}

function isBoilerplateLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 2) return true;
  if (/^[\-*=_#.:/\\|\s]+$/.test(trimmed)) return true;
  if (
    /^(?:official\s+receipt|sales\s+invoice|cash\s+invoice|charge\s+invoice|tax\s+invoice|acknowledg?ement\s+receipt|payment\s+confirmation|transaction\s+receipt|receipt|invoice|vat\s+reg|non[-\s]?vat|tin\b|min\b|ptu\b|sn\b|s\/n|pos\b|terminal|tel\b|phone|mobile|www\.|http|email|date\b|date\s+issued|date\s+of\s+accreditation|time\b|cashier|staff|server|table|or\s*#?|si\s*#?|ref\s*#?|reference|thank\s+you|this\s+serves\s+as|bir\s+permit|bir\s+atp|serial\s+no|accred|printer'?s?\s+accred|printing\s+press|sold\s+to|registered\s+name|business\s+address|item\s+description|nature\s+of\s+service|sc\/pwd|solo\s+parent|authorized\s+person)/i.test(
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
      if (cleaned.length >= 2 && !isBoilerplateLine(cleaned) && !isAddressOrLocationLine(cleaned)) {
        return cleaned;
      }
    }
  }

  let proprietorFallback: string | null = null;
  const maxHeaderLines = Math.min(8, lines.length);

  // Inspect header lines for the business name, preferring store name over proprietor line
  for (let i = 0; i < maxHeaderLines; i += 1) {
    const line = lines[i] ?? '';
    if (i > 0 && /^(?:sold\s+to|item\s+description|nature\s+of\s+service)\b/i.test(line)) {
      break;
    }
    if (isBoilerplateLine(line)) continue;
    if (isAddressOrLocationLine(line)) continue;
    if (extractMoneyValues(line).length > 0 && line.length < 20) continue;

    if (/[,\-]\s*prop\.?\s*$/i.test(line)) {
      if (!proprietorFallback) {
        const cleanedProp = cleanMerchantName(line.replace(/\s*[,\-]\s*prop\.?\s*$/i, ''));
        if (cleanedProp.length >= 2) proprietorFallback = cleanedProp;
      }
      continue;
    }

    const cleaned = cleanMerchantName(line);
    if (cleaned.length >= 2) return cleaned;
  }

  return proprietorFallback;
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
  /\bcash\s+invoice\b/i,
  /\bvat\s+reg\.?\s*tin\b/i,
  /\bless\s*:?\s*vat\b/i,
  /\bzero[-\s]?rated\s+sales\b/i,
];

export function classifyDocumentAndType(
  text: string,
  scanMode: ScanMode
): { documentType: ReceiptDocumentType; transactionType: TransactionType; uncertain: boolean } {
  const isUtility = /\b(?:meralco|maynilad|manila\s+water|pldt|converge|electric\s+bill|water\s+bill|internet\s+bill|statement\s+of\s+account|kwh|meter\s+no|billing\s+period|current\s+charges|due\s+date)\b/i.test(text);
  const isSalesInvoice = /\b(?:sales\s+invoice|cash\s+invoice|charge\s+invoice|tax\s+invoice|commercial\s+invoice)\b/i.test(text);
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
      /\b(?:jollibee|mcdonald|kfc|chowking|mang\s+inasal|inasal|starbucks|coffee|cafe|bakery|bakeshop|restaurant|diner|ramen|pizza|burger|milk\s*tea|boba|zagu|super\s*market|hypermarket|grocery|grocer|puregold|sm\s+markets|robinsons\s+supermarket|savemore|waltermart|landmark|allday|dali|osave|s&r|landers|alfamart|7-?eleven|ministop|mini\s*mart|uncle\s+john|manok|lechon|chon|chooks|baliwag|andok|sr\.?\s*pedro|silog|tapsi|pares|lugaw|kainan|karinderya|carinderia|eatery|grill|ihaw|bbq|kitchen|bistro|canteen|samgyup|goldilocks|red\s+ribbon|pan\s+de\s+manila|max'?s|shakey|greenwich|yellow\s+cab|bonchon|tokyo\s+tokyo|dunkin|krispy|donut|potato\s+corner|sisig|shawarma|woolworths|coles|aldi|walmart|costco|kroger|tesco|fairprice|cold\s+storage|whole\s+foods|fresh\s+foods?|fresh\s+market|farmer'?s?\s+market|food\s+market|meat\s+market|public\s+market|market|sausage|noodle|energy\s+drink|bread|milk|chicken|beef|wine|prosecco|mayonnaise|crispbread|pepsi|soda|olipop|klondike|ice\s+cream|meat\s+sticks)\b/i,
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
  /\b(?:sub\s*total|subtotal|grand\s+total|total\s+due|amount\s+due|total\s+amount|amount\s+paid|total\s+sales|invoice\s+total|order\s+total|bill\s+total|net\s+total|balance\s+due|current\s+charges|total\s*[:\s]|total\s+for|tot\.?\s*:|ttl\b|vatable|vat\s+exempt|vat\s+amount|12%\s*vat|zero[-\s]?rated|output\s+vat|less\s*:?\s*vat|add\s*:?\s*vat|amount\s+net\s+of\s+vat|withholding\s+tax|gst\b|sales\s+tax|tax\s*:|discount|total\s+savings?|you\s+saved|sc\/pwd|senior\s+citizen|solo\s+parent|service\s+charge|delivery\s+fee|shipping|handling\s+fee|gratuity|tip\b|cash\b|cash\s+invoice|tendered|change\b|sukli|card\s+payment|eftpos|paywave|contactless|apple\s+pay|google\s+pay|gcash|maya|visa|mastercard|debit|credit|qty\s+item|description|item\s+description|nature\s+of\s+service|unit\s+price|quantity|sold\s+to|registered\s+name|business\s+address|signature|authorized\s+person|printing\s+press|bir\s+atp|date\s+issued|date\s+of\s+accreditation|printer'?s?\s+accreditation|tin\b|abn\b|date\b|time\b|ref\b|or\s*#|si\s*#|invoice\s*#|receipt\s*#|loyalty|rewards?|points?|pts\b|rounding|balance\b|auth(?:orization)?\b|approval\b|terminal\b|member\b|acct\b|account\s*#|store\s*#|branch\b|saved\b)\b/i;

function isNegativeMoneyLine(line: string): boolean {
  const t = line.trim();
  return /[\-\u2212]\s*(?:₱|PHP|Php|\$|€|£|¥|P)?\s*\d{1,3}(?:,\d{3})*\.\d{2}\s*[A-Z*#]?$/.test(t) ||
    /\((?:₱|PHP|Php|\$|€|£|¥|P)?\s*\d{1,3}(?:,\d{3})*\.\d{2}\)\s*$/.test(t);
}

function isQtyDetailLine(line: string): { qty: number; unitPriceMinor: number; lineTotalMinor: number | null } | null {
  // Matches: "Qty 2 @ $4.30 each", "2 @ 4.30", "2 @ $4.30 each 8.60", "0.5 kg @ $14.00/kg 7.00"
  const m =
    /^(?:qty\s*)?(\d+(?:\.\d+)?)\s*(?:kg|g|l|ml|pk|pcs?|ea|x)?\s*[@xX]\s*(?:₱|PHP|Php|\$|€|£|¥)?\s*(\d{1,3}(?:,\d{3})*\.\d{2})(?:\s*(?:\/kg|\/g|\/l|ea|each|pc|pcs))?(?:\s+(?:₱|PHP|Php|\$|€|£|¥)?\s*(\d{1,3}(?:,\d{3})*\.\d{2}))?\s*[A-Z*#]?\s*$/i.exec(
      line.trim()
    );
  if (!m) return null;
  const qty = Number(m[1]);
  const unitPriceMinor = toMinorUnits(m[2] ?? '');
  const trailing = m[3] ? toMinorUnits(m[3]) : null;
  if (!Number.isFinite(qty) || qty <= 0 || unitPriceMinor === null || unitPriceMinor <= 0) {
    return null;
  }
  return { qty, unitPriceMinor, lineTotalMinor: trailing };
}

function isLikelyProductNameLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 2 || trimmed.length > 70) return false;
  if (isBoilerplateLine(trimmed) || SKIP_ITEM_LINE.test(trimmed)) return false;
  if (isQtyDetailLine(trimmed)) return false;
  if (isCardOrReceiptMetaLine(trimmed)) return false;
  if (isInlineTableHeaderLine(trimmed) || SINGLE_TABLE_HEADER_TOKEN_RE.test(normalizeHeaderToken(trimmed))) {
    return false;
  }
  if (/^(?:\d{1,5}[A-Z]?\s+|\b(?:unit|flr|floor|suite|lot|blk)\b)/i.test(trimmed)) return false;
  if (/\b(?:brgy\.?|barangay|street|st\.|ave\.?|avenue|blvd\.?|boulevard|highway|hwy|road|rd\.|pty\s+ltd|inc\.?|corp\.?)\b/i.test(trimmed)) {
    return false;
  }
  if (parsePureMoneyLine(trimmed) !== null) return false;
  return /[a-zA-Z]{2,}/.test(trimmed);
}

function parsePureIntQtyLine(line: string): number | null {
  const t = line.trim();
  if (!/^\d{1,3}$/.test(t)) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0 || n > 999) return null;
  return n;
}

function isStandaloneBarcodeLine(line: string): boolean {
  return /^(?:sku\s*#?\s*)?\d{8,14}$/i.test(line.trim());
}

function stripLeadingBarcode(raw: string): string {
  return raw.replace(/^\s*(?:sku\s*#?\s*)?\d{8,14}\s+/i, '').trim();
}

const NON_QTY_UNIT_PREFIX_RE = /^(?:in|eleven|up|kg|g|ml|l|oz|pc|pcs)\b/i;

function extractLineItems(
  lines: string[],
  categories: Category[],
  consumedLines: Set<number>,
  summaryStartIdx: number | null = null,
  tableHeaderIndices: Set<number> = new Set()
): ReceiptLineItemDraft[] {
  const items: ReceiptLineItemDraft[] = [];
  const used = new Set<number>(consumedLines);
  for (const hIdx of tableHeaderIndices) used.add(hIdx);
  const stopIdx = summaryStartIdx !== null ? summaryStartIdx : lines.length;

  const isSkippableTableColHeader = (idx: number): boolean => {
    if (tableHeaderIndices.has(idx)) return true;
    const tok = normalizeHeaderToken(lines[idx] ?? '');
    return Boolean(tok && SINGLE_TABLE_HEADER_TOKEN_RE.test(tok));
  };

  // Pass 0A: 4-column / 3-column stacked supermarket tables (Apple Vision column-major order)
  // Handles BOTH:
  //   (a) Header above each column: [ITEM], N names, [QTY], N ints, [PRICE], N unitPrices, [TOTAL], N totals
  //   (b) All headers at top: [ITEM/QTY/PRICE/TOTAL], N names, [N ints], [N unitPrices], N totals
  for (let i = 0; i < stopIdx; i += 1) {
    if (used.has(i)) continue;
    const nameBlock: { lineIdx: number; name: string }[] = [];
    const barcodeSkipIndices: number[] = [];
    let j = i;
    while (j < stopIdx) {
      if (used.has(j)) break;
      const rawLine = lines[j] ?? '';
      if (!rawLine) break;
      if (isStandaloneBarcodeLine(rawLine)) {
        barcodeSkipIndices.push(j);
        j += 1;
        continue;
      }
      if (
        SKIP_ITEM_LINE.test(rawLine) ||
        isBoilerplateLine(rawLine) ||
        isCardOrReceiptMetaLine(rawLine) ||
        isNegativeMoneyLine(rawLine)
      ) {
        break;
      }
      if (isQtyDetailLine(rawLine) || extractMoneyValues(rawLine).length > 0 || parsePureIntQtyLine(rawLine) !== null) {
        break;
      }
      const cleanedCandidate = stripLeadingBarcode(rawLine);
      if (isLikelyProductNameLine(cleanedCandidate) && !isPlaceholderOrFormHeaderItem(cleanedCandidate)) {
        nameBlock.push({ lineIdx: j, name: cleanedCandidate });
        j += 1;
      } else {
        break;
      }
    }

    if (nameBlock.length < 2) continue;

    const count = nameBlock.length;
    const extraUsed: number[] = [];
    let cursor = j;

    // Skip optional column headers / separators before next column
    const skipColumnGap = () => {
      let skipped = 0;
      while (cursor < stopIdx && skipped < 4) {
        const l = (lines[cursor] ?? '').trim();
        if (
          !l ||
          isCurrencyOnlyLine(l) ||
          /^[\-*=_#.:/\\|\s]+$/.test(l) ||
          isSkippableTableColHeader(cursor)
        ) {
          extraUsed.push(cursor);
          cursor += 1;
          skipped += 1;
          continue;
        }
        break;
      }
    };

    const readIntColumn = (): number[] | null => {
      const saved = cursor;
      const savedExtra = extraUsed.length;
      skipColumnGap();
      const vals: number[] = [];
      while (cursor < stopIdx && vals.length < count) {
        const q = parsePureIntQtyLine(lines[cursor] ?? '');
        if (q !== null) {
          vals.push(q);
          extraUsed.push(cursor);
          cursor += 1;
        } else {
          break;
        }
      }
      if (vals.length === count) return vals;
      cursor = saved;
      extraUsed.length = savedExtra;
      return null;
    };

    const readMoneyColumn = (): number[] | null => {
      const saved = cursor;
      const savedExtra = extraUsed.length;
      skipColumnGap();
      const vals: number[] = [];
      while (cursor < stopIdx && vals.length < count) {
        const curLine = lines[cursor] ?? '';
        if (isCurrencyOnlyLine(curLine)) {
          extraUsed.push(cursor);
          cursor += 1;
          continue;
        }
        const pure = parsePureMoneyLine(curLine);
        if (pure !== null && pure > 0) {
          vals.push(pure);
          extraUsed.push(cursor);
          cursor += 1;
        } else {
          break;
        }
      }
      if (vals.length === count) return vals;
      cursor = saved;
      extraUsed.length = savedExtra;
      return null;
    };

    const qtyCol = readIntColumn();
    const firstPriceCol = readMoneyColumn();
    if (firstPriceCol) {
      const secondPriceCol = readMoneyColumn();
      const unitPrices = secondPriceCol ? firstPriceCol : firstPriceCol;
      const lineTotals = secondPriceCol ?? firstPriceCol;

      // Only accept if we either had a qty column, a second price column, OR plain 2-col stacked
      if (qtyCol || secondPriceCol) {
        for (let idx = 0; idx < count; idx += 1) {
          const nb = nameBlock[idx]!;
          const qty = qtyCol ? (qtyCol[idx] ?? 1) : 1;
          const totalMinor = lineTotals[idx]!;
          const unitPriceMinor = secondPriceCol
            ? unitPrices[idx]!
            : qty > 1
              ? Math.round(totalMinor / qty)
              : totalMinor;
          const cat = matchCategory(nb.name, 'expense', categories);
          items.push({
            name: nb.name.slice(0, 80),
            quantity: qty,
            unitPriceMinor,
            totalMinor,
            suggestedCategory: cat?.name ?? null,
            categoryId: cat?.id ?? null,
          });
          used.add(nb.lineIdx);
        }
        for (const eIdx of extraUsed) used.add(eIdx);
        for (const bIdx of barcodeSkipIndices) {
          if (bIdx < j) used.add(bIdx);
        }
        i = cursor - 1;
        continue;
      }

      // 2-column stacked fallback: N product names followed by N prices
      for (let idx = 0; idx < count; idx += 1) {
        const nb = nameBlock[idx]!;
        const price = firstPriceCol[idx]!;
        const cat = matchCategory(nb.name, 'expense', categories);
        items.push({
          name: nb.name.slice(0, 80),
          quantity: 1,
          unitPriceMinor: price,
          totalMinor: price,
          suggestedCategory: cat?.name ?? null,
          categoryId: cat?.id ?? null,
        });
        used.add(nb.lineIdx);
      }
      for (const eIdx of extraUsed) used.add(eIdx);
      for (const bIdx of barcodeSkipIndices) {
        if (bIdx < j) used.add(bIdx);
      }
      i = cursor - 1;
      continue;
    }
  }

  for (let i = 0; i < stopIdx; i += 1) {
    if (used.has(i)) continue;
    const rawLine = lines[i] ?? '';
    if (!rawLine || isStandaloneBarcodeLine(rawLine) || isCardOrReceiptMetaLine(rawLine)) {
      used.add(i);
      continue;
    }
    const line = stripLeadingBarcode(rawLine);
    if (!line || SKIP_ITEM_LINE.test(line) || isBoilerplateLine(line) || isNegativeMoneyLine(line)) continue;

    // Pattern 0: Multi-line Woolworths/supermarket item name + "Qty 2 @ $4.30 each" (+ optional extended price)
    const nextLine = lines[i + 1] ?? '';
    const qtyDetail =
      i + 1 < lines.length && !used.has(i + 1) ? isQtyDetailLine(nextLine) : null;
    if (qtyDetail && isLikelyProductNameLine(line)) {
      let lineTotal = qtyDetail.lineTotalMinor;
      // Check if an extended total sits on line i+2 (pure money line)
      if (lineTotal === null && i + 2 < lines.length && !used.has(i + 2)) {
        const afterNext = parsePureMoneyLine(lines[i + 2] ?? '');
        if (afterNext !== null) {
          lineTotal = afterNext;
          used.add(i + 2);
        }
      }
      // Also check if the product name line itself ended with the extended price (e.g., "Woolworths Drink 8.60" + "Qty 2 @ $4.30 each")
      let cleanName = line;
      const nameEndVals = extractMoneyValues(line);
      if (lineTotal === null && nameEndVals.length > 0) {
        lineTotal = nameEndVals[nameEndVals.length - 1] ?? null;
        cleanName = line.replace(/\s+(?:₱|PHP|Php|\$|€|£|¥)?\s*\d{1,3}(?:,\d{3})*\.\d{2}\s*[A-Z*#]?\s*$/, '').trim();
      }
      if (lineTotal === null) {
        lineTotal = Math.round(qtyDetail.qty * qtyDetail.unitPriceMinor);
      }
      if (cleanName.length >= 2 && !isPlaceholderOrFormHeaderItem(cleanName) && lineTotal > 0) {
        const cat = matchCategory(cleanName, 'expense', categories);
        items.push({
          name: cleanName.slice(0, 80),
          quantity: qtyDetail.qty,
          unitPriceMinor: qtyDetail.unitPriceMinor,
          totalMinor: lineTotal,
          suggestedCategory: cat?.name ?? null,
          categoryId: cat?.id ?? null,
        });
        used.add(i);
        used.add(i + 1);
        continue;
      }
    }

    // Skip standalone qty-detail lines so unit price isn't misread as an item
    if (isQtyDetailLine(line)) {
      used.add(i);
      continue;
    }

    const amounts = extractMoneyValues(line);
    if (amounts.length > 0) {
      // Pattern A0: Inline 4-column table row: "Pepsi  2  $2.49  $4.98" or "Good Warrior Meat Sticks 1 $6.99 $6.99"
      const fourCol =
        /^(.+?)\s+(\d+(?:\.\d+)?)\s+(?:₱|PHP|Php|\$|€|£|¥|P)?\s*(\d{1,3}(?:,\d{3})*\.\d{2})\s+(?:₱|PHP|Php|\$|€|£|¥|P)?\s*(\d{1,3}(?:,\d{3})*\.\d{2})\s*[A-Z*#]?\s*$/.exec(
          line
        );
      if (fourCol) {
        const name = stripLeadingBarcode((fourCol[1] ?? '').trim().replace(/\.+$/, ''));
        const qty = Number(fourCol[2]);
        const unitPriceMinor = toMinorUnits(fourCol[3] ?? '');
        const totalMinor = toMinorUnits(fourCol[4] ?? '');
        if (
          name.length >= 2 &&
          !isPlaceholderOrFormHeaderItem(name) &&
          /[a-zA-Z]/.test(name) &&
          Number.isFinite(qty) &&
          qty > 0 &&
          qty <= 999 &&
          unitPriceMinor !== null &&
          unitPriceMinor > 0 &&
          totalMinor !== null &&
          totalMinor > 0 &&
          Math.abs(Math.round(qty * unitPriceMinor) - totalMinor) <=
            Math.max(5, Math.round(totalMinor * 0.05))
        ) {
          const cat = matchCategory(name, 'expense', categories);
          items.push({
            name: name.slice(0, 80),
            quantity: qty,
            unitPriceMinor,
            totalMinor,
            suggestedCategory: cat?.name ?? null,
            categoryId: cat?.id ?? null,
          });
          used.add(i);
          continue;
        }
      }

      // Pattern A: "2 x Coffee Latte 150.00" or "2x Burger 120.00 240.00"
      const qtyPrefix =
        /^(\d+(?:\.\d+)?)\s*[xX@]\s+(.+?)\s+(?:₱|PHP|Php|\$|€|£|¥)?\s*(\d{1,3}(?:,\d{3})*\.\d{2})(?:\s+(?:₱|PHP|Php|\$|€|£|¥)?\s*(\d{1,3}(?:,\d{3})*\.\d{2}))?\s*[A-Z*#]?\s*$/.exec(
          line
        );
      if (qtyPrefix) {
        const qty = Number(qtyPrefix[1]) || 1;
        const name = (qtyPrefix[2] ?? '').trim();
        const firstVal = toMinorUnits(qtyPrefix[3] ?? '');
        const secondVal = qtyPrefix[4] ? toMinorUnits(qtyPrefix[4]) : null;
        if (name.length >= 2 && !isPlaceholderOrFormHeaderItem(name) && firstVal !== null && firstVal > 0) {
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
          used.add(i);
          continue;
        }
      }

      // Pattern A2: Leading integer quantity without 'x' (e.g. "2 CHICKENJOY SOLO 250.00" or "2 Lucky Me 18.50 37.00")
      const leadingQty =
        /^(\d{1,2})\s+([A-Za-z].+?)\s+(?:₱|PHP|Php|\$|€|£|¥)?\s*(\d{1,3}(?:,\d{3})*\.\d{2})(?:\s+(?:₱|PHP|Php|\$|€|£|¥)?\s*(\d{1,3}(?:,\d{3})*\.\d{2}))?\s*[A-Z*#]?\s*$/.exec(
          line
        );
      if (leadingQty) {
        const qty = Number(leadingQty[1]) || 0;
        const rawName = stripLeadingBarcode((leadingQty[2] ?? '').trim());
        const firstVal = toMinorUnits(leadingQty[3] ?? '');
        const secondVal = leadingQty[4] ? toMinorUnits(leadingQty[4]) : null;
        if (
          qty >= 1 &&
          qty <= 99 &&
          rawName.length >= 2 &&
          !NON_QTY_UNIT_PREFIX_RE.test(rawName) &&
          !isPlaceholderOrFormHeaderItem(rawName) &&
          firstVal !== null &&
          firstVal > 0
        ) {
          const totalMinor = secondVal ?? firstVal;
          const unitPriceMinor = secondVal !== null ? firstVal : Math.round(totalMinor / qty);
          const cat = matchCategory(rawName, 'expense', categories);
          items.push({
            name: rawName.slice(0, 80),
            quantity: qty,
            unitPriceMinor,
            totalMinor,
            suggestedCategory: cat?.name ?? null,
            categoryId: cat?.id ?? null,
          });
          used.add(i);
          continue;
        }
      }

      // Pattern B: "Item Name .... 125.00 V" or "Chickenjoy (2) 250.00"
      const simple =
        /^(.+?)\s+(?:₱|PHP|Php|\$|€|£|¥)?\s*(\d{1,3}(?:,\d{3})*\.\d{2})\s*[A-Z*#]?\s*$/.exec(line);
      if (simple) {
        let name = stripLeadingBarcode((simple[1] ?? '').trim().replace(/\.+$/, ''));
        const totalMinor = toMinorUnits(simple[2] ?? '');
        let qty = 1;
        const trailQty = /\((\d+)\)$/.exec(name);
        if (trailQty && trailQty[1]) {
          qty = Math.max(1, Number(trailQty[1]) || 1);
          name = name.replace(/\s*\(\d+\)$/, '').trim();
        }
        if (name.length >= 2 && !isPlaceholderOrFormHeaderItem(name) && /[a-zA-Z]/.test(name) && totalMinor !== null && totalMinor > 0) {
          const cat = matchCategory(name, 'expense', categories);
          items.push({
            name: name.slice(0, 80),
            quantity: qty,
            unitPriceMinor: qty > 1 ? Math.round(totalMinor / qty) : totalMinor,
            totalMinor,
            suggestedCategory: cat?.name ?? null,
            categoryId: cat?.id ?? null,
          });
          used.add(i);
          continue;
        }
      }
      continue;
    }

    // Pattern C1: Interleaved 4-line row: name, pure int qty, unit price, line total
    if (
      i + 3 < stopIdx &&
      !used.has(i + 1) &&
      !used.has(i + 2) &&
      !used.has(i + 3) &&
      isLikelyProductNameLine(line) &&
      !isPlaceholderOrFormHeaderItem(line)
    ) {
      const q = parsePureIntQtyLine(lines[i + 1] ?? '');
      const unitP = parsePureMoneyLine(lines[i + 2] ?? '');
      const totP = parsePureMoneyLine(lines[i + 3] ?? '');
      if (
        q !== null &&
        unitP !== null &&
        unitP > 0 &&
        totP !== null &&
        totP > 0 &&
        Math.abs(Math.round(q * unitP) - totP) <= Math.max(5, Math.round(totP * 0.05))
      ) {
        const cat = matchCategory(line, 'expense', categories);
        items.push({
          name: line.slice(0, 80),
          quantity: q,
          unitPriceMinor: unitP,
          totalMinor: totP,
          suggestedCategory: cat?.name ?? null,
          categoryId: cat?.id ?? null,
        });
        used.add(i);
        used.add(i + 1);
        used.add(i + 2);
        used.add(i + 3);
        i += 3;
        continue;
      }
    }

    // Pattern C: Split-line item name on line i + optional barcode line + pure price line
    if (i + 1 < lines.length && !used.has(i + 1) && isLikelyProductNameLine(line)) {
      let priceIdx = i + 1;
      if (isStandaloneBarcodeLine(lines[priceIdx] ?? '') && priceIdx + 1 < lines.length && !used.has(priceIdx + 1)) {
        priceIdx += 1;
      }
      const nextPrice = parsePureMoneyLine(lines[priceIdx] ?? '');
      if (nextPrice !== null && nextPrice > 0 && !isPlaceholderOrFormHeaderItem(line)) {
        const cat = matchCategory(line, 'expense', categories);
        items.push({
          name: line.slice(0, 80),
          quantity: 1,
          unitPriceMinor: nextPrice,
          totalMinor: nextPrice,
          suggestedCategory: cat?.name ?? null,
          categoryId: cat?.id ?? null,
        });
        used.add(i);
        used.add(i + 1);
        used.add(priceIdx);
      }
    }
  }

  return items;
}

/**
 * Checks whether the largest plausible amount in a messy unlabeled receipt equals
 * the sum of all the other amounts (within rounding tolerance).
 */
function findSubsetSumTotal(amountsMinor: number[]): number | null {
  if (amountsMinor.length < 3) return null;
  const sorted = [...amountsMinor].sort((a, b) => b - a);
  const largest = sorted[0];
  if (!largest || largest <= 0) return null;
  const restSum = sorted.slice(1).reduce((s, v) => s + v, 0);
  if (Math.abs(restSum - largest) <= 5) {
    return largest;
  }
  return null;
}

export type TotalResolutionSource =
  | 'labeled_verified'
  | 'labeled'
  | 'cash_net'
  | 'card_paid'
  | 'subtotal_calc'
  | 'items_calc'
  | 'vat_calc'
  | 'subset_sum'
  | 'unlabeled_sum'
  | 'largest_guess'
  | 'none';

/**
 * Infers a total when a receipt has a round cash payment minus change matching
 * another printed amount (A - B = C) even when OCR dropped the labels.
 */
function inferTotalFromTenderAndChange(allDetected: number[], itemSum: number): number | null {
  const unique = Array.from(new Set(allDetected)).sort((a, b) => b - a);
  if (unique.length < 3) return null;
  for (let i = 0; i < unique.length; i += 1) {
    const a = unique[i]!;
    // Likely cash tendered: round denomination >= 50.00 (5000 minor)
    if (a < 5000 || a % 5000 !== 0) continue;
    for (let j = 0; j < unique.length; j += 1) {
      if (i === j) continue;
      const b = unique[j]!;
      if (b <= 0 || b >= a) continue;
      const diff = a - b;
      if (itemSum > 0 && Math.abs(diff - itemSum) <= 5) {
        return diff;
      }
      if (unique.some((c, k) => k !== i && k !== j && Math.abs(c - diff) <= 2)) {
        return diff;
      }
    }
  }
  return null;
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
  totalSource: TotalResolutionSource;
  tenderedMinor: number | null;
  changeMinor: number | null;
  cardPaidMinor: number | null;
  paymentMethod: string | null;
  items: ReceiptLineItemDraft[];
  competingTotalsMinor: number[];
  detectedAmountsMinor: number[];
  calculatedItemsTotalMinor: number | null;
  totalCalculationSummary: string | null;
  vatInclusiveHint: boolean;
  mathCheckPassed: boolean | null;
  warnings: string[];
  missingFields: string[];
}

/**
 * Deterministic Philippine & international receipt parser.
 * Normalizes messy OCR text, always targets the final total, and calculates the total
 * mathematically when the TOTAL line is missing, torn, or unreadable.
 */
export function parseReceiptTextDeterministic(
  ocrText: string,
  scanMode: ScanMode,
  categories: Category[],
  fallbackCurrency = 'PHP'
): ParsedReceiptFields {
  const normalizedText = normalizeMessyOcrText(ocrText);
  const lines = normalizedText
    .split(/\r?\n/)
    .map((l) => l.replace(/\u00A0/g, ' ').replace(/[ \t]+/g, ' ').trim())
    .filter((l) => l.length > 0);

  const warnings: string[] = [];
  const missingFields: string[] = [];

  const { code: currencyCode, recognized: currencyRecognized } = extractCurrency(
    normalizedText,
    fallbackCurrency
  );
  const { documentType, transactionType, uncertain: transactionTypeUncertain } =
    classifyDocumentAndType(normalizedText, scanMode);
  const merchantName = extractMerchantName(lines);
  const transactionDate = parseReceiptDate(normalizedText);
  const paymentMethod = extractPaymentMethod(normalizedText);

  let subtotalMinor: number | null = null;
  let discountMinor: number | null = null;
  let serviceChargeMinor: number | null = null;
  let taxMinor: number | null = null;
  let tenderedMinor: number | null = null;
  let changeMinor: number | null = null;
  let cardPaidMinor: number | null = null;
  const totalCandidates: { value: number; priority: number; lineIdx: number }[] = [];

  let vatInclusiveHint = false;
  let vatableSalesMinor: number | null = null;
  let vatExemptMinor: number | null = null;
  let zeroRatedMinor: number | null = null;

  const applySummaryValue = (kind: SummaryFieldKind, val: number | null, lineIdx: number) => {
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
        if (val !== null) zeroRatedMinor = val;
        break;
      case 'change':
        if (val !== null) changeMinor = val;
        break;
      case 'tendered':
      case 'cash_bare':
        if (val !== null) tenderedMinor = val;
        break;
      case 'card_paid':
        if (val !== null && val > 0) cardPaidMinor = val;
        break;
      case 'discount':
        if (val !== null) discountMinor = (discountMinor ?? 0) + val;
        break;
      case 'service_charge':
        if (val !== null) serviceChargeMinor = (serviceChargeMinor ?? 0) + val;
        break;
      case 'tax':
        if (val !== null) taxMinor = val;
        break;
      case 'subtotal':
        if (val !== null) subtotalMinor = val;
        break;
      case 'total_high':
        if (val !== null && val > 0) totalCandidates.push({ value: val, priority: 100, lineIdx });
        break;
      case 'total_mid':
        if (val !== null && val > 0) totalCandidates.push({ value: val, priority: 85, lineIdx });
        break;
      case 'total_low':
        if (val !== null && val > 0) totalCandidates.push({ value: val, priority: 80, lineIdx });
        break;
      case 'amount_hint':
        if (val !== null && val > 0) totalCandidates.push({ value: val, priority: 70, lineIdx });
        break;
    }
  };

  // Track lines already paired by column-block or adjacent lookahead/lookbehind
  const tableHeaderLineIndices = findTableHeaderLineIndices(lines);
  const consumedLabelLines = new Set<number>();
  const consumedAmountLines = new Set<number>();
  const nonTotalSummaryLines = new Set<number>();
  const isNonTotalKind = (kind: SummaryFieldKind) =>
    kind === 'tax' ||
    kind === 'change' ||
    kind === 'discount' ||
    kind === 'vatable_sales' ||
    kind === 'vat_exempt' ||
    kind === 'zero_rated';
  let firstSummaryLineIdx: number | null = null;
  const noteSummaryIdx = (idx: number, kind: SummaryFieldKind) => {
    if (
      kind === 'subtotal' ||
      kind === 'total_high' ||
      kind === 'total_mid' ||
      kind === 'total_low' ||
      kind === 'vatable_sales' ||
      kind === 'vat_exempt' ||
      kind === 'zero_rated' ||
      kind === 'cash_bare' ||
      kind === 'tendered' ||
      kind === 'change' ||
      kind === 'card_paid'
    ) {
      if (firstSummaryLineIdx === null || idx < firstSummaryLineIdx) {
        firstSummaryLineIdx = idx;
      }
    }
  };

  const isSkippableFillerLine = (candidate: string): boolean => {
    const t = candidate.trim();
    if (!t) return true;
    if (isCurrencyOnlyLine(t)) return true;
    if (/^[\-*=_#.:/\\|\s]+$/.test(t)) return true;
    if (/^\(?\d+\s*items?\)?$/i.test(t)) return true;
    if (/^qty\s*[:#]?\s*\d+$/i.test(t)) return true;
    if (
      /^\(?(?:incl\.?\s*gst|incl\.?\s*vat|gst\s+incl|vat\s+incl\.?|vat\s+inclusive|sc\/pwd\/naa\/mov\/sp|sc\/pwd)\)?$/i.test(
        t
      )
    ) {
      return true;
    }
    return false;
  };

  // Pass 1: Column-grouped OCR blocks (Apple Vision & ML Kit frequently output
  // stacked label lines [SUBTOTAL, VAT, TOTAL, CASH, CHANGE] optionally followed
  // by separator or card metadata lines and stacked amounts [245.54, 29.46, 275.00, 500.00, 225.00]).
  for (let i = 0; i < lines.length; i += 1) {
    if (consumedLabelLines.has(i) || tableHeaderLineIndices.has(i)) continue;
    const labelBlock: { lineIdx: number; kind: SummaryFieldKind }[] = [];
    let j = i;
    while (j < lines.length) {
      if (tableHeaderLineIndices.has(j)) break;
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
      let skippedFillers = 0;
      while (k < lines.length && valueBlock.length < labelBlock.length) {
        const valLine = lines[k] ?? '';
        if (
          valueBlock.length === 0 &&
          skippedFillers < 6 &&
          (isSkippableFillerLine(valLine) || isCardOrReceiptMetaLine(valLine))
        ) {
          skippedFillers += 1;
          k += 1;
          continue;
        }
        if (isCurrencyOnlyLine(valLine)) {
          k += 1;
          continue;
        }
        const pure = parsePureMoneyLine(valLine, { allowBareInteger: true });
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
          applySummaryValue(lbl.kind, amt.val, lbl.lineIdx);
          noteSummaryIdx(lbl.lineIdx, lbl.kind);
          consumedLabelLines.add(lbl.lineIdx);
          consumedAmountLines.add(amt.lineIdx);
          if (isNonTotalKind(lbl.kind)) {
            nonTotalSummaryLines.add(lbl.lineIdx);
            nonTotalSummaryLines.add(amt.lineIdx);
          }
        }
        i = k - 1;
      }
    }
  }

  // Pass 2: Standard inline lines + adjacent split-line lookahead (skipping up to 3 short filler lines)
  const unpairedSummaryLabels: { lineIdx: number; kind: SummaryFieldKind }[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (consumedLabelLines.has(i) || consumedAmountLines.has(i) || tableHeaderLineIndices.has(i)) {
      continue;
    }
    const line = lines[i] ?? '';
    const lower = line.toLowerCase();
    const kind = classifySummaryLabel(lower);
    if (!kind) continue;

    consumedLabelLines.add(i);
    if (isNonTotalKind(kind)) nonTotalSummaryLines.add(i);
    noteSummaryIdx(i, kind);

    const allowIntCurrency =
      kind === 'total_high' ||
      kind === 'total_mid' ||
      kind === 'total_low' ||
      kind === 'subtotal' ||
      kind === 'cash_bare' ||
      kind === 'tendered' ||
      kind === 'card_paid' ||
      kind === 'change';
    let amounts = extractMoneyValues(line, { allowBareIntegerCurrency: allowIntCurrency });
    if (amounts.length === 0 && allowIntCurrency) {
      amounts = extractMoneyValues(line, { allowBareIntegerCurrency: true, allowBareInteger: true });
    }
    let val = amounts.length > 0 ? (amounts[amounts.length - 1] ?? null) : null;

    if (val === null) {
      // Lookahead up to 3 short filler lines
      let skipped = 0;
      let nextIdx = i + 1;
      while (nextIdx < lines.length && skipped < 3) {
        if (consumedAmountLines.has(nextIdx)) break;
        const cand = lines[nextIdx] ?? '';
        if (isSkippableFillerLine(cand)) {
          skipped += 1;
          nextIdx += 1;
          continue;
        }
        const nextVal = parsePureMoneyLine(cand, { allowBareInteger: allowIntCurrency });
        if (nextVal !== null) {
          val = nextVal;
          consumedAmountLines.add(nextIdx);
          if (isNonTotalKind(kind)) nonTotalSummaryLines.add(nextIdx);
        }
        break;
      }

      // Guarded Lookbehind 1: ONLY pair with i-1 if i-1 is an orphan pure-money line
      // NOT preceded by a product name line (prevents TOTAL from stealing the last item price!)
      if (val === null && i - 1 >= 0 && !consumedAmountLines.has(i - 1)) {
        const prevLine = lines[i - 1] ?? '';
        const prevPrevLine = i - 2 >= 0 ? (lines[i - 2] ?? '') : '';
        const prevVal = parsePureMoneyLine(prevLine, { allowBareInteger: allowIntCurrency });
        const prevLooksLikeItemPrice = Boolean(
          prevPrevLine && isLikelyProductNameLine(prevPrevLine)
        );
        if (prevVal !== null && !prevLooksLikeItemPrice) {
          val = prevVal;
          consumedAmountLines.add(i - 1);
          if (isNonTotalKind(kind)) nonTotalSummaryLines.add(i - 1);
        }
      }
    }

    if (val === null) {
      unpairedSummaryLabels.push({ lineIdx: i, kind });
    }
    applySummaryValue(kind, val, i);
  }

  // Pass 2.5: Recover scrambled summary footers where labels [SUBTOTAL, TAX, TOTAL, DEBIT CARD]
  // are separated from trailing pure-money values by card/auth/ref/footer lines.
  if (unpairedSummaryLabels.length >= 2) {
    const startSearchIdx = unpairedSummaryLabels[unpairedSummaryLabels.length - 1]!.lineIdx + 1;
    const trailingValues: { lineIdx: number; val: number }[] = [];
    for (let t = startSearchIdx; t < lines.length; t += 1) {
      if (consumedAmountLines.has(t) || tableHeaderLineIndices.has(t)) continue;
      const cand = lines[t] ?? '';
      if (isCardOrReceiptMetaLine(cand) || isSkippableFillerLine(cand)) continue;
      const pure = parsePureMoneyLine(cand);
      if (pure !== null && pure > 0) {
        trailingValues.push({ lineIdx: t, val: pure });
      }
    }
    if (trailingValues.length === unpairedSummaryLabels.length) {
      for (let idx = 0; idx < unpairedSummaryLabels.length; idx += 1) {
        const lbl = unpairedSummaryLabels[idx]!;
        const amt = trailingValues[idx]!;
        applySummaryValue(lbl.kind, amt.val, lbl.lineIdx);
        consumedAmountLines.add(amt.lineIdx);
        if (isNonTotalKind(lbl.kind)) {
          nonTotalSummaryLines.add(amt.lineIdx);
        }
      }
    }
  }

  // Extract itemized lines BEFORE final total resolution so item sums can corroborate or compute totals!
  // Also exclude the merchant header line so store names (e.g. "CORNER STORE") never pair with the first bare price.
  const consumedSummaryLines = new Set<number>([...consumedLabelLines, ...consumedAmountLines]);
  if (merchantName) {
    const normalizedMerchant = merchantName.toLowerCase();
    for (let i = 0; i < Math.min(6, lines.length); i += 1) {
      if (cleanMerchantName(lines[i] ?? '').toLowerCase() === normalizedMerchant) {
        consumedSummaryLines.add(i);
        break;
      }
    }
  }
  // Stop parsing line items at the summary footer boundary (only if summary starts after header area)
  const footerBoundaryIdx =
    firstSummaryLineIdx !== null && firstSummaryLineIdx >= Math.min(2, lines.length - 1)
      ? firstSummaryLineIdx
      : null;
  const items = extractLineItems(
    lines,
    categories,
    consumedSummaryLines,
    footerBoundaryIdx,
    tableHeaderLineIndices
  );
  const itemSum = items.reduce((s, item) => s + item.totalMinor, 0);
  const disc = discountMinor ?? 0;
  const svc = serviceChargeMinor ?? 0;
  const tax = taxMinor ?? 0;
  const expectedItemsIncl = items.length > 0 ? Math.max(0, itemSum - disc + svc) : null;
  const expectedItemsExcl = items.length > 0 ? Math.max(0, itemSum - disc + svc + tax) : null;
  const calculatedItemsTotalMinor =
    items.length > 0
      ? Math.max(0, vatInclusiveHint ? (expectedItemsIncl ?? 0) : (expectedItemsExcl ?? 0)) ||
        null
      : null;

  const expectedSubtotalIncl = subtotalMinor !== null ? Math.max(0, subtotalMinor - disc + svc) : null;
  const expectedSubtotalExcl =
    subtotalMinor !== null ? Math.max(0, subtotalMinor - disc + svc + tax) : null;
  const vatReconstructedMinor =
    vatableSalesMinor !== null
      ? Math.max(
          0,
          vatableSalesMinor +
            (vatExemptMinor ?? 0) +
            (zeroRatedMinor ?? 0) +
            (taxMinor !== null ? taxMinor : Math.round(vatableSalesMinor * 0.12)) -
            disc +
            svc
        )
      : null;
  const cashNetMinor =
    tenderedMinor !== null && changeMinor !== null && tenderedMinor > changeMinor
      ? tenderedMinor - changeMinor
      : null;

  // Collect all plausible standalone receipt monetary amounts (for chips & AI grounding)
  // AND a clean unlabeled item-price pool (excluding summary/tax/tender/change/negative lines).
  const plausibleInOrder: number[] = [];
  const unlabeledItemPrices: number[] = [];
  const plausibleSet = new Set<number>();
  const nonTaxFallbackSet = new Set<number>();
  for (const cand of totalCandidates) {
    if (cand.value >= 100 && cand.value <= 100_000_000) {
      plausibleSet.add(cand.value);
      nonTaxFallbackSet.add(cand.value);
    }
  }
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (
      /\b(?:tin|abn|tel|phone|mobile|min|ptu|sn|s\/n|serial|or\s*#|si\s*#|ref(?:erence)?\s*(?:no|#)|auth\s*(?:no|#)|card\s*#|tran\s*#|store\s*#|receipt\s*no|invoice\s*no|date|time|bir|permit|accred)\b/i.test(
        line
      )
    ) {
      continue;
    }
    if (isNegativeMoneyLine(line)) continue;
    const vals = extractMoneyValues(line, { allowBareIntegerCurrency: false });
    const isUnlabeledItemLine =
      !consumedLabelLines.has(i) &&
      !consumedAmountLines.has(i) &&
      !SKIP_ITEM_LINE.test(line) &&
      !isQtyDetailLine(line) &&
      (footerBoundaryIdx === null || i < footerBoundaryIdx);

    for (const v of vals) {
      if (v >= 100 && v <= 100_000_000) {
        plausibleInOrder.push(v);
        plausibleSet.add(v);
        if (!nonTotalSummaryLines.has(i)) {
          nonTaxFallbackSet.add(v);
        }
        if (isUnlabeledItemLine) {
          unlabeledItemPrices.push(v);
        }
      }
    }
  }
  const detectedAmountsMinor = Array.from(plausibleSet).sort((a, b) => b - a).slice(0, 8);
  const nonTaxFallbackAmounts = Array.from(nonTaxFallbackSet).sort((a, b) => b - a);

  // Corroborated scoring for labeled total candidates
  const scoreCandidate = (cand: { value: number; priority: number; lineIdx: number }): number => {
    let score = cand.priority;
    if (
      (expectedItemsIncl !== null && Math.abs(cand.value - expectedItemsIncl) <= 5) ||
      (expectedItemsExcl !== null && Math.abs(cand.value - expectedItemsExcl) <= 5)
    ) {
      score += 25;
    }
    if (cashNetMinor !== null && Math.abs(cand.value - cashNetMinor) <= 5) {
      score += 25;
    }
    if (cardPaidMinor !== null && Math.abs(cand.value - cardPaidMinor) <= 5) {
      score += 20;
    }
    if (
      (expectedSubtotalIncl !== null && Math.abs(cand.value - expectedSubtotalIncl) <= 5) ||
      (expectedSubtotalExcl !== null && Math.abs(cand.value - expectedSubtotalExcl) <= 5)
    ) {
      score += 15;
    }
    if (vatReconstructedMinor !== null && Math.abs(cand.value - vatReconstructedMinor) <= 5) {
      score += 15;
    }
    // Strongly penalize stray low candidates that are far below the printed subtotal without a large discount
    if (
      subtotalMinor !== null &&
      subtotalMinor > 0 &&
      cand.value < Math.round(subtotalMinor * 0.5) &&
      (discountMinor ?? 0) < Math.round(subtotalMinor * 0.4)
    ) {
      score -= 60;
    }
    // Slight preference for lower-on-receipt totals when priorities tie
    score += cand.lineIdx * 0.1;
    return score;
  };

  totalCandidates.sort((a, b) => scoreCandidate(b) - scoreCandidate(a));
  const topPriority = totalCandidates.reduce((m, c) => Math.max(m, c.priority), 0);
  const distinctTopTotals = Array.from(
    new Set(totalCandidates.filter((c) => c.priority >= topPriority - 10).map((c) => c.value))
  );

  let totalMinor: number | null = totalCandidates[0]?.value ?? null;
  let totalSource: TotalResolutionSource = totalMinor !== null ? 'labeled' : 'none';
  let totalEstimatedFallback = false;
  let totalCalculationSummary: string | null = null;
  let computedByFallback = false;

  if (totalMinor !== null) {
    if (
      items.length > 0 &&
      ((expectedItemsIncl !== null && Math.abs(totalMinor - expectedItemsIncl) <= 5) ||
        (expectedItemsExcl !== null && Math.abs(totalMinor - expectedItemsExcl) <= 5))
    ) {
      totalSource = 'labeled_verified';
      totalCalculationSummary = `Verified: ${items.length} ${items.length === 1 ? 'item matches' : 'items match'} printed total`;
    } else if (cashNetMinor !== null && Math.abs(totalMinor - cashNetMinor) <= 5) {
      totalSource = 'labeled_verified';
      totalCalculationSummary = 'Verified against Cash Tendered − Change';
    } else if (cardPaidMinor !== null && Math.abs(totalMinor - cardPaidMinor) <= 5) {
      totalSource = 'labeled_verified';
      totalCalculationSummary = 'Verified against Card / E-Wallet payment';
    }
  }

  // Guard against stray low total (e.g., an item price) when subtotal/card payment clearly exceeds it
  if (
    totalMinor !== null &&
    subtotalMinor !== null &&
    subtotalMinor > 0 &&
    totalMinor < Math.round(subtotalMinor * 0.5) &&
    (discountMinor ?? 0) < Math.round(subtotalMinor * 0.4)
  ) {
    const recovered =
      cardPaidMinor !== null && cardPaidMinor >= subtotalMinor - 5
        ? cardPaidMinor
        : vatInclusiveHint
          ? (expectedSubtotalIncl ?? subtotalMinor)
          : (expectedSubtotalExcl ?? subtotalMinor);
    if (recovered > 0) {
      warnings.push(
        `Replaced implausibly low total (${(totalMinor / 100).toFixed(2)}) with subtotal/payment total (${(recovered / 100).toFixed(2)}). Please verify.`
      );
      totalMinor = recovered;
      totalSource = cardPaidMinor === recovered ? 'card_paid' : 'subtotal_calc';
    }
  }

  // Missing-Total Calculation Engine (when TOTAL line is torn, faded, or missing)
  if (totalMinor === null) {
    // 1. Cash Tendered - Change
    if (cashNetMinor !== null && cashNetMinor > 0) {
      totalMinor = cashNetMinor;
      totalSource = 'cash_net';
      computedByFallback = true;
      totalCalculationSummary = 'Calculated from Cash Tendered − Change';
      warnings.push('Total was inferred from Cash Tendered minus Change. Please verify.');
    }
    // 2. Card / E-Wallet payment line
    else if (cardPaidMinor !== null && cardPaidMinor > 0) {
      totalMinor = cardPaidMinor;
      totalSource = 'card_paid';
      computedByFallback = true;
      totalCalculationSummary = 'Detected from Card / E-Wallet payment line';
      warnings.push('Total was taken from the card/payment line — please confirm.');
    }
    // 3. Subtotal + charges - discounts (+ exclusive tax)
    else if (subtotalMinor !== null && subtotalMinor > 0) {
      totalMinor = vatInclusiveHint ? (expectedSubtotalIncl ?? subtotalMinor) : (expectedSubtotalExcl ?? subtotalMinor);
      totalSource = 'subtotal_calc';
      computedByFallback = true;
      totalCalculationSummary = 'Calculated from Subtotal & charges';
      warnings.push('Total line was missing — calculated from Subtotal and charges.');
    }
    // 4. Full line-item calculation
    else if (calculatedItemsTotalMinor !== null && calculatedItemsTotalMinor > 0) {
      totalMinor = calculatedItemsTotalMinor;
      totalSource = 'items_calc';
      computedByFallback = true;
      const parts = [`Calculated from ${items.length} receipt ${items.length === 1 ? 'item' : 'items'}`];
      if (disc > 0) parts.push('− discount');
      if (svc > 0) parts.push('+ charges');
      if (!vatInclusiveHint && tax > 0) parts.push('+ tax');
      totalCalculationSummary = parts.join(' ');
      warnings.push('Total line was unreadable — calculated automatically from itemized lines.');
    }
    // 5. PH BIR VAT breakdown reconstruction
    else if (vatReconstructedMinor !== null && vatReconstructedMinor > 0) {
      totalMinor = vatReconstructedMinor;
      totalSource = 'vat_calc';
      computedByFallback = true;
      totalCalculationSummary = 'Calculated from VAT breakdown';
      warnings.push('Total line was missing — calculated from VATable Sales + VAT.');
    }
    // 6. Messy unlabeled numbers (never sum subtotal/tax/cash/change!)
    else {
      const subsetTotal = findSubsetSumTotal(unlabeledItemPrices.length >= 3 ? unlabeledItemPrices : plausibleInOrder);
      const inferredFromCash = inferTotalFromTenderAndChange(plausibleInOrder, itemSum);
      if (subsetTotal !== null) {
        totalMinor = subsetTotal;
        totalSource = 'subset_sum';
        computedByFallback = true;
        totalCalculationSummary = 'Matched total equal to sum of receipt amounts';
        warnings.push('Total label was unreadable — matched amount equal to sum of receipt items.');
      } else if (inferredFromCash !== null) {
        totalMinor = inferredFromCash;
        totalSource = 'cash_net';
        computedByFallback = true;
        totalCalculationSummary = 'Inferred from round cash payment minus change';
        warnings.push('Total label was unreadable — inferred from cash payment minus change.');
      } else if (unlabeledItemPrices.length >= 3) {
        const sumItems = unlabeledItemPrices.reduce((s, v) => s + v, 0);
        if (sumItems > 0 && sumItems <= 100_000_000) {
          totalMinor = sumItems;
          totalSource = 'unlabeled_sum';
          computedByFallback = true;
          totalCalculationSummary = `Calculated by summing ${unlabeledItemPrices.length} item prices`;
          warnings.push('No total label found — summed detected item prices. Please verify.');
        }
      } else if (nonTaxFallbackAmounts.length > 0) {
        totalMinor = nonTaxFallbackAmounts[0] ?? null;
        totalSource = 'largest_guess';
        totalEstimatedFallback = true;
        warnings.push(
          'Total was estimated from detected receipt amounts — please verify before saving.'
        );
      }
    }
  }

  if (distinctTopTotals.length > 1) {
    warnings.push(
      `Multiple possible totals detected (${distinctTopTotals.map((v) => (v / 100).toFixed(2)).join(', ')}). Please confirm the final total.`
    );
  }

  // If subtotal is printed AND explicit VAT is printed alongside vatableSales, check if VAT is inclusive
  if (vatableSalesMinor !== null && taxMinor !== null && totalMinor !== null) {
    const sumIncl = vatableSalesMinor + taxMinor + (vatExemptMinor ?? 0) - disc;
    if (Math.abs(sumIncl - totalMinor) <= 5) {
      vatInclusiveHint = true;
    }
  }

  // Mathematical consistency check
  let mathCheckPassed: boolean | null = null;
  if (computedByFallback && calculatedItemsTotalMinor !== null && totalMinor === calculatedItemsTotalMinor) {
    mathCheckPassed = true;
  } else if (items.length > 0 && totalMinor !== null) {
    const expectedInclusive = itemSum - disc + svc;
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
    const expectedIncl = subtotalMinor - disc + svc;
    const expectedExcl = subtotalMinor - disc + svc + tax;
    if (Math.abs(expectedIncl - totalMinor) <= 5 || Math.abs(expectedExcl - totalMinor) <= 5) {
      mathCheckPassed = true;
    } else {
      mathCheckPassed = false;
      warnings.push(
        `Subtotal (${(subtotalMinor / 100).toFixed(2)}) plus tax/charges does not match the printed final total (${(totalMinor / 100).toFixed(2)}). Please verify.`
      );
    }
  }
  if (cardPaidMinor !== null && totalMinor !== null && Math.abs(cardPaidMinor - totalMinor) > 5) {
    mathCheckPassed = false;
    warnings.push(
      `Card payment amount (${(cardPaidMinor / 100).toFixed(2)}) does not match the detected total (${(totalMinor / 100).toFixed(2)}). Please verify.`
    );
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
    totalSource,
    tenderedMinor,
    changeMinor,
    cardPaidMinor,
    paymentMethod,
    items,
    competingTotalsMinor: distinctTopTotals,
    detectedAmountsMinor,
    calculatedItemsTotalMinor,
    totalCalculationSummary,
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
  let totalCalculationSummary = det.totalCalculationSummary;
  const candidateAmountsSet = new Set<number>(det.detectedAmountsMinor);

  if (aiOutput) {
    extractionEngine = 'executorch_llm';
    const normalizedOcr = normalizeMessyOcrText(ocr.text);
    const footerDates = extractBirFooterDates(normalizedOcr);
    const ocrMoneyPool = new Set<number>(det.detectedAmountsMinor);
    for (const l of normalizedOcr.split(/\r?\n/)) {
      for (const v of extractMoneyValues(l, { allowBareIntegerCurrency: true })) {
        ocrMoneyPool.add(v);
      }
      if (
        !isBirPermitFooterLine(l) &&
        !/\b(?:tin|abn|tel|phone|mobile|date|time|serial|invoice\s*no|receipt\s*no|ref\s*(?:no|#)|auth\s*(?:no|#)|card\s*#|tran\s*#|store\s*#|bks)\b/i.test(
          l
        )
      ) {
        for (const v of extractMoneyValues(l, {
          allowBareIntegerCurrency: true,
          allowBareInteger: true,
        })) {
          ocrMoneyPool.add(v);
        }
      }
    }
    const cashNet =
      det.tenderedMinor !== null &&
      det.changeMinor !== null &&
      det.tenderedMinor > det.changeMinor
        ? det.tenderedMinor - det.changeMinor
        : null;
    if (cashNet !== null) ocrMoneyPool.add(cashNet);
    if (det.calculatedItemsTotalMinor !== null) ocrMoneyPool.add(det.calculatedItemsTotalMinor);

    const matchesPool = (val: number) => {
      for (const p of ocrMoneyPool) {
        if (Math.abs(p - val) <= 5) return true;
      }
      return false;
    };

    if (
      documentType === 'unknown' &&
      aiOutput.document_type !== 'unknown' &&
      !(transactionType === 'expense' && aiOutput.document_type === 'income_receipt') &&
      !(
        transactionType === 'income' &&
        (aiOutput.document_type === 'expense_receipt' ||
          aiOutput.document_type === 'utility_bill')
      )
    ) {
      documentType = aiOutput.document_type;
    }
    if (
      aiOutput.merchant &&
      !merchantName &&
      !isBoilerplateLine(aiOutput.merchant) &&
      !isAddressOrLocationLine(aiOutput.merchant)
    ) {
      merchantName = aiOutput.merchant;
    }
    if (
      aiOutput.transaction_date &&
      !transactionDate &&
      isValidDateString(aiOutput.transaction_date) &&
      !footerDates.has(aiOutput.transaction_date)
    ) {
      transactionDate = aiOutput.transaction_date;
      missingFields.delete('transaction_date');
    }
    if (aiOutput.currency && !currencyRecognized && SUPPORTED_CURRENCY_CODES.has(aiOutput.currency)) {
      currencyCode = aiOutput.currency;
      currencyRecognized = true;
    }
    if (aiOutput.payment_method && !paymentMethod) paymentMethod = aiOutput.payment_method;

    const groundAiMoney = (raw: number | null): number | null => {
      if (raw === null || raw <= 0) return null;
      if (matchesPool(raw)) return raw;
      if (matchesPool(raw * 100)) return raw * 100;
      return null;
    };

    if (aiOutput.subtotal_minor !== null && subtotalMinor === null) {
      const groundedSub = groundAiMoney(aiOutput.subtotal_minor);
      if (groundedSub !== null && (totalMinor === null || groundedSub <= totalMinor * 1.5)) {
        subtotalMinor = groundedSub;
      }
    }
    if (aiOutput.discount_minor !== null && discountMinor === null) {
      const groundedDisc = groundAiMoney(aiOutput.discount_minor);
      if (groundedDisc !== null && (totalMinor === null || groundedDisc <= totalMinor * 2)) {
        discountMinor = groundedDisc;
      }
    }
    if (aiOutput.tax_minor !== null && taxMinor === null) {
      const groundedTax = groundAiMoney(aiOutput.tax_minor);
      if (groundedTax !== null && (totalMinor === null || groundedTax <= totalMinor * 0.5)) {
        taxMinor = groundedTax;
      }
    }
    if (aiOutput.notes) notes = aiOutput.notes;

    // Grounding & 100× scale repair for local LLM totals
    if (aiOutput.total_minor !== null && aiOutput.total_minor > 0) {
      // Repair 100× under-scaled integer from small LLMs (e.g., 275 meaning ₱275.00 instead of 27500)
      let aiTotal = aiOutput.total_minor;
      if (!matchesPool(aiTotal) && matchesPool(aiTotal * 100)) {
        aiTotal = aiTotal * 100;
      }

      const isGrounded = matchesPool(aiTotal);
      const isFalsePaymentTotal =
        det.tenderedMinor !== null &&
        det.changeMinor !== null &&
        det.changeMinor > 0 &&
        Math.abs(aiTotal - det.tenderedMinor) <= 5;
      const isJustChangeOrTax =
        (det.changeMinor !== null && det.changeMinor > 0 && Math.abs(aiTotal - det.changeMinor) <= 2) ||
        (det.taxMinor !== null && det.taxMinor > 0 && Math.abs(aiTotal - det.taxMinor) <= 2);

      const isWeakFallback =
        det.totalSource === 'unlabeled_sum' ||
        det.totalSource === 'largest_guess' ||
        det.totalSource === 'none';

      if (isGrounded) {
        candidateAmountsSet.add(aiTotal);
      }

      if (totalMinor === null) {
        if (isGrounded) {
          totalMinor = aiTotal;
          missingFields.delete('total');
          totalCalculationSummary = 'Extracted by Local AI & verified against receipt text';
        } else {
          warnings.push(
            `Local AI suggested ${(aiTotal / 100).toFixed(2)}, which could not be verified on the receipt. Please enter the total manually.`
          );
        }
      } else if (Math.abs(aiTotal - totalMinor) > 1) {
        if (isWeakFallback && isGrounded && !isFalsePaymentTotal && !isJustChangeOrTax) {
          totalMinor = aiTotal;
          missingFields.delete('total');
          totalCalculationSummary = 'Selected Local AI total (verified in receipt text)';
        } else if (!isGrounded) {
          warnings.push(
            `Local AI suggested unverified total (${(aiTotal / 100).toFixed(2)}); kept detected receipt total (${(totalMinor / 100).toFixed(2)}).`
          );
        } else {
          warnings.push(
            `AI suggested total (${(aiTotal / 100).toFixed(2)}) differs from detected receipt total (${(totalMinor / 100).toFixed(2)}). Please confirm.`
          );
        }
      }
    }

    // Respect explicit user scanMode override; only consult AI type in Auto mode when uncertain.
    if (scanMode === 'auto' && transactionTypeUncertain && aiOutput.transaction_type !== 'unknown') {
      transactionType = aiOutput.transaction_type;
      transactionTypeUncertain = false;
    }

    if (items.length === 0 && aiOutput.items.length > 0) {
      let cleanAiItems = stripRepetitionLoopItems(aiOutput.items, totalMinor);
      const lowerOcr = normalizedOcr.toLowerCase();
      cleanAiItems = cleanAiItems.filter((it) => {
        const priceGrounded = matchesPool(it.total_minor) || matchesPool(it.total_minor * 100);
        const words = it.name
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 3);
        const wordGrounded = words.some((w) => lowerOcr.includes(w));
        return priceGrounded && wordGrounded;
      });
      const cleanSum = cleanAiItems.reduce((s, it) => s + it.total_minor, 0);
      if (totalMinor !== null && totalMinor > 0 && cleanSum > totalMinor * 1.5) {
        cleanAiItems = [];
      }
      if (cleanAiItems.length > 0) {
        items = cleanAiItems.map((it) => {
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
    }

    for (const w of aiOutput.warnings) warnings.push(w);
    for (const f of aiOutput.missing_fields) missingFields.add(f);
  }

  // Enforce documentType <-> transactionType consistency
  if (transactionType === 'expense' && documentType === 'income_receipt') {
    documentType = 'expense_receipt';
  } else if (
    transactionType === 'income' &&
    (documentType === 'expense_receipt' || documentType === 'utility_bill')
  ) {
    documentType = 'income_receipt';
  }

  // Recompute mathematical consistency AFTER all AI reconciliation updates
  let finalMathCheckPassed = det.mathCheckPassed;
  if (totalMinor !== null) {
    const finalDisc = discountMinor ?? 0;
    const finalSvc = serviceChargeMinor ?? 0;
    const finalTax = taxMinor ?? 0;
    if (subtotalMinor !== null) {
      const expIncl = subtotalMinor - finalDisc + finalSvc;
      const expExcl = subtotalMinor - finalDisc + finalSvc + finalTax;
      if (Math.abs(expIncl - totalMinor) > 5 && Math.abs(expExcl - totalMinor) > 5) {
        finalMathCheckPassed = false;
      }
    }
    if (det.cardPaidMinor !== null && Math.abs(det.cardPaidMinor - totalMinor) > 5) {
      finalMathCheckPassed = false;
    }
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
    mathCheckPassed: finalMathCheckPassed,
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
    mathCheckPassed: finalMathCheckPassed,
    competingTotalsMinor: det.competingTotalsMinor,
    detectedAmountsMinor: Array.from(candidateAmountsSet).sort((a, b) => b - a).slice(0, 8),
    calculatedItemsTotalMinor: det.calculatedItemsTotalMinor,
    totalCalculationSummary,
    confidence,
    duplicates,
  };
}
