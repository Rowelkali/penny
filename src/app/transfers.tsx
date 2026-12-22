import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { calculateAllWalletBalances } from '@/services/finance/calculations';
import { getCurrencyInfo } from '@/constants/currencies';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { WalletTransferWithDetails } from '@/types/models';
import { formatCurrency, parseAmountToMinor } from '@/utils/currency';
import { formatDisplayDate, getTodayString } from '@/utils/dates';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DatePickerField } from '@/components/common/DatePickerField';
import { EmptyState } from '@/components/common/EmptyState';
import { AnimatedPressable } from '@/components/common/Motion';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { WalletIcon } from '@/components/common/WalletIcon';

export default function TransfersScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const wallets = usePennyStore((s) => s.wallets);
  const transactions = usePennyStore((s) => s.transactions);
  const transfers = usePennyStore((s) => s.transfers);
  const transfersWithDetails = usePennyStore((s) => s.transfersWithDetails);
  const settings = usePennyStore((s) => s.settings);
  const addTransfer = usePennyStore((s) => s.addTransfer);
  const deleteTransfer = usePennyStore((s) => s.deleteTransfer);

  const currency = getCurrencyInfo(settings.currencyCode);

  const activeWallets = useMemo(
    () => calculateAllWalletBalances(wallets.filter((w) => !w.isArchived), transactions, transfers),
    [wallets, transactions, transfers]
  );

  const [fromWalletId, setFromWalletId] = useState<string>(activeWallets[0]?.id ?? '');
  const [toWalletId, setToWalletId] = useState<string>(activeWallets[1]?.id ?? '');
  const [amountInput, setAmountInput] = useState('');
  const [feeInput, setFeeInput] = useState('');
  const [transferDate, setTransferDate] = useState(getTodayString());
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WalletTransferWithDetails | null>(null);

  const resolvedFromId = activeWallets.some((w) => w.id === fromWalletId)
    ? fromWalletId
    : (activeWallets[0]?.id ?? '');
  const resolvedToId = activeWallets.some((w) => w.id === toWalletId && w.id !== resolvedFromId)
    ? toWalletId
    : (activeWallets.find((w) => w.id !== resolvedFromId)?.id ?? '');

  const handleSwap = () => {
    if (!resolvedFromId || !resolvedToId) return;
    setFromWalletId(resolvedToId);
    setToWalletId(resolvedFromId);
    setFormError(null);
  };

  const handleSubmit = async () => {
    if (saving) return;
    setFormError(null);
    if (!resolvedFromId || !resolvedToId) {
      setFormError('Create at least two active wallets to transfer funds.');
      return;
    }
    if (resolvedFromId === resolvedToId) {
      setFormError('Choose two different wallets.');
      return;
    }
    const amountMinor = parseAmountToMinor(amountInput, { allowZero: false, allowNegative: false });
    if (amountMinor === null) {
      setFormError('Enter a valid positive transfer amount.');
      return;
    }
    const feeMinor =
      feeInput.trim() === ''
        ? 0
        : parseAmountToMinor(feeInput, { allowZero: true, allowNegative: false });
    if (feeMinor === null) {
      setFormError('Enter a valid transfer fee (0 or higher).');
      return;
    }

    setSaving(true);
    try {
      await addTransfer({
        fromWalletId: resolvedFromId,
        toWalletId: resolvedToId,
        amountMinor,
        feeMinor,
        transferDate,
        notes: notes.trim() || null,
      });
      setAmountInput('');
      setFeeInput('');
      setNotes('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save transfer.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <View style={styles.header}>
        <CircleIconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
        <Text style={[styles.headerTitle, { color: palette.primaryText }]}>Wallet Transfers</Text>
        <View style={styles.spacer} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scroll,
            { paddingBottom: Math.max(insets.bottom, 16) + SPACING.xxl },
          ]}
        >
          {/* Info Note */}
          <View
            style={[
              styles.infoBanner,
              { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder },
            ]}
          >
            <AppIcon name="info" size={16} color={palette.accentText} />
            <Text style={[styles.infoText, { color: palette.secondaryText }]}>
              Transfers move balances between wallets without counting as income or expenses.
            </Text>
          </View>

          {activeWallets.length < 2 ? (
            <EmptyState
              icon="arrow-left-right"
              title="Need at least 2 wallets"
              description="Add a second bank account, e-wallet, or cash wallet to transfer funds between them."
              actionLabel="Manage Wallets"
              onAction={() => router.push('/wallets')}
            />
          ) : (
            <View
              style={[
                styles.formCard,
                SHADOW.card,
                { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
              ]}
            >
              {/* From Wallet Selector */}
              <Text style={[styles.label, { color: palette.secondaryText }]}>From Wallet</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.walletStrip}
              >
                {activeWallets.map((w) => {
                  const selected = w.id === resolvedFromId;
                  return (
                    <AnimatedPressable
                      key={`from-${w.id}`}
                      scaleDown={0.95}
                      onPress={() => {
                        setFromWalletId(w.id);
                        if (w.id === resolvedToId) {
                          const other = activeWallets.find((x) => x.id !== w.id);
                          if (other) setToWalletId(other.id);
                        }
                      }}
                      contentStyle={[
                        styles.walletChip,
                        {
                          backgroundColor: selected ? palette.primaryYellowDim : palette.elevatedSurface,
                          borderColor: selected ? palette.primaryYellow : palette.cardBorder,
                        },
                      ]}
                    >
                      <WalletIcon icon={w.icon} color={w.color} containerSize={28} />
                      <View>
                        <Text
                          numberOfLines={1}
                          style={[styles.walletChipName, { color: palette.primaryText }]}
                        >
                          {w.name}
                        </Text>
                        <Text style={[styles.walletChipBal, { color: palette.secondaryText }]}>
                          {formatCurrency(w.balanceMinor, settings.currencyCode, settings.locale, {
                            showDecimals: false,
                          })}
                        </Text>
                      </View>
                    </AnimatedPressable>
                  );
                })}
              </ScrollView>

              {/* Swap Button */}
              <View style={styles.swapRow}>
                <View style={[styles.swapLine, { backgroundColor: palette.divider }]} />
                <AnimatedPressable
                  scaleDown={0.88}
                  haptic="light"
                  onPress={handleSwap}
                  accessibilityLabel="Swap wallets"
                  contentStyle={[
                    styles.swapCircle,
                    { backgroundColor: palette.elevatedSurface, borderColor: palette.cardBorder },
                  ]}
                >
                  <AppIcon name="arrow-left-right" size={16} color={palette.accentText} />
                </AnimatedPressable>
                <View style={[styles.swapLine, { backgroundColor: palette.divider }]} />
              </View>

              {/* To Wallet Selector */}
              <Text style={[styles.label, { color: palette.secondaryText }]}>To Wallet</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.walletStrip}
              >
                {activeWallets.map((w) => {
                  const selected = w.id === resolvedToId;
                  return (
                    <AnimatedPressable
                      key={`to-${w.id}`}
                      scaleDown={0.95}
                      onPress={() => {
                        setToWalletId(w.id);
                        if (w.id === resolvedFromId) {
                          const other = activeWallets.find((x) => x.id !== w.id);
                          if (other) setFromWalletId(other.id);
                        }
                      }}
                      contentStyle={[
                        styles.walletChip,
                        {
                          backgroundColor: selected ? palette.incomeBg : palette.elevatedSurface,
                          borderColor: selected ? palette.income : palette.cardBorder,
                        },
                      ]}
                    >
                      <WalletIcon icon={w.icon} color={w.color} containerSize={28} />
                      <View>
                        <Text
                          numberOfLines={1}
                          style={[styles.walletChipName, { color: palette.primaryText }]}
                        >
                          {w.name}
                        </Text>
                        <Text style={[styles.walletChipBal, { color: palette.secondaryText }]}>
                          {formatCurrency(w.balanceMinor, settings.currencyCode, settings.locale, {
                            showDecimals: false,
                          })}
                        </Text>
                      </View>
                    </AnimatedPressable>
                  );
                })}
              </ScrollView>

              {/* Amount & Optional Fee */}
              <View style={styles.amountRow}>
                <View style={styles.amountCol}>
                  <Text style={[styles.label, { color: palette.secondaryText }]}>Amount</Text>
                  <View style={[styles.inputBox, { backgroundColor: palette.elevatedSurface }]}>
                    <Text style={[styles.prefix, { color: palette.accentText }]}>
                      {currency.symbol}
                    </Text>
                    <TextInput
                      value={amountInput}
                      onChangeText={setAmountInput}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      placeholderTextColor={palette.mutedText}
                      style={[styles.amountInput, { color: palette.primaryText }]}
                    />
                  </View>
                </View>

                <View style={styles.feeCol}>
                  <Text style={[styles.label, { color: palette.secondaryText }]}>Fee (opt.)</Text>
                  <View style={[styles.inputBox, { backgroundColor: palette.elevatedSurface }]}>
                    <Text style={[styles.prefix, { color: palette.secondaryText }]}>
                      {currency.symbol}
                    </Text>
                    <TextInput
                      value={feeInput}
                      onChangeText={setFeeInput}
                      keyboardType="decimal-pad"
                      placeholder="0"
                      placeholderTextColor={palette.mutedText}
                      style={[styles.feeInput, { color: palette.primaryText }]}
                    />
                  </View>
                </View>
              </View>

              <DatePickerField label="Date" value={transferDate} onChange={setTransferDate} />

              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Notes (optional)</Text>
                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="e.g. Top up GCash for groceries"
                  placeholderTextColor={palette.mutedText}
                  style={[
                    styles.notesInput,
                    { backgroundColor: palette.elevatedSurface, color: palette.primaryText },
                  ]}
                />
              </View>

              {formError ? (
                <Text style={[styles.errorText, { color: palette.expense }]}>{formError}</Text>
              ) : null}

              <AnimatedPressable
                scaleDown={0.96}
                haptic="light"
                disabled={saving}
                onPress={handleSubmit}
                contentStyle={[
                  styles.submitBtn,
                  SHADOW.yellowGlow,
                  { backgroundColor: palette.primaryYellow, opacity: saving ? 0.6 : 1 },
                ]}
              >
                <AppIcon name="arrow-left-right" size={16} color={palette.onYellow} strokeWidth={2.4} />
                <Text style={[styles.submitText, { color: palette.onYellow }]}>
                  {saving ? 'Transferring...' : 'Transfer Funds'}
                </Text>
              </AnimatedPressable>
            </View>
          )}

          {/* Transfer History */}
          <Text style={[styles.sectionTitle, { color: palette.secondaryText }]}>
            Recent Transfers
          </Text>

          {transfersWithDetails.length === 0 ? (
            <View
              style={[
                styles.emptyHistory,
                { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
              ]}
            >
              <Text style={[styles.emptyHistoryText, { color: palette.secondaryText }]}>
                No transfers recorded yet.
              </Text>
            </View>
          ) : (
            <View style={styles.historyList}>
              {transfersWithDetails.map((trf) => (
                <View
                  key={trf.id}
                  style={[
                    styles.historyCard,
                    { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
                  ]}
                >
                  <View style={styles.historyIcons}>
                    <WalletIcon icon={trf.fromWalletIcon} color={trf.fromWalletColor} containerSize={34} />
                    <AppIcon name="arrow-right" size={14} color={palette.secondaryText} />
                    <WalletIcon icon={trf.toWalletIcon} color={trf.toWalletColor} containerSize={34} />
                  </View>

                  <View style={styles.historyCopy}>
                    <Text numberOfLines={1} style={[styles.historyTitle, { color: palette.primaryText }]}>
                      {trf.fromWalletName} → {trf.toWalletName}
                    </Text>
                    <Text numberOfLines={1} style={[styles.historySub, { color: palette.secondaryText }]}>
                      {formatDisplayDate(trf.transferDate, settings.dateFormat)}
                      {trf.feeMinor > 0
                        ? ` · Fee ${formatCurrency(trf.feeMinor, settings.currencyCode, settings.locale)}`
                        : ''}
                    </Text>
                  </View>

                  <Text style={[styles.historyAmount, { color: palette.primaryText }]}>
                    {formatCurrency(trf.amountMinor, settings.currencyCode, settings.locale, {
                      showDecimals: false,
                    })}
                  </Text>

                  <AnimatedPressable
                    scaleDown={0.86}
                    onPress={() => setDeleteTarget(trf)}
                    hitSlop={8}
                    contentStyle={[styles.delBtn, { backgroundColor: palette.dangerBg }]}
                  >
                    <AppIcon name="trash-2" size={14} color={palette.expense} />
                  </AnimatedPressable>
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={!!deleteTarget}
        title="Remove Transfer?"
        message={`Delete the transfer from ${deleteTarget?.fromWalletName ?? ''} to ${deleteTarget?.toWalletName ?? ''}? Both wallet balances will be recalculated immediately.`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          await deleteTransfer(target.id);
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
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
    fontSize: FONT_SIZE.xl,
  },
  spacer: { width: 42 },
  scroll: {
    paddingHorizontal: SPACING.lg,
    gap: SPACING.md,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  infoText: {
    flex: 1,
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
    lineHeight: 17,
  },
  formCard: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  label: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
  },
  walletStrip: {
    gap: 8,
    paddingVertical: 2,
  },
  walletChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: RADIUS.lg,
    borderWidth: 1.2,
    minWidth: 126,
  },
  walletChipName: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
    maxWidth: 96,
  },
  walletChipBal: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 10,
    fontVariant: ['tabular-nums'],
  },
  swapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginVertical: 2,
  },
  swapLine: {
    flex: 1,
    height: 1,
  },
  swapCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amountRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: 4,
  },
  amountCol: {
    flex: 1.7,
    gap: 6,
  },
  feeCol: {
    flex: 1,
    gap: 6,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    height: 48,
    gap: 5,
  },
  prefix: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
  },
  amountInput: {
    flex: 1,
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.lg,
    fontVariant: ['tabular-nums'],
  },
  feeInput: {
    flex: 1,
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.base,
    fontVariant: ['tabular-nums'],
  },
  field: {
    gap: 6,
  },
  notesInput: {
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.sm,
  },
  errorText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: RADIUS.pill,
    marginTop: 4,
  },
  submitText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
  sectionTitle: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.sm,
    marginTop: 4,
  },
  emptyHistory: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: SPACING.lg,
    alignItems: 'center',
  },
  emptyHistoryText: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.sm,
  },
  historyList: {
    gap: SPACING.xs,
  },
  historyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: SPACING.sm + 2,
  },
  historyIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  historyCopy: {
    flex: 1,
    gap: 2,
  },
  historyTitle: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
  },
  historySub: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 10,
  },
  historyAmount: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
    fontVariant: ['tabular-nums'],
  },
  delBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
