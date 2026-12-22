import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { calculateGoalProgress } from '@/services/finance/calculations';
import { SELECTABLE_CATEGORY_COLORS } from '@/constants/categories';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { SavingsGoalWithProgress } from '@/types/models';
import { formatCurrency, minorToMajorInput, parseAmountToMinor } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/dates';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DatePickerField } from '@/components/common/DatePickerField';
import { EmptyState } from '@/components/common/EmptyState';
import { AnimatedPressable } from '@/components/common/Motion';
import { ScreenContainer } from '@/components/common/ScreenContainer';

const GOAL_ICONS = [
  'piggy-bank',
  'shield-check',
  'plane',
  'smartphone',
  'home',
  'car',
  'graduation-cap',
  'gift',
] as const;

function GoalProgressRing({
  percent,
  color,
  icon,
  trackColor,
}: {
  percent: number;
  color: string;
  icon: string;
  trackColor: string;
}) {
  const size = 60;
  const stroke = 5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <View style={styles.ringWrap}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={trackColor}
          strokeWidth={stroke}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          rotation="-90"
          origin={`${size / 2}, ${size / 2}`}
          fill="none"
        />
      </Svg>
      <View style={styles.ringCenter}>
        <AppIcon name={icon} size={20} color={color} />
      </View>
    </View>
  );
}

export default function SavingsGoalsScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const savingsGoals = usePennyStore((s) => s.savingsGoals);
  const settings = usePennyStore((s) => s.settings);
  const addSavingsGoal = usePennyStore((s) => s.addSavingsGoal);
  const updateSavingsGoal = usePennyStore((s) => s.updateSavingsGoal);
  const contributeToGoal = usePennyStore((s) => s.contributeToGoal);
  const deleteSavingsGoal = usePennyStore((s) => s.deleteSavingsGoal);

  const goals = useMemo(
    () => savingsGoals.map((g) => calculateGoalProgress(g)),
    [savingsGoals]
  );

  const totals = useMemo(() => {
    const saved = goals.reduce((s, g) => s + g.currentAmountMinor, 0);
    const target = goals.reduce((s, g) => s + g.targetAmountMinor, 0);
    return { saved, target };
  }, [goals]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SavingsGoalWithProgress | null>(null);
  const [name, setName] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [currentInput, setCurrentInput] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [icon, setIcon] = useState<string>('piggy-bank');
  const [color, setColor] = useState<string>('#64D891');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [adjustGoal, setAdjustGoal] = useState<SavingsGoalWithProgress | null>(null);
  const [adjustMode, setAdjustMode] = useState<'add' | 'withdraw'>('add');
  const [adjustInput, setAdjustInput] = useState('');
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavingsGoalWithProgress | null>(null);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setTargetInput('');
    setCurrentInput('');
    setTargetDate('');
    setIcon('piggy-bank');
    setColor('#64D891');
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (g: SavingsGoalWithProgress) => {
    setEditing(g);
    setName(g.name);
    setTargetInput(minorToMajorInput(g.targetAmountMinor));
    setCurrentInput(minorToMajorInput(g.currentAmountMinor));
    setTargetDate(g.targetDate ?? '');
    setIcon(g.icon);
    setColor(g.color);
    setNotes(g.notes ?? '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setFormError('Enter a goal name.');
      return;
    }
    const targetMinor = parseAmountToMinor(targetInput, { allowZero: false, allowNegative: false });
    if (targetMinor === null) {
      setFormError('Enter a valid positive target amount.');
      return;
    }
    const currentMinor =
      currentInput.trim() === ''
        ? 0
        : parseAmountToMinor(currentInput, { allowZero: true, allowNegative: false });
    if (currentMinor === null) {
      setFormError('Enter a valid starting saved amount.');
      return;
    }

    if (editing) {
      await updateSavingsGoal(editing.id, {
        name: name.trim(),
        targetAmountMinor: targetMinor,
        currentAmountMinor: currentMinor,
        targetDate: targetDate.trim() || null,
        icon,
        color,
        notes: notes.trim() || null,
      });
    } else {
      await addSavingsGoal({
        name: name.trim(),
        targetAmountMinor: targetMinor,
        currentAmountMinor: currentMinor,
        targetDate: targetDate.trim() || null,
        icon,
        color,
        notes: notes.trim() || null,
      });
    }
    setModalOpen(false);
  };

  const handleAdjustSave = async () => {
    if (!adjustGoal) return;
    const minor = parseAmountToMinor(adjustInput, { allowZero: false, allowNegative: false });
    if (minor === null) {
      setAdjustError('Enter a valid positive amount.');
      return;
    }
    const delta = adjustMode === 'add' ? minor : -minor;
    await contributeToGoal(adjustGoal.id, delta);
    setAdjustGoal(null);
    setAdjustInput('');
  };

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <View style={styles.header}>
        <CircleIconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
        <Text style={[styles.headerTitle, { color: palette.primaryText }]}>Savings Goals</Text>
        <CircleIconButton
          icon="plus"
          backgroundColor={palette.primaryYellow}
          iconColor={palette.onYellow}
          accessibilityLabel="Add savings goal"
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
        {goals.length > 0 && (
          <View style={[styles.summaryCard, SHADOW.card, { backgroundColor: palette.primaryYellow }]}>
            <Text style={[styles.summaryEyebrow, { color: palette.onYellowMuted }]}>
              Total Saved Across Goals
            </Text>
            <Text style={[styles.summaryHero, { color: palette.onYellow }]}>
              {formatCurrency(totals.saved, settings.currencyCode, settings.locale, {
                showDecimals: false,
              })}
            </Text>
            <Text style={[styles.summaryMeta, { color: palette.onYellowMuted }]}>
              of{' '}
              {formatCurrency(totals.target, settings.currencyCode, settings.locale, {
                showDecimals: false,
              })}{' '}
              target · {goals.filter((g) => g.isCompleted).length}/{goals.length} completed
            </Text>
          </View>
        )}

        {goals.length === 0 ? (
          <EmptyState
            icon="piggy-bank"
            title="No savings goals yet"
            description="Create a sinking fund for an emergency fund, new phone, or travel goal and track your progress visually."
            actionLabel="Create Goal"
            onAction={openCreate}
          />
        ) : (
          goals.map((goal) => (
            <View
              key={goal.id}
              style={[
                styles.goalCard,
                SHADOW.card,
                { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
              ]}
            >
              <View style={styles.goalTop}>
                <GoalProgressRing
                  percent={goal.percent}
                  color={goal.color}
                  icon={goal.icon}
                  trackColor={palette.elevatedSurface}
                />

                <View style={styles.goalCopy}>
                  <View style={styles.goalTitleRow}>
                    <Text numberOfLines={1} style={[styles.goalName, { color: palette.primaryText }]}>
                      {goal.name}
                    </Text>
                    {goal.isCompleted && (
                      <View style={[styles.donePill, { backgroundColor: palette.incomeBg }]}>
                        <AppIcon name="check" size={11} color={palette.income} strokeWidth={3} />
                        <Text style={[styles.doneText, { color: palette.income }]}>Done</Text>
                      </View>
                    )}
                  </View>

                  <Text style={[styles.goalAmounts, { color: palette.primaryText }]}>
                    {formatCurrency(goal.currentAmountMinor, settings.currencyCode, settings.locale, {
                      showDecimals: false,
                    })}{' '}
                    <Text style={{ color: palette.secondaryText, fontFamily: FONT_FAMILY.regular }}>
                      /{' '}
                      {formatCurrency(goal.targetAmountMinor, settings.currencyCode, settings.locale, {
                        showDecimals: false,
                      })}{' '}
                      ({Math.round(goal.percent)}%)
                    </Text>
                  </Text>

                  {goal.targetDate ? (
                    <Text style={[styles.goalMeta, { color: palette.secondaryText }]}>
                      Target: {formatDisplayDate(goal.targetDate, settings.dateFormat)}
                      {goal.daysRemaining !== null && !goal.isCompleted
                        ? ` · ${goal.daysRemaining}d left`
                        : ''}
                    </Text>
                  ) : (
                    <Text style={[styles.goalMeta, { color: palette.secondaryText }]}>
                      {goal.isCompleted
                        ? 'Target reached!'
                        : `${formatCurrency(goal.remainingMinor, settings.currencyCode, settings.locale, { showDecimals: false })} remaining`}
                    </Text>
                  )}

                  {!goal.isCompleted && goal.recommendedMonthlyMinor !== null && goal.recommendedMonthlyMinor > 0 && (
                    <Text style={[styles.goalHint, { color: palette.accentText }]}>
                      Save ~
                      {formatCurrency(goal.recommendedMonthlyMinor, settings.currencyCode, settings.locale, {
                        showDecimals: false,
                      })}
                      /mo to reach on time
                    </Text>
                  )}
                </View>
              </View>

              <View style={[styles.goalActions, { borderTopColor: palette.divider }]}>
                <AnimatedPressable
                  scaleDown={0.92}
                  onPress={() => {
                    setAdjustGoal(goal);
                    setAdjustMode('add');
                    setAdjustInput('');
                    setAdjustError(null);
                  }}
                  contentStyle={[styles.quickBtn, { backgroundColor: palette.incomeBg }]}
                >
                  <AppIcon name="plus" size={14} color={palette.income} strokeWidth={2.5} />
                  <Text style={[styles.quickBtnText, { color: palette.income }]}>Add</Text>
                </AnimatedPressable>

                <AnimatedPressable
                  scaleDown={0.92}
                  onPress={() => {
                    setAdjustGoal(goal);
                    setAdjustMode('withdraw');
                    setAdjustInput('');
                    setAdjustError(null);
                  }}
                  contentStyle={[styles.quickBtn, { backgroundColor: palette.elevatedSurface }]}
                >
                  <AppIcon name="minus" size={14} color={palette.primaryText} strokeWidth={2.5} />
                  <Text style={[styles.quickBtnText, { color: palette.primaryText }]}>Withdraw</Text>
                </AnimatedPressable>

                <View style={styles.iconActionGroup}>
                  <AnimatedPressable
                    scaleDown={0.86}
                    onPress={() => openEdit(goal)}
                    hitSlop={6}
                    contentStyle={[styles.smallIconBtn, { backgroundColor: palette.elevatedSurface }]}
                  >
                    <AppIcon name="pencil" size={13} color={palette.primaryText} />
                  </AnimatedPressable>
                  <AnimatedPressable
                    scaleDown={0.86}
                    onPress={() => setDeleteTarget(goal)}
                    hitSlop={6}
                    contentStyle={[styles.smallIconBtn, { backgroundColor: palette.dangerBg }]}
                  >
                    <AppIcon name="trash-2" size={13} color={palette.expense} />
                  </AnimatedPressable>
                </View>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {/* Create / Edit Goal Modal */}
      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <Pressable style={[styles.overlay, { backgroundColor: palette.overlay }]} onPress={() => setModalOpen(false)}>
          <Pressable
            style={[styles.sheet, SHADOW.card, { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder }]}
            onPress={() => {}}
          >
            <Text style={[styles.sheetTitle, { color: palette.primaryText }]}>
              {editing ? 'Edit Goal' : 'New Savings Goal'}
            </Text>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetBody}>
              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Goal Name</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="e.g. Emergency Fund, Japan Trip"
                  placeholderTextColor={palette.mutedText}
                  style={[styles.input, { backgroundColor: palette.elevatedSurface, color: palette.primaryText }]}
                />
              </View>

              <View style={styles.twoCol}>
                <View style={styles.col}>
                  <Text style={[styles.label, { color: palette.secondaryText }]}>
                    Target ({settings.currencyCode})
                  </Text>
                  <TextInput
                    value={targetInput}
                    onChangeText={setTargetInput}
                    keyboardType="decimal-pad"
                    placeholder="20000"
                    placeholderTextColor={palette.mutedText}
                    style={[styles.input, { backgroundColor: palette.elevatedSurface, color: palette.primaryText }]}
                  />
                </View>
                <View style={styles.col}>
                  <Text style={[styles.label, { color: palette.secondaryText }]}>
                    Saved So Far
                  </Text>
                  <TextInput
                    value={currentInput}
                    onChangeText={setCurrentInput}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    placeholderTextColor={palette.mutedText}
                    style={[styles.input, { backgroundColor: palette.elevatedSurface, color: palette.primaryText }]}
                  />
                </View>
              </View>

              <DatePickerField label="Target Date (optional)" value={targetDate} onChange={setTargetDate} />

              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Icon</Text>
                <View style={styles.chipWrap}>
                  {GOAL_ICONS.map((ic) => (
                    <Pressable
                      key={ic}
                      onPress={() => setIcon(ic)}
                      style={[
                        styles.iconChoice,
                        {
                          backgroundColor: icon === ic ? `${color}30` : palette.cardBg,
                          borderColor: icon === ic ? color : palette.cardBorder,
                        },
                      ]}
                    >
                      <AppIcon name={ic} size={18} color={icon === ic ? color : palette.secondaryText} />
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Color</Text>
                <View style={styles.chipWrap}>
                  {SELECTABLE_CATEGORY_COLORS.slice(0, 8).map((sw) => (
                    <Pressable
                      key={sw}
                      onPress={() => setColor(sw)}
                      style={[
                        styles.colorDot,
                        { backgroundColor: sw, borderWidth: color === sw ? 3 : 0, borderColor: palette.white },
                      ]}
                    />
                  ))}
                </View>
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
                <Text style={[styles.modalBtnText, { color: palette.onYellow }]}>Save Goal</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Quick Add / Withdraw Modal */}
      <Modal
        visible={!!adjustGoal}
        transparent
        animationType="fade"
        onRequestClose={() => setAdjustGoal(null)}
      >
        <Pressable style={[styles.overlayCenter, { backgroundColor: palette.overlay }]} onPress={() => setAdjustGoal(null)}>
          <Pressable
            style={[styles.adjustCard, SHADOW.card, { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder }]}
            onPress={() => {}}
          >
            <Text style={[styles.sheetTitle, { color: palette.primaryText }]}>
              {adjustMode === 'add' ? 'Add Savings' : 'Withdraw Savings'}
            </Text>
            <Text style={[styles.sheetSub, { color: palette.secondaryText }]}>
              {adjustGoal?.name}
            </Text>
            <TextInput
              value={adjustInput}
              onChangeText={setAdjustInput}
              keyboardType="decimal-pad"
              placeholder="500"
              placeholderTextColor={palette.mutedText}
              autoFocus
              style={[styles.input, { backgroundColor: palette.elevatedSurface, color: palette.primaryText }]}
            />
            {adjustError ? <Text style={[styles.errorText, { color: palette.expense }]}>{adjustError}</Text> : null}
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setAdjustGoal(null)}
                style={[styles.modalBtn, { backgroundColor: palette.cardBg }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.primaryText }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleAdjustSave}
                style={[
                  styles.modalBtn,
                  { backgroundColor: adjustMode === 'add' ? palette.income : palette.primaryYellow },
                ]}
              >
                <Text style={[styles.modalBtnText, { color: palette.onYellow }]}>
                  {adjustMode === 'add' ? 'Add Funds' : 'Withdraw'}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <ConfirmDialog
        visible={!!deleteTarget}
        title="Delete Savings Goal?"
        message={`Remove "${deleteTarget?.name ?? ''}"? Your wallet balances and transactions will not be affected.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          await deleteSavingsGoal(target.id);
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
  summaryCard: {
    borderRadius: RADIUS.xxl,
    padding: SPACING.lg,
    gap: 4,
  },
  summaryEyebrow: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.sm },
  summaryHero: {
    fontFamily: FONT_FAMILY.extraBold,
    fontSize: 32,
    fontVariant: ['tabular-nums'],
  },
  summaryMeta: { fontFamily: FONT_FAMILY.semiBold, fontSize: FONT_SIZE.xs },
  goalCard: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  goalTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  ringWrap: {
    width: 60,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalCopy: { flex: 1, gap: 2 },
  goalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  goalName: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
    flexShrink: 1,
  },
  donePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  doneText: { fontFamily: FONT_FAMILY.bold, fontSize: 10 },
  goalAmounts: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
    fontVariant: ['tabular-nums'],
  },
  goalMeta: { fontFamily: FONT_FAMILY.regular, fontSize: FONT_SIZE.xs },
  goalHint: { fontFamily: FONT_FAMILY.semiBold, fontSize: 11, marginTop: 1 },
  goalActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
  },
  quickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  quickBtnText: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.xs },
  iconActionGroup: {
    flexDirection: 'row',
    gap: 6,
    marginLeft: 'auto',
  },
  smallIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  overlayCenter: { flex: 1, justifyContent: 'center', padding: SPACING.xl },
  sheet: {
    maxHeight: '86%',
    borderTopLeftRadius: RADIUS.xxl,
    borderTopRightRadius: RADIUS.xxl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  adjustCard: {
    borderRadius: RADIUS.xxl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  sheetTitle: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.xl },
  sheetSub: { fontFamily: FONT_FAMILY.regular, fontSize: FONT_SIZE.sm },
  sheetBody: { gap: SPACING.md, paddingBottom: SPACING.xs },
  field: { gap: 6 },
  twoCol: { flexDirection: 'row', gap: SPACING.sm },
  col: { flex: 1, gap: 6 },
  label: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.xs },
  input: {
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.base,
    fontVariant: ['tabular-nums'],
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  iconChoice: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorDot: { width: 30, height: 30, borderRadius: 15 },
  errorText: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.xs },
  modalActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: 4 },
  modalBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
  },
  modalBtnText: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.md },
});
