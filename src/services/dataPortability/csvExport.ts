import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { TransactionWithDetails } from '@/types/models';
import { minorToCsvDecimal } from '@/utils/currency';
import { getTodayString } from '@/utils/dates';

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Generates an RFC 4180 compliant CSV with UTF-8 BOM for spreadsheet compatibility.
 */
export function generateTransactionsCsv(
  transactions: readonly TransactionWithDetails[],
  currencyCode: string
): string {
  const headers = [
    'ID',
    'Date',
    'Type',
    'Title',
    'Category',
    'Wallet',
    'Amount',
    'Currency',
    'Notes',
  ];

  const lines = [headers.join(',')];

  for (const tx of transactions) {
    const signedMinor = tx.type === 'income' ? tx.amountMinor : -tx.amountMinor;
    const row = [
      tx.id,
      tx.transactionDate,
      tx.type,
      tx.title,
      tx.categoryName,
      tx.walletName,
      minorToCsvDecimal(signedMinor),
      currencyCode,
      tx.notes ?? '',
    ].map((cell) => escapeCsvCell(String(cell)));
    lines.push(row.join(','));
  }

  // Prepend UTF-8 BOM so Excel/Sheets renders currency & international characters cleanly
  return `\uFEFF${lines.join('\r\n')}`;
}

export async function exportAndShareCsv(
  transactions: readonly TransactionWithDetails[],
  currencyCode: string,
  filename?: string
): Promise<string> {
  const csv = generateTransactionsCsv(transactions, currencyCode);
  const safeName = filename ?? `penny-transactions-${getTodayString()}.csv`;
  const file = new File(Paths.cache, safeName);
  if (file.exists) {
    file.delete();
  }
  file.create({ intermediates: true });
  file.write(csv);

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      dialogTitle: 'Export Penny CSV',
      UTI: 'public.comma-separated-values-text',
    });
  }

  return file.uri;
}
