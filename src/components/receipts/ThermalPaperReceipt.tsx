import React, { useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import type { DateFormatOption, ReceiptDocumentType } from '@/types/models';
import { formatCurrency } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/dates';
import { FONT_FAMILY, FONT_SIZE, SHADOW } from '@/theme';

const PAPER_BG = '#FDFCF7';
const PAPER_INK = '#161B26';
const PAPER_MUTED = '#5A6478';
const PAPER_BORDER = '#E4DFD2';
const PAPER_RULE = '#C9C2B2';

const MONO_FONT = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

export interface PaperReceiptItem {
  name: string;
  quantity: number;
  unitPriceMinor?: number | null;
  totalMinor: number;
}

export interface ThermalPaperReceiptProps {
  receiptNumber?: string;
  merchantName: string;
  documentType?: ReceiptDocumentType;
  transactionDate: string;
  dateFormat?: DateFormatOption;
  currencyCode: string;
  locale: string;
  convertedAmountMinor?: number | null;
  convertedCurrencyCode?: string | null;
  exchangeRateLabel?: string | null;
  categoryName?: string | null;
  walletName?: string | null;
  paymentMethod?: string | null;
  items: PaperReceiptItem[];
  subtotalMinor?: number | null;
  discountMinor?: number | null;
  serviceChargeMinor?: number | null;
  taxMinor?: number | null;
  totalMinor: number;
  tenderedMinor?: number | null;
  changeMinor?: number | null;
  notes?: string | null;
  compact?: boolean;
}

export function getDocumentTypeTitle(docType?: ReceiptDocumentType): string {
  switch (docType) {
    case 'invoice':
      return 'SALES INVOICE';
    case 'utility_bill':
      return 'UTILITY BILL';
    case 'payment_confirmation':
      return 'PAYMENT CONFIRMATION';
    case 'income_receipt':
      return 'PAYMENT RECEIPT';
    case 'expense_receipt':
    default:
      return 'OFFICIAL RECEIPT';
  }
}

export function buildReceiptNumber(seed?: string | null, dateStr?: string): string {
  if (seed && seed.length >= 4) {
    const clean = seed.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return `PNY-${clean.slice(-6).padStart(6, '0')}`;
  }
  const compactDate = (dateStr ?? '').replace(/-/g, '').slice(2) || '261222';
  return `PNY-${compactDate}`;
}

function SawtoothEdge({ width, flip = false }: { width: number; flip?: boolean }) {
  const safeWidth = Math.max(120, Math.round(width));
  const toothW = 12;
  const toothH = 8;
  const count = Math.ceil(safeWidth / toothW);

  let d = flip ? `M 0 0 L ${safeWidth} 0 ` : `M 0 ${toothH} `;
  if (!flip) {
    for (let i = 0; i < count; i += 1) {
      const midX = i * toothW + toothW / 2;
      const endX = (i + 1) * toothW;
      d += `L ${midX} 0 L ${endX} ${toothH} `;
    }
    d += 'Z';
  } else {
    for (let i = count; i > 0; i -= 1) {
      const midX = i * toothW - toothW / 2;
      const endX = (i - 1) * toothW;
      d += `L ${midX} ${toothH} L ${endX} 0 `;
    }
    d += 'Z';
  }

  return (
    <Svg width={safeWidth} height={toothH} viewBox={`0 0 ${safeWidth} ${toothH}`}>
      <Path d={d} fill={PAPER_BG} />
    </Svg>
  );
}

function ThermalBarcode({ seed }: { seed: string }) {
  const bars = useMemo(() => {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const list: { x: number; w: number }[] = [];
    let x = 2;
    for (let i = 0; i < 42; i += 1) {
      const bit = (hash >>> (i % 24)) ^ (i * 7);
      const w = (Math.abs(bit) % 3) === 0 ? 3 : 1.5;
      const gap = (Math.abs(bit >>> 1) % 2) === 0 ? 2 : 3.2;
      if (x + w > 194) break;
      list.push({ x, w });
      x += w + gap;
    }
    return list;
  }, [seed]);

  return (
    <Svg width={196} height={32} viewBox="0 0 196 32">
      {bars.map((bar, idx) => (
        <Rect key={idx} x={bar.x} y={0} width={bar.w} height={32} fill={PAPER_INK} rx={0.4} />
      ))}
    </Svg>
  );
}

function DashedRule() {
  return <View style={styles.dashedRule} />;
}

export function formatPlainTextPaperReceipt(props: ThermalPaperReceiptProps): string {
  const dateLabel = formatDisplayDate(props.transactionDate, props.dateFormat ?? 'MMM D, YYYY');
  const receiptNo = props.receiptNumber ?? buildReceiptNumber(null, props.transactionDate);
  const fmt = (minor: number, code = props.currencyCode) =>
    formatCurrency(minor, code, props.locale);

  const lines: string[] = [
    '================================',
    `  ${(props.merchantName || 'UNTITLED MERCHANT').toUpperCase()}`,
    `  ${getDocumentTypeTitle(props.documentType)}`,
    '--------------------------------',
    `Receipt #: ${receiptNo}`,
    `Date:      ${dateLabel}`,
  ];
  if (props.categoryName) lines.push(`Category:  ${props.categoryName}`);
  if (props.walletName) lines.push(`Wallet:    ${props.walletName}`);
  lines.push('--------------------------------');

  if (props.items.length > 0) {
    for (const item of props.items) {
      const qtyStr = item.quantity !== 1 ? `${item.quantity}x ` : '';
      lines.push(`${qtyStr}${item.name}   ${fmt(item.totalMinor)}`);
    }
  } else {
    lines.push(`${props.merchantName || 'Receipt Entry'}   ${fmt(props.totalMinor)}`);
  }

  const itemsSubtotalMinor = props.items.reduce((sum, it) => sum + it.totalMinor, 0);
  const showItemsSubtotal =
    props.items.length > 1 &&
    (props.subtotalMinor === null ||
      props.subtotalMinor === undefined ||
      props.subtotalMinor <= 0) &&
    Math.abs(itemsSubtotalMinor - props.totalMinor) > 1;

  lines.push('--------------------------------');
  if (showItemsSubtotal) {
    lines.push(`Items Subtotal: ${fmt(itemsSubtotalMinor)}`);
  }
  if (props.subtotalMinor !== null && props.subtotalMinor !== undefined && props.subtotalMinor > 0) {
    lines.push(`Subtotal:       ${fmt(props.subtotalMinor)}`);
  }
  if (props.discountMinor !== null && props.discountMinor !== undefined && props.discountMinor > 0) {
    lines.push(`Discount:      -${fmt(props.discountMinor)}`);
  }
  if (
    props.serviceChargeMinor !== null &&
    props.serviceChargeMinor !== undefined &&
    props.serviceChargeMinor > 0
  ) {
    lines.push(`Service Charge: ${fmt(props.serviceChargeMinor)}`);
  }
  if (props.taxMinor !== null && props.taxMinor !== undefined && props.taxMinor > 0) {
    lines.push(`Tax / VAT:      ${fmt(props.taxMinor)}`);
  }
  lines.push(`TOTAL:          ${fmt(props.totalMinor)}`);

  if (
    props.convertedAmountMinor !== null &&
    props.convertedAmountMinor !== undefined &&
    props.convertedCurrencyCode
  ) {
    lines.push(
      `Converted:      ${fmt(props.convertedAmountMinor, props.convertedCurrencyCode)} ${props.convertedCurrencyCode}`
    );
    if (props.exchangeRateLabel) lines.push(`Rate:           ${props.exchangeRateLabel}`);
  }
  if (props.paymentMethod) {
    lines.push(`Paid via:       ${props.paymentMethod}`);
  }
  if (props.tenderedMinor !== null && props.tenderedMinor !== undefined && props.tenderedMinor > 0) {
    lines.push(`Cash Tendered:  ${fmt(props.tenderedMinor)}`);
  }
  if (props.changeMinor !== null && props.changeMinor !== undefined && props.changeMinor > 0) {
    lines.push(`Change:         ${fmt(props.changeMinor)}`);
  }
  if (props.notes) {
    lines.push('--------------------------------');
    lines.push(`Notes: ${props.notes}`);
  }
  lines.push('================================');
  lines.push('  PENNY DIGITAL RECEIPT • OFFLINE');
  return lines.join('\n');
}

export function ThermalPaperReceipt(props: ThermalPaperReceiptProps) {
  const [paperWidth, setPaperWidth] = useState(320);
  const receiptNo = props.receiptNumber ?? buildReceiptNumber(null, props.transactionDate);
  const dateLabel = formatDisplayDate(props.transactionDate, props.dateFormat ?? 'MMM D, YYYY');
  const docTitle = getDocumentTypeTitle(props.documentType);
  const fmt = (minor: number, code = props.currencyCode) =>
    formatCurrency(minor, code, props.locale);

  const itemsSubtotalMinor = props.items.reduce((sum, it) => sum + it.totalMinor, 0);
  const showItemsSubtotal =
    props.items.length > 1 &&
    (props.subtotalMinor === null ||
      props.subtotalMinor === undefined ||
      props.subtotalMinor <= 0) &&
    Math.abs(itemsSubtotalMinor - props.totalMinor) > 1;

  const hasBreakdown =
    showItemsSubtotal ||
    (props.subtotalMinor ?? 0) > 0 ||
    (props.discountMinor ?? 0) > 0 ||
    (props.serviceChargeMinor ?? 0) > 0 ||
    (props.taxMinor ?? 0) > 0;

  return (
    <View
      style={[styles.wrapper, SHADOW.card]}
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (w > 120 && w !== paperWidth) setPaperWidth(w);
      }}
    >
      <SawtoothEdge width={paperWidth} />

      <View style={[styles.paperBody, props.compact && styles.paperBodyCompact]}>
        {/* Header */}
        <View style={styles.headerBlock}>
          <Text style={styles.merchantText} numberOfLines={2}>
            {(props.merchantName || 'UNTITLED MERCHANT').toUpperCase()}
          </Text>
          <View style={styles.docBadge}>
            <Text style={styles.docBadgeText}>{docTitle}</Text>
          </View>
          <Text style={styles.metaLine}>
            {receiptNo}  •  {dateLabel}
          </Text>
          {(props.categoryName || props.walletName) && (
            <Text style={styles.metaSub}>
              {[props.categoryName, props.walletName].filter(Boolean).join('  •  ')}
            </Text>
          )}
        </View>

        <DashedRule />

        {/* Items Section */}
        <View style={styles.itemsBlock}>
          <View style={styles.itemHeaderRow}>
            <Text style={styles.colLabel}>
              {props.items.length > 0 ? `ITEM (${props.items.length})` : 'ITEM'}
            </Text>
            <Text style={styles.colLabel}>AMOUNT</Text>
          </View>

          {props.items.length > 0 ? (
            props.items.map((item, idx) => (
              <View key={`${item.name}-${idx}`} style={styles.itemRow}>
                <View style={styles.itemLeft}>
                  <Text style={styles.itemName} numberOfLines={2}>
                    {item.name}
                  </Text>
                  {item.quantity !== 1 && (
                    <Text style={styles.itemQtySub}>
                      {item.quantity} ×{' '}
                      {fmt(item.unitPriceMinor ?? Math.round(item.totalMinor / item.quantity))}
                    </Text>
                  )}
                </View>
                <Text style={styles.itemPrice}>{fmt(item.totalMinor)}</Text>
              </View>
            ))
          ) : (
            <View style={styles.itemRow}>
              <Text style={[styles.itemName, { flex: 1 }]}>
                {props.merchantName || 'Receipt Transaction'}
              </Text>
              <Text style={styles.itemPrice}>{fmt(props.totalMinor)}</Text>
            </View>
          )}
        </View>

        <DashedRule />

        {/* Breakdown Rows */}
        {hasBreakdown && (
          <View style={styles.summaryBlock}>
            {showItemsSubtotal && (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>ITEMS SUBTOTAL</Text>
                <Text style={styles.summaryVal}>{fmt(itemsSubtotalMinor)}</Text>
              </View>
            )}
            {(props.subtotalMinor ?? 0) > 0 && (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>SUBTOTAL</Text>
                <Text style={styles.summaryVal}>{fmt(props.subtotalMinor!)}</Text>
              </View>
            )}
            {(props.discountMinor ?? 0) > 0 && (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>DISCOUNT</Text>
                <Text style={[styles.summaryVal, { color: '#15803D' }]}>
                  -{fmt(props.discountMinor!)}
                </Text>
              </View>
            )}
            {(props.serviceChargeMinor ?? 0) > 0 && (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>SERVICE CHARGE</Text>
                <Text style={styles.summaryVal}>{fmt(props.serviceChargeMinor!)}</Text>
              </View>
            )}
            {(props.taxMinor ?? 0) > 0 && (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>TAX / VAT</Text>
                <Text style={styles.summaryVal}>{fmt(props.taxMinor!)}</Text>
              </View>
            )}
          </View>
        )}

        {/* Prominent Total */}
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>TOTAL</Text>
          <Text style={styles.totalValue}>{fmt(props.totalMinor)}</Text>
        </View>

        {props.convertedAmountMinor !== null &&
          props.convertedAmountMinor !== undefined &&
          props.convertedCurrencyCode && (
            <View style={styles.conversionBox}>
              <Text style={styles.conversionText}>
                Recorded as {fmt(props.convertedAmountMinor, props.convertedCurrencyCode)}{' '}
                {props.convertedCurrencyCode}
              </Text>
              {props.exchangeRateLabel ? (
                <Text style={styles.conversionRate}>{props.exchangeRateLabel}</Text>
              ) : null}
            </View>
          )}

        {/* Payment Details */}
        {(props.paymentMethod || (props.tenderedMinor ?? 0) > 0 || (props.changeMinor ?? 0) > 0) && (
          <>
            <DashedRule />
            <View style={styles.summaryBlock}>
              {props.paymentMethod && (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>PAYMENT</Text>
                  <Text style={styles.summaryVal}>{props.paymentMethod.toUpperCase()}</Text>
                </View>
              )}
              {(props.tenderedMinor ?? 0) > 0 && (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>CASH TENDERED</Text>
                  <Text style={styles.summaryVal}>{fmt(props.tenderedMinor!)}</Text>
                </View>
              )}
              {(props.changeMinor ?? 0) > 0 && (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>CHANGE</Text>
                  <Text style={styles.summaryVal}>{fmt(props.changeMinor!)}</Text>
                </View>
              )}
            </View>
          </>
        )}

        {props.notes ? (
          <>
            <DashedRule />
            <Text style={styles.notesText}>{props.notes}</Text>
          </>
        ) : null}

        <DashedRule />

        {/* Footer Barcode */}
        <View style={styles.footerBlock}>
          <ThermalBarcode seed={`${receiptNo}-${props.merchantName}-${props.totalMinor}`} />
          <Text style={styles.footerCode}>{receiptNo}</Text>
          <Text style={styles.footerBrand}>PENNY DIGITAL RECEIPT • STORED OFFLINE</Text>
        </View>
      </View>

      <SawtoothEdge width={paperWidth} flip />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    backgroundColor: 'transparent',
  },
  paperBody: {
    backgroundColor: PAPER_BG,
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: PAPER_BORDER,
    gap: 10,
  },
  paperBodyCompact: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
  },
  headerBlock: {
    alignItems: 'center',
    gap: 5,
  },
  merchantText: {
    fontFamily: FONT_FAMILY.extraBold,
    fontSize: 17,
    letterSpacing: 1.2,
    color: PAPER_INK,
    textAlign: 'center',
  },
  docBadge: {
    borderWidth: 1,
    borderColor: PAPER_INK,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 3,
  },
  docBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: PAPER_INK,
  },
  metaLine: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    color: PAPER_MUTED,
    marginTop: 2,
  },
  metaSub: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: 11,
    color: PAPER_MUTED,
  },
  dashedRule: {
    borderTopWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: PAPER_RULE,
    marginVertical: 2,
  },
  itemsBlock: {
    gap: 7,
  },
  itemHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  colLabel: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
    color: PAPER_MUTED,
    letterSpacing: 0.8,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  itemLeft: {
    flex: 1,
    gap: 1,
  },
  itemName: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    color: PAPER_INK,
    lineHeight: 16,
  },
  itemQtySub: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    color: PAPER_MUTED,
  },
  itemPrice: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    color: PAPER_INK,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  summaryBlock: {
    gap: 4,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    color: PAPER_MUTED,
  },
  summaryVal: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    color: PAPER_INK,
    fontVariant: ['tabular-nums'],
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  totalLabel: {
    fontFamily: MONO_FONT,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 1,
    color: PAPER_INK,
  },
  totalValue: {
    fontFamily: MONO_FONT,
    fontSize: 20,
    fontWeight: '800',
    color: PAPER_INK,
    fontVariant: ['tabular-nums'],
  },
  conversionBox: {
    backgroundColor: '#F3EFE4',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
    gap: 1,
  },
  conversionText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: PAPER_INK,
  },
  conversionRate: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    color: PAPER_MUTED,
  },
  notesText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    color: PAPER_MUTED,
    lineHeight: 16,
    textAlign: 'center',
  },
  footerBlock: {
    alignItems: 'center',
    gap: 4,
    paddingTop: 2,
  },
  footerCode: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    letterSpacing: 2,
    color: PAPER_INK,
  },
  footerBrand: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs - 2,
    letterSpacing: 0.8,
    color: PAPER_MUTED,
    marginTop: 2,
  },
});
