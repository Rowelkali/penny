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

function normalizeAiPayload(parsed: unknown): unknown {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return parsed;
  const obj = parsed as Record<string, unknown>;

  const normalizedItems = Array.isArray(obj.items)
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
        .filter((it) => it.name.trim().length > 0 && typeof it.total_minor === 'number')
    : [];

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
    total_minor: coerceMoneyFieldToMinor(
      obj.total ?? obj.grand_total ?? obj.total_due ?? obj.amount_due,
      obj.total_minor
    ),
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
