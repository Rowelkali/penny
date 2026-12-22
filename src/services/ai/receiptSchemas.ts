import { z } from 'zod';
import type { ReceiptAiOutput } from '@/types/models';

export const ReceiptAiItemSchema = z.object({
  name: z.string().trim().min(1).max(160),
  quantity: z.number().finite().positive().default(1),
  unit_price_minor: z.number().int().nonnegative().nullable().default(null),
  total_minor: z.number().int().nonnegative(),
  suggested_category: z.string().trim().min(1).max(60).nullable().default(null),
});

export const ReceiptAiOutputSchema = z.object({
  document_type: z
    .enum([
      'expense_receipt',
      'income_receipt',
      'invoice',
      'payment_confirmation',
      'utility_bill',
      'unknown',
    ])
    .default('unknown'),
  merchant: z.string().trim().min(1).max(120).nullable().default(null),
  transaction_type: z.enum(['expense', 'income', 'unknown']).default('unknown'),
  transaction_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/)
    .nullable()
    .default(null),
  subtotal_minor: z.number().int().nonnegative().nullable().default(null),
  discount_minor: z.number().int().nonnegative().nullable().default(null),
  tax_minor: z.number().int().nonnegative().nullable().default(null),
  total_minor: z.number().int().nonnegative().nullable().default(null),
  payment_method: z.string().trim().max(60).nullable().default(null),
  items: z.array(ReceiptAiItemSchema).default([]),
  suggested_category: z.string().trim().max(60).nullable().default(null),
  notes: z.string().trim().max(400).nullable().default(null),
  missing_fields: z.array(z.string()).default([]),
  warnings: z.array(z.string()).default([]),
});

export interface AiJsonValidationResult {
  ok: true;
  data: ReceiptAiOutput;
}

export interface AiJsonValidationError {
  ok: false;
  error: string;
}

/**
 * Parses a numeric or currency-formatted string (e.g. "₱54.08", "$1,250.00", 54.08)
 * into a finite number, or null if invalid/negative.
 */
function parseRawNumericValue(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : null;
  }
  if (typeof raw === 'string') {
    const cleaned = raw
      .trim()
      .replace(/[₱$€£¥₩₹\s]/g, '')
      .replace(/^(?:PHP|USD|AUD|SGD|CAD|EUR|GBP|JPY|KRW|INR|P)/i, '')
      .replace(/,/g, '');
    if (!cleaned || !/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
    const num = Number(cleaned);
    return Number.isFinite(num) && num >= 0 ? num : null;
  }
  return null;
}

/**
 * Converts major decimal fields (e.g. `"total": 54.08` or `"total": "₱54.08"`)
 * OR minor fields (including accidental float `"total_minor": 54.08`) into
 * integer minor units before strict Zod validation.
 */
function coerceMoneyFieldToMinor(rawMajor: unknown, rawMinor: unknown): unknown {
  if (rawMinor !== undefined && rawMinor !== null && rawMinor !== '') {
    const num = parseRawNumericValue(rawMinor);
    if (num === null) return rawMinor; // let Zod reject invalid types/negatives
    // Small local LLMs often write major decimal floats inside *_minor (e.g. 54.08 instead of 5408)
    if (!Number.isInteger(num)) {
      return Math.round(num * 100);
    }
    return num;
  }
  if (rawMajor !== undefined && rawMajor !== null && rawMajor !== '') {
    const num = parseRawNumericValue(rawMajor);
    if (num === null) return rawMajor;
    return Math.round(num * 100);
  }
  return null;
}

/**
 * Attempts soft repair of trailing commas and truncated closing brackets/braces
 * when a small local LLM hits its token limit mid-JSON.
 */
function tryParseJsonSoft(candidate: string): { ok: true; value: unknown } | { ok: false } {
  const cleaned = candidate.replace(/,\s*([}\]])/g, '$1');
  try {
    return { ok: true, value: JSON.parse(cleaned) };
  } catch {
    // Attempt closing unclosed brackets/braces softly for truncated outputs
    const stack: string[] = [];
    let inString = false;
    let escape = false;
    for (let i = 0; i < cleaned.length; i += 1) {
      const ch = cleaned[i];
      if (escape) {
        escape = false;
        continue;
      }
      if (ch === '\\') {
        escape = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;
      if (ch === '{') stack.push('}');
      else if (ch === '[') stack.push(']');
      else if ((ch === '}' || ch === ']') && stack[stack.length - 1] === ch) {
        stack.pop();
      }
    }
    if (inString || stack.length === 0) return { ok: false };
    const trimmedTail = cleaned.replace(/[,:\s]+$/, '');
    const repaired = `${trimmedTail}${stack.reverse().join('')}`;
    try {
      return { ok: true, value: JSON.parse(repaired.replace(/,\s*([}\]])/g, '$1')) };
    } catch {
      return { ok: false };
    }
  }
}

const PLACEHOLDER_OR_HEADER_ITEM_RE =
  /^(?:item\s+description|nature\s+of\s+service|description|particulars|registered\s+name|business\s+name|business\s+address|sold\s+to|customer\s+name|client\s+name|buyer|quantity|qty|unit\s+price|unit\s+cost|amount|price|total|sub\s*total|subtotal|vat|less\s*:?\s*vat|add\s*:?\s*vat|discount|withholding\s+tax|cash\s+invoice|charge\s+invoice|sales\s+invoice|official\s+receipt|signature|cashier|authorized\s+person|tin|bir\s+atp|printing\s+press|accreditation|date\s+issued|solo\s+parent|sc\/pwd|example\s+product|product\s+name|item\s+name|sample\s+item|n\/a|none|null|unknown)$/i;

const FUZZY_FORM_NAME_LABEL_RE =
  /\b(?:reg\w*|rev\w*|cust\w*|bus\w*|comp\w*|buy\w*)\s+name\b/i;

const FUZZY_ED_NAME_LABEL_RE = /^[a-z]{5,12}ed\s+name$/i;

const FORM_HEADER_FRAGMENT_RE =
  /\b(?:item\s+description|nature\s+of\s+service|registered\s+name|business\s+address|sold\s+to|unit\s+price|date\s+of\s+accreditation|bir\s+atp|printing\s+press|solo\s+parent\s+id|authorized\s+person)\b/i;

/**
 * Returns true when an extracted line-item name is blank, has fewer than 2 letters,
 * or matches a pre-printed form column header / BIR boilerplate / LLM placeholder.
 */
export function isPlaceholderOrFormHeaderItem(name: string): boolean {
  const cleaned = name
    .replace(/[\s:;,.\-_/\\|()]+/g, ' ')
    .trim();
  if (!cleaned) return true;
  const letterCount = (cleaned.match(/[a-zA-Z]/g) ?? []).length;
  if (letterCount < 2) return true;
  if (PLACEHOLDER_OR_HEADER_ITEM_RE.test(cleaned)) return true;
  if (FUZZY_FORM_NAME_LABEL_RE.test(cleaned)) return true;
  if (FUZZY_ED_NAME_LABEL_RE.test(cleaned)) return true;
  if (FORM_HEADER_FRAGMENT_RE.test(cleaned)) return true;
  return false;
}

/**
 * Removes placeholder/form-header items, non-positive items, and small-LLM
 * repetition loops (e.g. "Item Description ₱250.00" repeated 6+ times).
 */
export function stripRepetitionLoopItems<
  T extends { name: string; total_minor?: number; totalMinor?: number }
>(items: T[], referenceTotalMinor?: number | null): T[] {
  const filtered = items.filter((item) => {
    const price = item.total_minor ?? item.totalMinor ?? 0;
    if (!Number.isFinite(price) || price <= 0) return false;
    if (isPlaceholderOrFormHeaderItem(item.name)) return false;
    return true;
  });

  if (filtered.length < 3) return filtered;

  const keyFor = (item: T) => {
    const price = item.total_minor ?? item.totalMinor ?? 0;
    return `${item.name.toLowerCase().replace(/\s+/g, ' ').trim()}::${price}`;
  };

  const counts = new Map<string, number>();
  const maxRun = new Map<string, number>();
  let prevKey = '';
  let currentRun = 0;
  let totalSum = 0;

  for (const item of filtered) {
    const key = keyFor(item);
    const price = item.total_minor ?? item.totalMinor ?? 0;
    totalSum += price;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    if (key === prevKey) {
      currentRun += 1;
    } else {
      prevKey = key;
      currentRun = 1;
    }
    if (currentRun > (maxRun.get(key) ?? 0)) {
      maxRun.set(key, currentRun);
    }
  }

  const exceedsTotal =
    typeof referenceTotalMinor === 'number' &&
    referenceTotalMinor > 0 &&
    totalSum > referenceTotalMinor * 1.35;

  const loopedKeys = new Set<string>();
  for (const [key, count] of counts.entries()) {
    if ((maxRun.get(key) ?? 0) >= 3 || (count >= 3 && exceedsTotal)) {
      loopedKeys.add(key);
    }
  }

  if (loopedKeys.size === 0) return filtered;
  return filtered.filter((item) => !loopedKeys.has(keyFor(item)));
}

function normalizeAiPayload(parsed: unknown): unknown {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return parsed;
  const obj = parsed as Record<string, unknown>;

  const coercedTotalMinor = coerceMoneyFieldToMinor(
    obj.total ?? obj.grand_total ?? obj.total_due ?? obj.amount_due,
    obj.total_minor
  );

  const rawNormalizedItems = Array.isArray(obj.items)
    ? obj.items
        .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
        .map((it) => {
          const totalMinor = coerceMoneyFieldToMinor(
            it.total ?? it.price ?? it.amount,
            it.total_minor
          );
          const unitMinor = coerceMoneyFieldToMinor(it.unit_price, it.unit_price_minor);
          const rawQty = parseRawNumericValue(it.quantity ?? it.qty);
          return {
            name: typeof it.name === 'string' ? it.name : '',
            quantity: rawQty && rawQty > 0 ? rawQty : 1,
            unit_price_minor: unitMinor,
            total_minor: totalMinor,
            suggested_category:
              typeof it.suggested_category === 'string' ? it.suggested_category : null,
          };
        })
        .filter(
          (it): it is typeof it & { total_minor: number } =>
            it.name.trim().length > 0 && typeof it.total_minor === 'number'
        )
    : [];

  const normalizedItems = stripRepetitionLoopItems(
    rawNormalizedItems,
    typeof coercedTotalMinor === 'number' ? coercedTotalMinor : null
  );

  return {
    document_type: obj.document_type ?? 'unknown',
    merchant: typeof obj.merchant === 'string' && obj.merchant.trim() ? obj.merchant : null,
    transaction_type: obj.transaction_type ?? 'unknown',
    transaction_date:
      typeof obj.transaction_date === 'string' && obj.transaction_date.trim()
        ? obj.transaction_date.trim()
        : null,
    currency:
      typeof obj.currency === 'string' && obj.currency.trim() ? obj.currency.trim() : null,
    subtotal_minor: coerceMoneyFieldToMinor(obj.subtotal, obj.subtotal_minor),
    discount_minor: coerceMoneyFieldToMinor(obj.discount, obj.discount_minor),
    tax_minor: coerceMoneyFieldToMinor(obj.tax ?? obj.vat ?? obj.gst, obj.tax_minor),
    total_minor: coercedTotalMinor,
    payment_method:
      typeof obj.payment_method === 'string' && obj.payment_method.trim()
        ? obj.payment_method
        : null,
    items: normalizedItems,
    suggested_category:
      typeof obj.suggested_category === 'string' && obj.suggested_category.trim()
        ? obj.suggested_category
        : null,
    notes: typeof obj.notes === 'string' && obj.notes.trim() ? obj.notes : null,
    missing_fields: Array.isArray(obj.missing_fields)
      ? obj.missing_fields.filter((f): f is string => typeof f === 'string')
      : [],
    warnings: Array.isArray(obj.warnings)
      ? obj.warnings.filter((w): w is string => typeof w === 'string')
      : [],
  };
}

/**
 * Safely strips optional markdown fences around JSON generated by a local LLM,
 * normalizes major-decimal vs minor-unit monetary fields, repairs minor truncation,
 * and strictly validates every field with Zod.
 */
export function parseAndValidateAiJson(
  rawOutput: string
): AiJsonValidationResult | AiJsonValidationError {
  const trimmed = rawOutput.trim();
  if (!trimmed) {
    return { ok: false, error: 'Local AI returned an empty response.' };
  }

  let candidate = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  // If the model wrapped JSON in extra prose, extract from first '{' to last '}' (or end if truncated)
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidate = candidate.slice(firstBrace, lastBrace + 1);
  } else if (firstBrace >= 0) {
    candidate = candidate.slice(firstBrace);
  }

  const parsedResult = tryParseJsonSoft(candidate);
  if (!parsedResult.ok) {
    return { ok: false, error: 'Local AI output was not valid JSON.' };
  }

  const normalized = normalizeAiPayload(parsedResult.value);
  const checked = ReceiptAiOutputSchema.safeParse(normalized);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    return {
      ok: false,
      error: `Invalid AI JSON schema: ${issue?.path.join('.') || 'root'} — ${issue?.message || 'mismatch'}`,
    };
  }

  return { ok: true, data: checked.data };
}
