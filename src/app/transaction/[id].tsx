import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import { formatSignedCurrency, minorToMajorInput } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/dates';
import { AppIcon } from '@/components/common/AppIcon';
import { WalletIcon } from '@/components/common/WalletIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { ZoomableImageModal } from '@/components/common/ZoomableImageModal';
import { TransactionForm } from '@/components/transactions/TransactionForm';

export default function TransactionDetailScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const { id, edit } = useLocalSearchParams<{ id: string; edit?: string }>();

  const transactionsWithDetails = usePennyStore((s) => s.transactionsWithDetails);
  const receipts = usePennyStore((s) => s.receipts);
  const settings = usePennyStore((s) => s.settings);
  const updateTransaction = usePennyStore((s) => s.updateTransaction);
  const deleteTransaction = usePennyStore((s) => s.deleteTransaction);

  const [editing, setEditing] = useState(edit === '1');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [zoomUri, setZoomUri] = useState<string | null>(null);

  const tx = transactionsWithDetails.find((t) => t.id === id);
  const linkedReceipt = tx
    ? receipts.find((r) => r.id === tx.receiptId || r.transactionId === tx.id) ?? null
    : null;

  if (!tx) {
    return (
      <ScreenContainer edges={['top', 'bottom']}>
        <View style={styles.header}>
          <CircleIconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
          <Text style={[styles.headerTitle, { color: palette.primaryText }]}>Transaction</Text>
          <View style={styles.spacer} />
        </View>
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="receipt"
            title="Transaction not found"
            description="It may have been deleted or removed during a restore."
            actionLabel="Go Back"
            onAction={() => router.back()}
          />
        </View>
      </ScreenContainer>
    );
  }

  const isIncome = tx.type === 'income';

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <View style={styles.header}>
        <CircleIconButton
          icon="chevron-left"
          accessibilityLabel="Back"
          onPress={() => (editing ? setEditing(false) : router.back())}
        />
        <Text style={[styles.headerTitle, { color: palette.primaryText }]}>
          {editing ? 'Edit Transaction' : 'Transaction Details'}
        </Text>
        {editing ? (
          <View style={styles.spacer} />
        ) : (
          <CircleIconButton
            icon="trash-2"
            iconColor={palette.expense}
            accessibilityLabel="Delete transaction"
            onPress={() => setConfirmDelete(true)}
          />
        )}
      </View>

      {editing ? (
        <TransactionForm
          initialType={tx.type}
          initialValues={{
            type: tx.type,
            amount: minorToMajorInput(tx.amountMinor),
            title: tx.title,
            categoryId: tx.categoryId,
            walletId: tx.walletId,
            transactionDate: tx.transactionDate,
            notes: tx.notes ?? '',
          }}
          submitLabel="Save Changes"
          onCancel={() => setEditing(false)}
          onSubmitValues={async (values) => {
            await updateTransaction(tx.id, values);
            setEditing(false);
          }}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.detailScroll} showsVerticalScrollIndicator={false}>
          <View
            style={[
              styles.heroCard,
              SHADOW.card,
              { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
            ]}
          >
            <View style={[styles.catBadge, { backgroundColor: `${tx.categoryColor}26` }]}>
              <AppIcon name={tx.categoryIcon} size={28} color={tx.categoryColor} />
            </View>
            <Text style={[styles.txTitle, { color: palette.primaryText }]}>{tx.title}</Text>
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              style={[
                styles.txAmount,
                { color: isIncome ? palette.income : palette.expense },
              ]}
            >
              {formatSignedCurrency(tx.amountMinor, tx.type, settings.currencyCode, settings.locale)}
            </Text>
            <View
              style={[
                styles.typePill,
                { backgroundColor: isIncome ? palette.incomeBg : palette.expenseBg },
              ]}
            >
              <Text
                style={[
                  styles.typePillText,
                  { color: isIncome ? palette.income : palette.expense },
                ]}
              >
                {isIncome ? 'Income' : 'Expense'}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.metaCard,
              { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
            ]}
          >
            {[
              { label: 'Category', value: tx.categoryName, icon: tx.categoryIcon, color: tx.categoryColor },
              { label: 'Account / Wallet', value: tx.walletName, icon: tx.walletIcon, color: tx.walletColor },
              { label: 'Date', value: formatDisplayDate(tx.transactionDate, settings.dateFormat), icon: 'calendar', color: palette.primaryYellow },
            ].map((row, idx, arr) => (
              <View
                key={row.label}
                style={[
                  styles.metaRow,
                  idx < arr.length - 1 && { borderBottomWidth: 1, borderBottomColor: palette.divider },
                ]}
              >
                <View style={styles.metaLeft}>
                  {row.label === 'Account / Wallet' ? (
                    <WalletIcon icon={row.icon} color={row.color} containerSize={34} />
                  ) : (
                    <View style={[styles.metaIcon, { backgroundColor: `${row.color}20` }]}>
                      <AppIcon name={row.icon} size={16} color={row.color} />
                    </View>
                  )}
                  <Text style={[styles.metaLabel, { color: palette.secondaryText }]}>{row.label}</Text>
                </View>
                <Text style={[styles.metaVal, { color: palette.primaryText }]}>{row.value}</Text>
              </View>
            ))}
          </View>

          {linkedReceipt && (
            <Pressable
              onPress={() =>
                router.push({ pathname: '/receipts', params: { receiptId: linkedReceipt.id } })
              }
              style={[
                styles.receiptLinkCard,
                { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
              ]}
            >
              {linkedReceipt.imagePath ? (
                <Pressable
                  onPress={() => setZoomUri(linkedReceipt.imagePath)}
                  accessibilityLabel="Zoom receipt photo"
                >
                  <Image source={{ uri: linkedReceipt.imagePath }} style={styles.receiptThumb} />
                </Pressable>
              ) : (
                <View style={[styles.receiptThumbFallback, { backgroundColor: palette.primaryYellowDim }]}>
                  <AppIcon name="receipt" size={20} color={palette.accentText} />
                </View>
              )}
              <View style={styles.receiptCopy}>
                <Text style={[styles.receiptTitle, { color: palette.primaryText }]}>
                  Attached Receipt
                </Text>
                <Text style={[styles.receiptMeta, { color: palette.secondaryText }]}>
                  {tx.isAutoCreated ? 'Auto-saved by Penny AI' : 'Scanned with Penny AI'}
                  {tx.recognitionConfidence !== null
                    ? ` • ${Math.round(tx.recognitionConfidence)}% confidence`
                    : ''}
                </Text>
              </View>
              <AppIcon name="chevron-right" size={18} color={palette.secondaryText} />
            </Pressable>
          )}

          {tx.notes ? (
            <View
              style={[
                styles.notesCard,
                { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
              ]}
            >
              <Text style={[styles.notesLabel, { color: palette.secondaryText }]}>Notes</Text>
              <Text style={[styles.notesText, { color: palette.primaryText }]}>{tx.notes}</Text>
            </View>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              onPress={() => setEditing(true)}
              style={[styles.editBtn, SHADOW.yellowGlow, { backgroundColor: palette.primaryYellow }]}
            >
              <AppIcon name="pencil" size={18} color={palette.onYellow} />
              <Text style={[styles.editText, { color: palette.onYellow }]}>Edit Transaction</Text>
            </Pressable>
            <Pressable
              onPress={() => setConfirmDelete(true)}
              style={[styles.deleteBtn, { backgroundColor: palette.dangerBg }]}
            >
              <AppIcon name="trash-2" size={18} color={palette.expense} />
              <Text style={[styles.deleteText, { color: palette.expense }]}>Delete</Text>
            </Pressable>
          </View>
        </ScrollView>
      )}

      <ZoomableImageModal
        visible={zoomUri !== null}
        imageUri={zoomUri}
        title={linkedReceipt?.merchantName ?? 'Receipt Image'}
        onClose={() => setZoomUri(null)}
      />

      <ConfirmDialog
        visible={confirmDelete}
        title="Delete Transaction?"
        message={`This will permanently remove "${tx.title}" and recalculate your wallet balance, budgets, and statistics.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setConfirmDelete(false);
          await deleteTransaction(tx.id);
          router.back();
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
  },
  headerTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.lg,
  },
  spacer: { width: 42 },
  emptyWrap: { flex: 1, justifyContent: 'center', padding: SPACING.xl },
  detailScroll: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.md,
  },
  heroCard: {
    borderRadius: RADIUS.xxl,
    borderWidth: 1,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.xs,
  },
  catBadge: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xs,
  },
  txTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xl,
    textAlign: 'center',
  },
  txAmount: {
    fontFamily: FONT_FAMILY.extraBold,
    fontSize: 34,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  typePill: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    marginTop: 4,
  },
  typePillText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xs,
  },
  metaCard: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.md,
  },
  metaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  metaIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaLabel: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.md,
  },
  metaVal: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.md,
  },
  notesCard: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 6,
  },
  notesLabel: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.sm,
  },
  notesText: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.base,
    lineHeight: 22,
  },
  receiptLinkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.sm + 2,
  },
  receiptThumb: {
    width: 44,
    height: 54,
    borderRadius: RADIUS.sm,
  },
  receiptThumbFallback: {
    width: 44,
    height: 54,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  receiptCopy: {
    flex: 1,
    gap: 2,
  },
  receiptTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
  receiptMeta: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
  actions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  editBtn: {
    flex: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: RADIUS.pill,
  },
  editText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
  },
  deleteBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 15,
    borderRadius: RADIUS.pill,
  },
  deleteText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
  },
});
