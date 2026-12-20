import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDashboardData } from '@/hooks/useDashboardData';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/theme';
import { formatCurrency } from '@/utils/currency';
import { formatMonthYear } from '@/utils/dates';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { UserAvatar } from '@/components/common/UserAvatar';
import { BalanceHeroCard } from '@/components/dashboard/BalanceHeroCard';
import { QuickActionsRow, type QuickActionItem } from '@/components/dashboard/QuickActionsRow';
import { WalletCarousel } from '@/components/dashboard/WalletCarousel';
import { TransactionRow } from '@/components/transactions/TransactionRow';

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
  } = useDashboardData();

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
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 96 }}
      >
        {/* Header matching Reference Screen 1 */}
        <View style={styles.header}>
          <Pressable
            onPress={() => router.navigate('/(tabs)/settings')}
            style={styles.profileRow}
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
          </Pressable>

          <View style={styles.headerActions}>
            <CircleIconButton
              icon="search"
              accessibilityLabel="Search transactions"
              onPress={() => router.push('/transactions')}
            />
            <CircleIconButton
              icon="bell"
              badge={alertCount > 0}
              accessibilityLabel="Notifications and budget alerts"
              onPress={() => router.push('/notifications')}
            />
          </View>
        </View>

        {/* Prominent Yellow Balance Card */}
        <View style={styles.heroWrap}>
          <BalanceHeroCard
            summary={balanceSummary}
            currencyCode={settings.currencyCode}
            locale={settings.locale}
          />
        </View>

        {/* Wallets Carousel */}
        <View style={styles.sectionBlock}>
          <WalletCarousel
            wallets={walletBalances}
            currencyCode={settings.currencyCode}
            locale={settings.locale}
            onPressWallet={() => router.push('/wallets')}
            onPressAddWallet={() => router.push('/wallets')}
          />
        </View>

        {/* Quick Actions Row */}
        <View style={styles.sectionBlock}>
          <QuickActionsRow actions={quickActions} />
        </View>

        {/* Recent Transactions Section */}
        <View style={styles.transactionsWrap}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: palette.primaryText }]}>
              Transactions
            </Text>
            <Pressable
              onPress={() => router.push('/transactions')}
              style={styles.seeAllBtn}
              hitSlop={8}
            >
              {recentExpenseTotalMinor > 0 ? (
                <Text style={[styles.totalHint, { color: palette.primaryText }]}>
                  {formatCurrency(recentExpenseTotalMinor, settings.currencyCode, settings.locale)}
                </Text>
              ) : (
                <Text style={[styles.seeAllText, { color: palette.accentText }]}>See All</Text>
              )}
              <AppIcon name="chevron-right" size={16} color={palette.secondaryText} />
            </Pressable>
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
                      />
                    ))}
                  </View>
                </View>
              ))}

              <Pressable
                onPress={() => router.push('/transactions')}
                style={[styles.viewAllFooter, { borderColor: palette.divider }]}
              >
                <Text style={[styles.viewAllText, { color: palette.accentText }]}>
                  View Full Transaction History
                </Text>
                <AppIcon name="arrow-right" size={15} color={palette.accentText} />
              </Pressable>
            </View>
          )}
        </View>
      </ScrollView>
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
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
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
