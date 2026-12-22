import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDashboardData } from '@/hooks/useDashboardData';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/theme';
import { formatCurrency } from '@/utils/currency';
import { formatMonthYear } from '@/utils/dates';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { AnimatedPressable, FadeSlideIn } from '@/components/common/Motion';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { UserAvatar } from '@/components/common/UserAvatar';
import { BalanceHeroCard } from '@/components/dashboard/BalanceHeroCard';
import { QuickActionsRow, type QuickActionItem } from '@/components/dashboard/QuickActionsRow';
import { WalletCarousel } from '@/components/dashboard/WalletCarousel';
import { TransactionRow } from '@/components/transactions/TransactionRow';
import type { TransactionWithDetails } from '@/types/models';
import { QuickGuideSheet } from '@/components/guide/QuickGuideSheet';
import { SpotlightTour } from '@/components/guide/SpotlightTour';
import {
  registerTourTarget,
  unregisterTourTarget,
  type TourTargetId,
} from '@/components/guide/tourTargets';

export default function HomeDashboardScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    settings,
    currentYear,
    currentMonth,
    walletBalances,
    balanceSummary,
    recentSections,
    recentExpenseTotalMinor,
    alertCount,
    safeToSpend,
    dueRecurringCount,
  } = useDashboardData();

  const updateSettings = usePennyStore((s) => s.updateSettings);
  const duplicateTransaction = usePennyStore((s) => s.duplicateTransaction);
  const deleteTransaction = usePennyStore((s) => s.deleteTransaction);
  const guideReplayTick = usePennyStore((s) => s.guideReplayTick);
  const [guideSheetOpen, setGuideSheetOpen] = useState(false);
  const [tourVisible, setTourVisible] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TransactionWithDetails | null>(null);
  const didAutoTourRef = useRef(false);
  const lastReplayTickRef = useRef(guideReplayTick);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const headerActionsRef = useRef<React.ComponentRef<typeof View>>(null);
  const heroRef = useRef<React.ComponentRef<typeof View>>(null);
  const walletsRef = useRef<React.ComponentRef<typeof View>>(null);
  const quickActionsRef = useRef<React.ComponentRef<typeof View>>(null);
  const transactionsRef = useRef<React.ComponentRef<typeof View>>(null);

  useEffect(() => {
    registerTourTarget('headerActions', (cb) => headerActionsRef.current?.measureInWindow(cb));
    registerTourTarget('hero', (cb) => heroRef.current?.measureInWindow(cb));
    registerTourTarget('wallets', (cb) => walletsRef.current?.measureInWindow(cb));
    registerTourTarget('quickActions', (cb) => quickActionsRef.current?.measureInWindow(cb));
    registerTourTarget('transactions', (cb) => transactionsRef.current?.measureInWindow(cb));
    return () => {
      unregisterTourTarget('headerActions');
      unregisterTourTarget('hero');
      unregisterTourTarget('wallets');
      unregisterTourTarget('quickActions');
      unregisterTourTarget('transactions');
    };
  }, []);

  // Auto-launch the spotlight walkthrough once for new users after onboarding
  useEffect(() => {
    if (didAutoTourRef.current) return;
    if (!settings.onboardingCompleted || settings.guideCompleted) return;
    didAutoTourRef.current = true;
    const timer = setTimeout(() => {
      setTourVisible(true);
    }, 650);
    return () => clearTimeout(timer);
  }, [settings.guideCompleted, settings.onboardingCompleted]);

  // Replay tour anytime triggered from Settings -> Interactive App Tour
  useEffect(() => {
    if (guideReplayTick !== lastReplayTickRef.current) {
      lastReplayTickRef.current = guideReplayTick;
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      const timer = setTimeout(() => setTourVisible(true), 220);
      return () => clearTimeout(timer);
    }
  }, [guideReplayTick]);

  const handleBeforeTourStep = useCallback(async (targetId: TourTargetId) => {
    if (targetId === 'hero' || targetId === 'headerActions' || targetId === 'wallets') {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      await new Promise((r) => setTimeout(r, 260));
    } else if (targetId === 'quickActions') {
      scrollRef.current?.scrollTo({ y: 120, animated: true });
      await new Promise((r) => setTimeout(r, 260));
    } else if (targetId === 'transactions') {
      scrollRef.current?.scrollTo({ y: 320, animated: true });
      await new Promise((r) => setTimeout(r, 280));
    }
  }, []);

  const handleFinishTour = useCallback(() => {
    setTourVisible(false);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    if (!settings.guideCompleted) {
      void updateSettings({ guideCompleted: true });
    }
  }, [settings.guideCompleted, updateSettings]);

  const quickActions: QuickActionItem[] = [
    ...(settings.receiptScannerEnabled
      ? [
          {
            key: 'scan',
            label: 'Scan Receipt',
            icon: 'scan-line',
            iconBg: palette.primaryYellow,
            iconColor: palette.onYellow,
            onPress: () => router.push('/scan-receipt'),
          },
        ]
      : []),
    {
      key: 'expense',
      label: 'Add Expense',
      icon: 'plus',
      iconBg: palette.expense,
      iconColor: palette.white,
      onPress: () => router.push({ pathname: '/transaction/new', params: { type: 'expense' } }),
    },
    {
      key: 'income',
      label: 'Add Income',
      icon: 'plus',
      iconBg: palette.income,
      iconColor: palette.onYellow,
      onPress: () => router.push({ pathname: '/transaction/new', params: { type: 'income' } }),
    },
    {
      key: 'transfer',
      label: 'Transfer',
      icon: 'arrow-left-right',
      iconBg: palette.chartBlue,
      iconColor: palette.white,
      onPress: () => router.push('/transfers'),
    },
    {
      key: 'goals',
      label: 'Goals',
      icon: 'piggy-bank',
      iconBg: palette.income,
      iconColor: palette.onYellow,
      onPress: () => router.push('/goals'),
    },
    {
      key: 'recurring',
      label: dueRecurringCount > 0 ? `Recurring (${dueRecurringCount})` : 'Recurring',
      icon: 'repeat',
      iconBg: palette.chartOrange,
      iconColor: palette.white,
      onPress: () => router.push('/recurring'),
    },
    ...(settings.aiEnabled
      ? [
          {
            key: 'ask-ai',
            label: 'Ask Penny AI',
            icon: 'sparkles',
            iconBg: palette.chartPurple,
            iconColor: palette.white,
            onPress: () => router.push('/ask-ai'),
          },
        ]
      : []),
    {
      key: 'stats',
      label: 'View Statistics',
      icon: 'bar-chart-3',
      iconBg: palette.chartBlue,
      iconColor: palette.white,
      onPress: () => router.navigate('/(tabs)/statistics'),
    },
    {
      key: 'budgets',
      label: 'Budgets',
      icon: 'target',
      iconBg: palette.primaryYellow,
      iconColor: palette.onYellow,
      onPress: () => router.push('/budgets'),
    },
    {
      key: 'reports',
      label: 'Reports',
      icon: 'file-text',
      iconBg: palette.chartPurple,
      iconColor: palette.white,
      onPress: () => router.push('/reports'),
    },
  ];

  return (
    <ScreenContainer>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 96 }}
      >
        {/* Header matching Reference Screen 1 */}
        <View style={styles.header}>
          <AnimatedPressable
            onPress={() => router.navigate('/(tabs)/settings')}
            scaleDown={0.97}
            style={styles.profileFlex}
            contentStyle={styles.profileRow}
          >
            <UserAvatar
              name={settings.userName}
              avatarUri={settings.avatarUri}
              size={44}
            />
            <View>
              <Text style={[styles.greeting, { color: palette.primaryText }]}>
                Hello, {settings.userName}
              </Text>
              <Text style={[styles.monthText, { color: palette.secondaryText }]}>
                {formatMonthYear(currentYear, currentMonth)}
              </Text>
            </View>
          </AnimatedPressable>

          <View ref={headerActionsRef} collapsable={false} style={styles.headerActions}>
            <CircleIconButton
              icon="help-circle"
              size={38}
              iconSize={18}
              accessibilityLabel="Open Penny user guide"
              onPress={() => setGuideSheetOpen(true)}
            />
            <CircleIconButton
              icon="search"
              size={38}
              iconSize={18}
              accessibilityLabel="Search transactions"
              onPress={() => router.push('/transactions')}
            />
            <CircleIconButton
              icon="bell"
              size={38}
              iconSize={18}
              badge={alertCount > 0}
              accessibilityLabel="Notifications and budget alerts"
              onPress={() => router.push('/notifications')}
            />
          </View>
        </View>

        {/* Prominent Yellow Balance Card */}
        <FadeSlideIn delay={0} offsetY={14} style={styles.heroWrap}>
          <View ref={heroRef} collapsable={false}>
            <BalanceHeroCard
              summary={balanceSummary}
              currencyCode={settings.currencyCode}
              locale={settings.locale}
            />
          </View>
        </FadeSlideIn>

        {/* Wallets Carousel */}
        <FadeSlideIn delay={55} offsetY={14} style={styles.sectionBlock}>
          <View ref={walletsRef} collapsable={false}>
            <WalletCarousel
              wallets={walletBalances}
              currencyCode={settings.currencyCode}
              locale={settings.locale}
              onPressWallet={() => router.push('/wallets')}
              onPressAddWallet={() => router.push('/wallets')}
            />
          </View>
        </FadeSlideIn>

        {/* Quick Actions Row */}
        <FadeSlideIn delay={105} offsetY={12} style={styles.sectionBlock}>
          <View ref={quickActionsRef} collapsable={false}>
            <QuickActionsRow actions={quickActions} />
          </View>
        </FadeSlideIn>

        {/* Compact 1-Line Daily Safe-to-Spend Pill (shown only when budgets exist) */}
        {safeToSpend.daysRemainingInMonth > 0 && safeToSpend.totalEffectiveBudgetMinor > 0 && (
          <FadeSlideIn delay={125} offsetY={10} style={styles.safePaceWrap}>
            <AnimatedPressable
              scaleDown={0.97}
              onPress={() => router.push('/budgets')}
              contentStyle={[
                styles.safePacePill,
                { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
              ]}
            >
              <AppIcon
                name={safeToSpend.totalRemainingMinor > 0 ? 'clock' : 'alert-triangle'}
                size={14}
                color={safeToSpend.totalRemainingMinor > 0 ? palette.accentText : palette.expense}
              />
              <Text numberOfLines={1} style={[styles.safePaceText, { color: palette.primaryText }]}>
                {safeToSpend.totalRemainingMinor > 0
                  ? `Safe to spend: ${formatCurrency(safeToSpend.safeToSpendPerDayMinor, settings.currencyCode, settings.locale, { showDecimals: false })}/day · ${safeToSpend.daysRemainingInMonth}d left`
                  : `Monthly budget reached · ${safeToSpend.daysRemainingInMonth}d left`}
              </Text>
              <AppIcon name="chevron-right" size={14} color={palette.mutedText} />
            </AnimatedPressable>
          </FadeSlideIn>
        )}

        {/* Recent Transactions Section */}
        <FadeSlideIn delay={150} offsetY={12} style={styles.transactionsWrap}>
          <View ref={transactionsRef} collapsable={false}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: palette.primaryText }]}>
              Transactions
            </Text>
            <AnimatedPressable
              onPress={() => router.push('/transactions')}
              scaleDown={0.93}
              hitSlop={8}
              contentStyle={styles.seeAllBtn}
            >
              {recentExpenseTotalMinor > 0 ? (
                <Text style={[styles.totalHint, { color: palette.primaryText }]}>
                  {formatCurrency(recentExpenseTotalMinor, settings.currencyCode, settings.locale)}
                </Text>
              ) : (
                <Text style={[styles.seeAllText, { color: palette.accentText }]}>See All</Text>
              )}
              <AppIcon name="chevron-right" size={16} color={palette.secondaryText} />
            </AnimatedPressable>
          </View>

          {recentSections.length === 0 ? (
            <EmptyState
              compact
              icon="receipt"
              title="No transactions yet"
              description="Tap the yellow + button below to record your first income or expense."
              actionLabel="Add Transaction"
              onAction={() => router.push('/transaction/new')}
            />
          ) : (
            <View style={styles.sectionsList}>
              {recentSections.map((section) => (
                <View key={section.dateKey} style={styles.groupBlock}>
                  <Text style={[styles.groupTitle, { color: palette.secondaryText }]}>
                    {section.title}
                  </Text>
                  <View style={styles.rowsList}>
                    {section.data.map((tx) => (
                      <TransactionRow
                        key={tx.id}
                        transaction={tx}
                        currencyCode={settings.currencyCode}
                        locale={settings.locale}
                        onPress={() =>
                          router.push({ pathname: '/transaction/[id]', params: { id: tx.id } })
                        }
                        onEdit={() =>
                          router.push({
                            pathname: '/transaction/[id]',
                            params: { id: tx.id, edit: '1' },
                          })
                        }
                        onDuplicate={() => {
                          void duplicateTransaction(tx);
                        }}
                        onDelete={() => setDeleteTarget(tx)}
                      />
                    ))}
                  </View>
                </View>
              ))}

              <AnimatedPressable
                scaleDown={0.97}
                onPress={() => router.push('/transactions')}
                contentStyle={[styles.viewAllFooter, { borderColor: palette.divider }]}
              >
                <Text style={[styles.viewAllText, { color: palette.accentText }]}>
                  View Full Transaction History
                </Text>
                <AppIcon name="arrow-right" size={15} color={palette.accentText} />
              </AnimatedPressable>
            </View>
          )}
          </View>
        </FadeSlideIn>
      </ScrollView>

      <QuickGuideSheet
        visible={guideSheetOpen}
        onClose={() => setGuideSheetOpen(false)}
        onStartTour={() => setTourVisible(true)}
        onNavigate={(route) => router.push(route)}
      />

      <SpotlightTour
        visible={tourVisible}
        onFinish={handleFinishTour}
        onSkip={handleFinishTour}
        onBeforeStep={handleBeforeTourStep}
      />

      <ConfirmDialog
        visible={!!deleteTarget}
        title="Delete Transaction?"
        message={`Remove "${deleteTarget?.title ?? ''}"? All balances, budgets, and charts will recalculate immediately.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          await deleteTransaction(target.id);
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
  profileFlex: {
    flex: 1,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  greeting: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.lg,
  },
  monthText: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.sm,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  heroWrap: {
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
  },
  sectionBlock: {
    marginBottom: SPACING.md,
  },
  safePaceWrap: {
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  safePacePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  safePaceText: {
    flex: 1,
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
    fontVariant: ['tabular-nums'],
  },
  transactionsWrap: {
    paddingHorizontal: SPACING.lg,
    marginTop: SPACING.xs,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  sectionTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.lg,
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  totalHint: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
    fontVariant: ['tabular-nums'],
  },
  seeAllText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.sm,
  },
  sectionsList: {
    gap: SPACING.md,
  },
  groupBlock: {
    gap: SPACING.xs,
  },
  groupTitle: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.sm,
    marginBottom: 2,
  },
  rowsList: {
    gap: SPACING.xs,
  },
  viewAllFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    marginTop: 2,
  },
  viewAllText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.md,
  },
});
