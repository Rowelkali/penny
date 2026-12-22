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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type {
  RecurringFrequency,
  RecurringRuleWithDetails,
  TransactionType,
} from '@/types/models';
import { formatCurrency, minorToMajorInput, parseAmountToMinor } from '@/utils/currency';
import { formatDisplayDate, getTodayString } from '@/utils/dates';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DatePickerField } from '@/components/common/DatePickerField';
import { EmptyState } from '@/components/common/EmptyState';
import { AnimatedPressable } from '@/components/common/Motion';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { WalletIcon } from '@/components/common/WalletIcon';

const FREQUENCIES: { key: RecurringFrequency; label: string }[] = [
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'biweekly', label: 'Bi-weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'yearly', label: 'Yearly' },
];

export default function RecurringScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const recurringRules = usePennyStore((s) => s.recurringRulesWithDetails);
  const categories = usePennyStore((s) => s.categories);
  const wallets = usePennyStore((s) => s.wallets);
  const settings = usePennyStore((s) => s.settings);
  const addRecurringRule = usePennyStore((s) => s.addRecurringRule);
  const updateRecurringRule = usePennyStore((s) => s.updateRecurringRule);
  const deleteRecurringRule = usePennyStore((s) => s.deleteRecurringRule);
  const logRecurringRuleNow = usePennyStore((s) => s.logRecurringRuleNow);

  const today = getTodayString();
  const activeWallets = useMemo(() => wallets.filter((w) => !w.isArchived), [wallets]);

  const dueRules = useMemo(
    () => recurringRules.filter((r) => r.isActive && r.nextDueDate <= today),
    [recurringRules, today]
  );
  const upcomingRules = useMemo(
    () => recurringRules.filter((r) => r.isActive && r.nextDueDate > today),
    [recurringRules, today]
  );
  const pausedRules = useMemo(
    () => recurringRules.filter((r) => !r.isActive),
    [recurringRules]
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringRuleWithDetails | null>(null);
  const [type, setType] = useState<TransactionType>('expense');
  const [title, setTitle] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [nextDueDate, setNextDueDate] = useState(today);
  const [categoryId, setCategoryId] = useState('');
  const [walletId, setWalletId] = useState('');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RecurringRuleWithDetails | null>(null);

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === type && !c.isArchived),
    [categories, type]
  );

  const openCreate = () => {
    setEditing(null);
    setType('expense');
    setTitle('');
    setAmountInput('');
    setFrequency('monthly');
    setNextDueDate(today);
    const defaultCat = categories.find((c) => c.type === 'expense' && !c.isArchived);
    setCategoryId(defaultCat?.id ?? '');
    setWalletId(activeWallets[0]?.id ?? '');
    setReminderEnabled(true);
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (r: RecurringRuleWithDetails) => {
    setEditing(r);
    setType(r.type);
    setTitle(r.title);
    setAmountInput(minorToMajorInput(r.amountMinor));
    setFrequency(r.frequency);
    setNextDueDate(r.nextDueDate);
    setCategoryId(r.categoryId);
    setWalletId(r.walletId);
    setReminderEnabled(r.reminderEnabled);
    setNotes(r.notes ?? '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!title.trim()) {
      setFormError('Enter a title (e.g. Internet Bill, Salary).');
      return;
    }
    const amountMinor = parseAmountToMinor(amountInput, { allowZero: false, allowNegative: false });
    if (amountMinor === null) {
      setFormError('Enter a valid positive amount.');
      return;
    }
    const resolvedCatId = filteredCategories.some((c) => c.id === categoryId)
      ? categoryId
      : (filteredCategories[0]?.id ?? '');
    const resolvedWalletId = activeWallets.some((w) => w.id === walletId)
      ? walletId
      : (activeWallets[0]?.id ?? '');

    if (!resolvedCatId || !resolvedWalletId) {
      setFormError('Select a category and wallet.');
      return;
    }

    if (editing) {
      await updateRecurringRule(editing.id, {
        title: title.trim(),
        amountMinor,
        type,
        categoryId: resolvedCatId,
        walletId: resolvedWalletId,
        frequency,
        nextDueDate,
        reminderEnabled,
        notes: notes.trim() || null,
      });
    } else {
      await addRecurringRule({
        title: title.trim(),
        amountMinor,
        type,
        categoryId: resolvedCatId,
        walletId: resolvedWalletId,
        frequency,
        nextDueDate,
        reminderEnabled,
        notes: notes.trim() || null,
      });
    }
    setModalOpen(false);
  };

  const renderRuleCard = (rule: RecurringRuleWithDetails, isDue: boolean) => {
    const isIncome = rule.type === 'income';
    const freqLabel = FREQUENCIES.find((f) => f.key === rule.frequency)?.label ?? rule.frequency;
    return (
      <View
        key={rule.id}
        style={[
          styles.ruleCard,
          SHADOW.card,
          {
            backgroundColor: palette.cardBg,
            borderColor: isDue ? palette.primaryYellow : palette.cardBorder,
            opacity: rule.isActive ? 1 : 0.68,
          },
        ]}
      >
        <View style={styles.ruleTop}>
          <View style={[styles.iconWrap, { backgroundColor: `${rule.categoryColor}22` }]}>
            <AppIcon name={rule.categoryIcon} size={18} color={rule.categoryColor} />
          </View>
          <View style={styles.ruleCopy}>
            <Text numberOfLines={1} style={[styles.ruleTitle, { color: palette.primaryText }]}>
              {rule.title}
            </Text>
            <Text numberOfLines={1} style={[styles.ruleSub, { color: palette.secondaryText }]}>
              {freqLabel} · {rule.walletName}
            </Text>
            <Text
              style={[
                styles.ruleDue,
                { color: isDue ? palette.accentText : palette.mutedText },
              ]}
            >
              {isDue ? 'Due now · ' : 'Next: '}
              {formatDisplayDate(rule.nextDueDate, settings.dateFormat)}
              {rule.reminderEnabled && rule.isActive ? ' · Alert on' : ''}
            </Text>
          </View>

          <Text
            style={[
              styles.ruleAmount,
              { color: isIncome ? palette.income : palette.expense },
            ]}
          >
            {isIncome ? '+' : '-'}
            {formatCurrency(rule.amountMinor, settings.currencyCode, settings.locale, {
              showDecimals: false,
            })}
          </Text>
        </View>

        <View style={[styles.ruleActions, { borderTopColor: palette.divider }]}>
          <AnimatedPressable
            scaleDown={0.93}
            haptic="light"
            onPress={() => logRecurringRuleNow(rule.id)}
            contentStyle={[
              styles.logBtn,
              { backgroundColor: isDue ? palette.primaryYellow : palette.elevatedSurface },
            ]}
          >
            <AppIcon
              name="check-check"
              size={14}
              color={isDue ? palette.onYellow : palette.primaryText}
            />
            <Text
              style={[
                styles.logBtnText,
                { color: isDue ? palette.onYellow : palette.primaryText },
              ]}
            >
              Log Now
            </Text>
          </AnimatedPressable>

          <View style={styles.iconGroup}>
            <AnimatedPressable
              scaleDown={0.86}
              onPress={() => updateRecurringRule(rule.id, { isActive: !rule.isActive })}
              hitSlop={6}
              accessibilityLabel={rule.isActive ? 'Pause' : 'Resume'}
              contentStyle={[styles.smallIconBtn, { backgroundColor: palette.elevatedSurface }]}
            >
              <AppIcon
                name={rule.isActive ? 'pause' : 'play'}
                size={13}
                color={palette.primaryText}
              />
            </AnimatedPressable>
            <AnimatedPressable
              scaleDown={0.86}
              onPress={() => openEdit(rule)}
              hitSlop={6}
              contentStyle={[styles.smallIconBtn, { backgroundColor: palette.elevatedSurface }]}
            >
              <AppIcon name="pencil" size={13} color={palette.primaryText} />
            </AnimatedPressable>
            <AnimatedPressable
              scaleDown={0.86}
              onPress={() => setDeleteTarget(rule)}
              hitSlop={6}
              contentStyle={[styles.smallIconBtn, { backgroundColor: palette.dangerBg }]}
            >
              <AppIcon name="trash-2" size={13} color={palette.expense} />
            </AnimatedPressable>
          </View>
        </View>
      </View>
    );
  };

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <View style={styles.header}>
        <CircleIconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
        <Text style={[styles.headerTitle, { color: palette.primaryText }]}>Recurring</Text>
        <CircleIconButton
          icon="plus"
          backgroundColor={palette.primaryYellow}
          iconColor={palette.onYellow}
          accessibilityLabel="Add recurring rule"
          onPress={openCreate}
        />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(insets.bottom, 16) + SPACING.xxl },
        ]}
      >
        <View
          style={[
            styles.infoBanner,
            { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder },
          ]}
        >
          <AppIcon name="bell" size={16} color={palette.accentText} />
          <Text style={[styles.infoText, { color: palette.secondaryText }]}>
            {settings.notificationsEnabled
              ? 'Local reminders fire at 9:00 AM on due dates. Tap Log Now to record in one tap.'
              : 'Enable notifications in Settings to receive due-date alerts on this device.'}
          </Text>
        </View>

        {recurringRules.length === 0 ? (
          <EmptyState
            icon="repeat"
            title="No recurring bills or income"
            description="Save templates for rent, Wi-Fi, subscriptions, or salary so you can log them in one tap."
            actionLabel="Add Recurring"
            onAction={openCreate}
          />
        ) : (
          <>
            {dueRules.length > 0 && (
              <View style={styles.group}>
                <Text style={[styles.groupTitle, { color: palette.accentText }]}>
                  Due Now ({dueRules.length})
                </Text>
                {dueRules.map((r) => renderRuleCard(r, true))}
              </View>
            )}
            {upcomingRules.length > 0 && (
              <View style={styles.group}>
                <Text style={[styles.groupTitle, { color: palette.secondaryText }]}>
                  Upcoming ({upcomingRules.length})
                </Text>
                {upcomingRules.map((r) => renderRuleCard(r, false))}
              </View>
            )}
            {pausedRules.length > 0 && (
              <View style={styles.group}>
                <Text style={[styles.groupTitle, { color: palette.mutedText }]}>
                  Paused ({pausedRules.length})
                </Text>
                {pausedRules.map((r) => renderRuleCard(r, false))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Create / Edit Modal */}
      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <Pressable style={[styles.overlay, { backgroundColor: palette.overlay }]} onPress={() => setModalOpen(false)}>
          <Pressable
            style={[styles.sheet, SHADOW.card, { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder }]}
            onPress={() => {}}
          >
            <Text style={[styles.sheetTitle, { color: palette.primaryText }]}>
              {editing ? 'Edit Recurring Item' : 'New Recurring Item'}
            </Text>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetBody}>
              {/* Expense / Income Toggle */}
              <View style={styles.typeToggle}>
                {(['expense', 'income'] as const).map((t) => {
                  const active = type === t;
                  return (
                    <Pressable
                      key={t}
                      onPress={() => {
                        setType(t);
                        const first = categories.find((c) => c.type === t && !c.isArchived);
                        if (first) setCategoryId(first.id);
                      }}
                      style={[
                        styles.typeBtn,
                        {
                          backgroundColor: active
                            ? t === 'expense'
                              ? palette.expenseBg
                              : palette.incomeBg
                            : palette.cardBg,
                          borderColor: active
                            ? t === 'expense'
                              ? palette.expense
                              : palette.income
                            : palette.cardBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.typeBtnText,
                          {
                            color: active
                              ? t === 'expense'
                                ? palette.expense
                                : palette.income
                              : palette.secondaryText,
                          },
                        ]}
                      >
                        {t === 'expense' ? 'Bill / Expense' : 'Income'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Title</Text>
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  placeholder="e.g. Monthly Rent, Wi-Fi, Salary"
                  placeholderTextColor={palette.mutedText}
                  style={[styles.input, { backgroundColor: palette.elevatedSurface, color: palette.primaryText }]}
                />
              </View>

              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>
                  Amount ({settings.currencyCode})
                </Text>
                <TextInput
                  value={amountInput}
                  onChangeText={setAmountInput}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={palette.mutedText}
                  style={[styles.input, { backgroundColor: palette.elevatedSurface, color: palette.primaryText }]}
                />
              </View>

              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Frequency</Text>
                <View style={styles.chipWrap}>
                  {FREQUENCIES.map((f) => {
                    const active = frequency === f.key;
                    return (
                      <Pressable
                        key={f.key}
                        onPress={() => setFrequency(f.key)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? palette.primaryYellow : palette.cardBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            { color: active ? palette.onYellow : palette.primaryText },
                          ]}
                        >
                          {f.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <DatePickerField label="Next Due Date" value={nextDueDate} onChange={setNextDueDate} />

              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Category</Text>
                <View style={styles.chipWrap}>
                  {filteredCategories.map((cat) => {
                    const active = categoryId === cat.id;
                    return (
                      <Pressable
                        key={cat.id}
                        onPress={() => setCategoryId(cat.id)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? `${cat.color}28` : palette.cardBg,
                            borderColor: active ? cat.color : palette.cardBorder,
                            borderWidth: 1,
                          },
                        ]}
                      >
                        <AppIcon name={cat.icon} size={13} color={cat.color} />
                        <Text style={[styles.chipText, { color: palette.primaryText }]}>{cat.name}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Wallet</Text>
                <View style={styles.chipWrap}>
                  {activeWallets.map((w) => {
                    const active = walletId === w.id;
                    return (
                      <Pressable
                        key={w.id}
                        onPress={() => setWalletId(w.id)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? palette.primaryYellowDim : palette.cardBg,
                            borderColor: active ? palette.primaryYellow : palette.cardBorder,
                            borderWidth: 1,
                          },
                        ]}
                      >
                        <WalletIcon icon={w.icon} color={w.color} containerSize={20} />
                        <Text style={[styles.chipText, { color: palette.primaryText }]}>{w.name}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View
                style={[
                  styles.switchRow,
                  { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
                ]}
              >
                <View style={styles.switchCopy}>
                  <Text style={[styles.switchTitle, { color: palette.primaryText }]}>
                    Local Due-Date Reminder
                  </Text>
                  <Text style={[styles.switchSub, { color: palette.secondaryText }]}>
                    Notify on-device at 9:00 AM when due
                  </Text>
                </View>
                <Switch
                  value={reminderEnabled}
                  onValueChange={setReminderEnabled}
                  trackColor={{
                    false: palette.elevatedSurface,
                    true: palette.isDark ? palette.primaryYellow : palette.accentText,
                  }}
                  thumbColor={palette.white}
                />
              </View>

              {formError ? <Text style={[styles.errorText, { color: palette.expense }]}>{formError}</Text> : null}
            </ScrollView>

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
                <Text style={[styles.modalBtnText, { color: palette.onYellow }]}>Save</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <ConfirmDialog
        visible={!!deleteTarget}
        title="Delete Recurring Item?"
        message={`Remove "${deleteTarget?.title ?? ''}"? Past transactions logged from it will remain in your history.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          await deleteRecurringRule(target.id);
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
  headerTitle: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.xl },
  scroll: { paddingHorizontal: SPACING.lg, gap: SPACING.md },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  infoText: { flex: 1, fontFamily: FONT_FAMILY.regular, fontSize: FONT_SIZE.xs, lineHeight: 17 },
  group: { gap: SPACING.xs + 2 },
  groupTitle: { fontFamily: FONT_FAMILY.semiBold, fontSize: FONT_SIZE.sm },
  ruleCard: {
    borderRadius: RADIUS.xl,
    borderWidth: 1.2,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  ruleTop: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ruleCopy: { flex: 1, gap: 1 },
  ruleTitle: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.base },
  ruleSub: { fontFamily: FONT_FAMILY.regular, fontSize: FONT_SIZE.xs },
  ruleDue: { fontFamily: FONT_FAMILY.medium, fontSize: 11, marginTop: 1 },
  ruleAmount: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
    fontVariant: ['tabular-nums'],
  },
  ruleActions: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    gap: 8,
  },
  logBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  logBtnText: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.xs },
  iconGroup: { flexDirection: 'row', gap: 6, marginLeft: 'auto' },
  smallIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: RADIUS.xxl,
    borderTopRightRadius: RADIUS.xxl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  sheetTitle: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.xl },
  sheetBody: { gap: SPACING.md, paddingBottom: SPACING.xs },
  typeToggle: { flexDirection: 'row', gap: SPACING.xs },
  typeBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: 'center',
  },
  typeBtnText: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.sm },
  field: { gap: 6 },
  label: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.xs },
  input: {
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.base,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
  },
  chipText: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.xs },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    gap: SPACING.sm,
  },
  switchCopy: { flex: 1, gap: 2 },
  switchTitle: { fontFamily: FONT_FAMILY.semiBold, fontSize: FONT_SIZE.sm },
  switchSub: { fontFamily: FONT_FAMILY.regular, fontSize: 11 },
  errorText: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.xs },
  modalActions: { flexDirection: 'row', gap: SPACING.sm },
  modalBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
  },
  modalBtnText: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.md },
});
