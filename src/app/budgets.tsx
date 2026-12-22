import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { usePennyStore } from '@/store/usePennyStore';
import { useBudgetsData } from '@/hooks/useBudgetsData';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { BudgetWithUtilization } from '@/types/models';
import { formatCurrency, minorToMajorInput, parseAmountToMinor } from '@/utils/currency';
import { formatMonthYear, getNextMonth, getPreviousMonth } from '@/utils/dates';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { BudgetCard } from '@/components/budgets/BudgetCard';

export default function BudgetsScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);

  const settings = usePennyStore((s) => s.settings);
  const categories = usePennyStore((s) => s.categories);
  const upsertBudget = usePennyStore((s) => s.upsertBudget);
  const deleteBudget = usePennyStore((s) => s.deleteBudget);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense' && !c.isArchived),
    [categories]
  );

  const {
    items,
    totalEffectiveBudgetMinor,
    totalRolloverMinor,
    totalSpentMinor,
    totalRemainingMinor,
    daysRemainingInMonth,
    safeToSpendPerDayMinor,
    overallPercent,
  } = useBudgetsData(year, month);

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [rolloverEnabled, setRolloverEnabled] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BudgetWithUtilization | null>(null);

  const openCreate = () => {
    const unused = expenseCategories.find((c) => !items.some((b) => b.categoryId === c.id));
    setSelectedCategoryId(unused?.id ?? expenseCategories[0]?.id ?? '');
    setAmountInput('');
    setRolloverEnabled(false);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (b: BudgetWithUtilization) => {
    setSelectedCategoryId(b.categoryId);
    setAmountInput(minorToMajorInput(b.amountMinor));
    setRolloverEnabled(b.rolloverEnabled);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!selectedCategoryId) {
      setFormError('Select a category.');
      return;
    }
    const minor = parseAmountToMinor(amountInput, { allowZero: false, allowNegative: false });
    if (minor === null) {
      setFormError('Enter a valid positive monthly budget.');
      return;
    }
    await upsertBudget({
      categoryId: selectedCategoryId,
      amountMinor: minor,
      month,
      year,
      rolloverEnabled,
    });
    setModalOpen(false);
  };

  const stepMonth = (dir: -1 | 1) => {
    const next = dir === -1 ? getPreviousMonth(year, month) : getNextMonth(year, month);
    setYear(next.year);
    setMonth(next.month);
  };

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <View style={styles.header}>
        <CircleIconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
        <Text style={[styles.headerTitle, { color: palette.primaryText }]}>Budgets</Text>
        <CircleIconButton
          icon="plus"
          backgroundColor={palette.primaryYellow}
          iconColor={palette.onYellow}
          accessibilityLabel="Add budget"
          onPress={openCreate}
        />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Period Stepper */}
        <View style={styles.monthBar}>
          <Pressable
            onPress={() => stepMonth(-1)}
            style={[styles.stepBtn, { backgroundColor: palette.secondaryBg }]}
          >
            <AppIcon name="chevron-left" size={18} color={palette.primaryText} />
          </Pressable>
          <Text style={[styles.monthText, { color: palette.primaryText }]}>
            {formatMonthYear(year, month)}
          </Text>
          <Pressable
            onPress={() => stepMonth(1)}
            style={[styles.stepBtn, { backgroundColor: palette.secondaryBg }]}
          >
            <AppIcon name="chevron-right" size={18} color={palette.primaryText} />
          </Pressable>
        </View>

        {/* Summary Card */}
        {items.length > 0 && (
          <View style={[styles.summaryCard, SHADOW.card, { backgroundColor: palette.primaryYellow }]}>
            <Text style={[styles.summaryEyebrow, { color: palette.onYellowMuted }]}>
              Total Monthly Budget
              {totalRolloverMinor > 0
                ? ` (+${formatCurrency(totalRolloverMinor, settings.currencyCode, settings.locale, { showDecimals: false })} rollover)`
                : ''}
            </Text>
            <Text style={[styles.summaryHero, { color: palette.onYellow }]}>
              {formatCurrency(totalEffectiveBudgetMinor, settings.currencyCode, settings.locale, { showDecimals: false })}
            </Text>
            <View style={[styles.track, { backgroundColor: 'rgba(17,26,46,0.16)' }]}>
              <View
                style={[
                  styles.fill,
                  {
                    width: `${Math.max(0, Math.min(100, overallPercent))}%`,
                    backgroundColor: overallPercent >= 100 ? palette.expense : palette.onYellow,
                  },
                ]}
              />
            </View>
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryMeta, { color: palette.onYellow }]}>
                Spent: {formatCurrency(totalSpentMinor, settings.currencyCode, settings.locale, { showDecimals: false })} ({Math.round(overallPercent)}%)
              </Text>
              <Text style={[styles.summaryMeta, { color: palette.onYellow }]}>
                {totalRemainingMinor >= 0 ? 'Left' : 'Over'}:{' '}
                {formatCurrency(Math.abs(totalRemainingMinor), settings.currencyCode, settings.locale, { showDecimals: false })}
              </Text>
            </View>
            {daysRemainingInMonth > 0 && (
              <View style={styles.safeBadge}>
                <AppIcon name="clock" size={13} color={palette.primaryYellow} />
                <Text style={styles.safeBadgeText}>
                  {totalRemainingMinor > 0
                    ? `Safe to spend: ${formatCurrency(safeToSpendPerDayMinor, settings.currencyCode, settings.locale, { showDecimals: false })}/day · ${daysRemainingInMonth}d left`
                    : `Budget reached · ${daysRemainingInMonth}d left`}
                </Text>
              </View>
            )}
          </View>
        )}

        <Pressable
          onPress={() => router.push('/notifications')}
          style={[styles.alertLink, { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder }]}
        >
          <AppIcon name="bell" size={16} color={palette.accentText} />
          <Text style={[styles.alertLinkText, { color: palette.secondaryText }]}>
            Local alerts trigger at 80% and 100% of any budget. Tap to configure.
          </Text>
          <AppIcon name="chevron-right" size={16} color={palette.mutedText} />
        </Pressable>

        {items.length === 0 ? (
          <EmptyState
            icon="target"
            title="No budgets for this month"
            description={`Set a monthly spending limit for categories like Food, Transport, or Shopping in ${formatMonthYear(year, month)}.`}
            actionLabel="Create Budget"
            onAction={openCreate}
          />
        ) : (
          <View style={styles.list}>
            {items.map((b) => (
              <BudgetCard
                key={b.id}
                budget={b}
                currencyCode={settings.currencyCode}
                locale={settings.locale}
                onEdit={() => openEdit(b)}
                onDelete={() => setDeleteTarget(b)}
              />
            ))}
          </View>
        )}
      </ScrollView>

      {/* Add/Edit Budget Modal */}
      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <Pressable style={[styles.overlay, { backgroundColor: palette.overlay }]} onPress={() => setModalOpen(false)}>
          <Pressable
            style={[styles.sheet, SHADOW.card, { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder }]}
            onPress={() => {}}
          >
            <Text style={[styles.sheetTitle, { color: palette.primaryText }]}>
              Set Monthly Budget
            </Text>
            <Text style={[styles.sheetSub, { color: palette.secondaryText }]}>
              For {formatMonthYear(year, month)}
            </Text>

            <View style={styles.field}>
              <Text style={[styles.label, { color: palette.secondaryText }]}>Category</Text>
              <View style={styles.chipWrap}>
                {expenseCategories.map((cat) => {
                  const active = selectedCategoryId === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => setSelectedCategoryId(cat.id)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? `${cat.color}28` : palette.cardBg,
                          borderColor: active ? cat.color : palette.cardBorder,
                          borderWidth: 1,
                        },
                      ]}
                    >
                      <AppIcon name={cat.icon} size={14} color={cat.color} />
                      <Text style={[styles.chipText, { color: palette.primaryText }]}>{cat.name}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, { color: palette.secondaryText }]}>
                Limit ({settings.currencyCode})
              </Text>
              <TextInput
                value={amountInput}
                onChangeText={setAmountInput}
                keyboardType="decimal-pad"
                placeholder="5000"
                placeholderTextColor={palette.mutedText}
                style={[styles.input, { backgroundColor: palette.elevatedSurface, color: palette.primaryText }]}
              />
            </View>

            <View
              style={[
                styles.rolloverRow,
                { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
              ]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.rolloverTitle, { color: palette.primaryText }]}>
                  Monthly Rollover
                </Text>
                <Text style={[styles.rolloverSub, { color: palette.secondaryText }]}>
                  Carry unused surplus from last month into this budget
                </Text>
              </View>
              <Switch
                value={rolloverEnabled}
                onValueChange={setRolloverEnabled}
                trackColor={{
                  false: palette.elevatedSurface,
                  true: palette.isDark ? palette.primaryYellow : palette.accentText,
                }}
                thumbColor={palette.white}
              />
            </View>

            {formError ? <Text style={[styles.errorText, { color: palette.expense }]}>{formError}</Text> : null}

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setModalOpen(false)}
                style={[styles.modalBtn, { backgroundColor: palette.cardBg }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.primaryText }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleSave}
                style={[styles.modalBtn, { backgroundColor: palette.primaryYellow }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.onYellow }]}>Save Budget</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <ConfirmDialog
        visible={!!deleteTarget}
        title="Delete Budget?"
        message={`Remove the ${deleteTarget?.categoryName ?? ''} budget for ${formatMonthYear(year, month)}? Your transactions will not be deleted.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          await deleteBudget(target.id);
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
    fontSize: FONT_SIZE.xl,
  },
  scroll: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.md,
  },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
  },
  summaryCard: {
    borderRadius: RADIUS.xxl,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  summaryEyebrow: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.sm,
  },
  summaryHero: {
    fontFamily: FONT_FAMILY.extraBold,
    fontSize: 32,
    fontVariant: ['tabular-nums'],
  },
  track: {
    height: 8,
    borderRadius: RADIUS.pill,
    overflow: 'hidden',
    marginTop: 2,
  },
  fill: {
    height: '100%',
    borderRadius: RADIUS.pill,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  summaryMeta: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
    fontVariant: ['tabular-nums'],
  },
  safeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: '#111A2E',
    marginTop: 4,
  },
  safeBadgeText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xs,
    color: '#F5F7FC',
    fontVariant: ['tabular-nums'],
  },
  rolloverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  rolloverTitle: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.sm,
  },
  rolloverSub: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 11,
  },
  alertLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  alertLinkText: {
    flex: 1,
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
    lineHeight: 17,
  },
  list: { gap: SPACING.sm },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: RADIUS.xxl,
    borderTopRightRadius: RADIUS.xxl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  sheetTitle: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.xl },
  sheetSub: { fontFamily: FONT_FAMILY.regular, fontSize: FONT_SIZE.sm, marginTop: -8 },
  field: { gap: 8 },
  label: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.sm },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
  },
  chipText: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.xs },
  input: {
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.lg,
    fontVariant: ['tabular-nums'],
  },
  errorText: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.xs },
  modalActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.xs },
  modalBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
  },
  modalBtnText: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.md },
});
