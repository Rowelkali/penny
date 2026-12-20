import type {
  DuplicateDetectionResult,
  DuplicateMatch,
  ReceiptRecord,
  Transaction,
  TransactionType,
} from '@/types/models';

export interface DuplicateCandidate {
  imageHash?: string | null;
  merchantName?: string | null;
  transactionDate?: string | null;
  amountMinor?: number | null;
  currencyCode?: string | null;
  type?: TransactionType;
  excludeReceiptId?: string | null;
  excludeTransactionId?: string | null;
}

function normalizeMerchant(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(inc|corp|ltd|llc|co|store|branch|philippines|ph|the)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function bigrams(str: string): string[] {
  const clean = str.replace(/\s+/g, '');
  if (clean.length < 2) return clean.length === 1 ? [clean] : [];
  const result: string[] = [];
  for (let i = 0; i < clean.length - 1; i += 1) {
    result.push(clean.slice(i, i + 2));
  }
  return result;
}

/**
 * Sorensen–Dice similarity (0..1) on normalized merchant names.
 */
export function computeMerchantSimilarity(a?: string | null, b?: string | null): number {
  const na = normalizeMerchant(a);
  const nb = normalizeMerchant(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) return 0.86;

  const ba = bigrams(na);
  const bb = bigrams(nb);
  if (ba.length === 0 || bb.length === 0) return 0;

  const counts = new Map<string, number>();
  for (const g of ba) counts.set(g, (counts.get(g) ?? 0) + 1);
  let overlap = 0;
  for (const g of bb) {
    const c = counts.get(g) ?? 0;
    if (c > 0) {
      overlap += 1;
      counts.set(g, c - 1);
    }
  }
  return (2 * overlap) / (ba.length + bb.length);
}

function dateDiffDays(a?: string | null, b?: string | null): number | null {
  if (!a || !b) return null;
  const da = Date.parse(`${a}T00:00:00Z`);
  const db = Date.parse(`${b}T00:00:00Z`);
  if (Number.isNaN(da) || Number.isNaN(db)) return null;
  return Math.abs(Math.round((da - db) / 86_400_000));
}

/**
 * Detects exact and fuzzy duplicate receipts across both saved Receipt records
 * and existing Transactions (e.g., manually entered purchases).
 */
export function detectDuplicateReceipt(
  candidate: DuplicateCandidate,
  existingReceipts: ReceiptRecord[],
  existingTransactions: Transaction[]
): DuplicateDetectionResult {
  const matches: DuplicateMatch[] = [];
  const seenKeys = new Set<string>();

  const pushMatch = (match: DuplicateMatch) => {
    const key = match.transactionId
      ? `tx:${match.transactionId}`
      : match.receiptId
        ? `rc:${match.receiptId}`
        : `m:${match.title}:${match.transactionDate}:${match.amountMinor}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    matches.push(match);
  };

  // 1. Check against stored receipts (exact image hash + exact/fuzzy metadata)
  for (const r of existingReceipts) {
    if (candidate.excludeReceiptId && r.id === candidate.excludeReceiptId) continue;
    const linkedTx = r.transactionId
      ? existingTransactions.find((t) => t.id === r.transactionId)
      : undefined;

    if (candidate.imageHash && r.imageHash && candidate.imageHash === r.imageHash) {
      pushMatch({
        transactionId: r.transactionId,
        receiptId: r.id,
        score: 1,
        matchType: 'image_hash',
        reasons: ['Identical receipt image already saved'],
        title: linkedTx?.title ?? r.merchantName ?? 'Saved receipt',
        amountMinor: linkedTx?.amountMinor ?? r.amountMinor ?? 0,
        transactionDate: linkedTx?.transactionDate ?? r.transactionDate ?? r.createdAt.slice(0, 10),
        type: linkedTx?.type ?? (r.documentType === 'income_receipt' ? 'income' : 'expense'),
      });
      continue;
    }

    if (
      candidate.amountMinor &&
      r.amountMinor === candidate.amountMinor &&
      candidate.currencyCode &&
      r.currencyCode.toUpperCase() === candidate.currencyCode.toUpperCase()
    ) {
      const diff = dateDiffDays(candidate.transactionDate, r.transactionDate);
      const sim = computeMerchantSimilarity(candidate.merchantName, r.merchantName);

      if (diff === 0 && sim >= 0.8) {
        pushMatch({
          transactionId: r.transactionId,
          receiptId: r.id,
          score: 0.95,
          matchType: 'exact',
          reasons: ['Same merchant, date, amount, and currency'],
          title: linkedTx?.title ?? r.merchantName ?? 'Saved receipt',
          amountMinor: r.amountMinor,
          transactionDate: r.transactionDate ?? r.createdAt.slice(0, 10),
          type: linkedTx?.type ?? (r.documentType === 'income_receipt' ? 'income' : 'expense'),
        });
      } else if (diff !== null && diff <= 1 && sim >= 0.55) {
        pushMatch({
          transactionId: r.transactionId,
          receiptId: r.id,
          score: 0.82,
          matchType: 'fuzzy',
          reasons: [
            diff === 0
              ? 'Same date and amount with similar merchant'
              : 'Same amount and similar merchant within 1 day',
          ],
          title: linkedTx?.title ?? r.merchantName ?? 'Saved receipt',
          amountMinor: r.amountMinor,
          transactionDate: r.transactionDate ?? r.createdAt.slice(0, 10),
          type: linkedTx?.type ?? (r.documentType === 'income_receipt' ? 'income' : 'expense'),
        });
      }
    }
  }

  // 2. Check against existing transactions (catches duplicates entered manually)
  if (candidate.amountMinor && candidate.amountMinor > 0) {
    for (const tx of existingTransactions) {
      if (candidate.excludeTransactionId && tx.id === candidate.excludeTransactionId) continue;
      if (tx.amountMinor !== candidate.amountMinor) continue;

      const diff = dateDiffDays(candidate.transactionDate, tx.transactionDate);
      const sim = computeMerchantSimilarity(candidate.merchantName, tx.title);

      if (diff === 0 && sim >= 0.8) {
        pushMatch({
          transactionId: tx.id,
          receiptId: tx.receiptId,
          score: 0.95,
          matchType: 'exact',
          reasons: ['Matches existing transaction (merchant, date, and amount)'],
          title: tx.title,
          amountMinor: tx.amountMinor,
          transactionDate: tx.transactionDate,
          type: tx.type,
        });
      } else if (diff !== null && diff <= 1 && sim >= 0.55) {
        pushMatch({
          transactionId: tx.id,
          receiptId: tx.receiptId,
          score: 0.8,
          matchType: 'fuzzy',
          reasons: [
            diff === 0
              ? 'Same date and amount with similar title'
              : 'Same amount and similar title within 1 day',
          ],
          title: tx.title,
          amountMinor: tx.amountMinor,
          transactionDate: tx.transactionDate,
          type: tx.type,
        });
      } else if (diff === 0 && (!candidate.type || tx.type === candidate.type)) {
        pushMatch({
          transactionId: tx.id,
          receiptId: tx.receiptId,
          score: 0.72,
          matchType: 'fuzzy',
          reasons: ['Same date, amount, and transaction type'],
          title: tx.title,
          amountMinor: tx.amountMinor,
          transactionDate: tx.transactionDate,
          type: tx.type,
        });
      }
    }
  }

  matches.sort((a, b) => b.score - a.score);
  return {
    hasPotentialDuplicate: matches.length > 0,
    matches,
  };
}
