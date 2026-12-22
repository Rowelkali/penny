import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePennyStore } from '@/store/usePennyStore';
import { useStatisticsData } from '@/hooks/useStatisticsData';
import { useDashboardData } from '@/hooks/useDashboardData';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { ChartRangeKey, CustomDateRange } from '@/types/models';
import { formatCurrency } from '@/utils/currency';
import { addDays, formatMonthYear, getMonthBounds, getNextMonth, getPreviousMonth, getTodayString } from '@/utils/dates';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { DatePickerField } from '@/components/common/DatePickerField';
import { EmptyState } from '@/components/common/EmptyState';
import { MonthYearPickerModal } from '@/components/common/MonthYearPickerModal';
import { AnimatedPressable, FadeSlideIn } from '@/components/common/Motion';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { CategoryDonutChart } from '@/components/charts/CategoryDonutChart';
import { MonthlyTrendChart } from '@/components/charts/MonthlyTrendChart';
import { CategoryGridCard } from '@/components/statistics/CategoryGridCard';
import { InsightCard } from '@/components/statistics/InsightCard';

const RANGE_OPTIONS: { key: ChartRangeKey; label: string }[] = [
  { key: '7D', label: '7D' },
  { key: '1M', label: '1M' },
  { key: '3M', label: '3M' },
  { key: '6M', label: '6M' },
  { key: '1Y', label: '1Y' },
  { key: 'CUSTOM', label: 'Custom' },
];

export default function StatisticsScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const setSelectedPeriod = usePennyStore((s) => s.setSelectedPeriod);
  const { alertCount } = useDashboardData();

  const [activeTab, setActiveTab] = useState<'categories' | 'monthly'>('categories');
  const [rangeKey, setRangeKey] = useState<ChartRangeKey>('6M');
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customRange, setCustomRange] = useState<CustomDateRange>(() => ({
    startDate: addDays(getTodayString(), -30),
    endDate: getTodayString(),
  }));
  const [draftStart, setDraftStart] = useState(customRange.startDate);
  const [draftEnd, setDraftEnd] = useState(customRange.endDate);

  const {
    selectedYear,
    selectedMonth,
    categoryBreakdown,
    totalMonthSpendingMinor,
    trend,
    insights,
    settings,
  } = useStatisticsData(rangeKey, customRange);

  const pairedCategories = useMemo(() => {
    const pairs: (typeof categoryBreakdown)[] = [];
    for (let i = 0; i < categoryBreakdown.length; i += 2) {
      pairs.push(categoryBreakdown.slice(i, i + 2));
    }
    return pairs;
  }, [categoryBreakdown]);

  const pairedInsights = useMemo(() => {
    const pairs: (typeof insights)[] = [];
    for (let i = 0; i < insights.length; i += 2) {
      pairs.push(insights.slice(i, i + 2));
    }
    return pairs;
  }, [insights]);

  const handleStepMonth = (dir: -1 | 1) => {
    const next =
      dir === -1
        ? getPreviousMonth(selectedYear, selectedMonth)
        : getNextMonth(selectedYear, selectedMonth);
    setSelectedPeriod(next.year, next.month);
  };

  const expenseDeltaPositive = trend.expenseDeltaMinor > 0;
  const hasPrevMonthBaseline = trend.previousMonthExpenseMinor > 0;

  return (
    <ScreenContainer>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 96 }}
      >
        {/* Header matching Screens 2 & 3 */}
        <View style={styles.header}>
          <CircleIconButton
            icon="chevron-left"
            accessibilityLabel="Back to home"
            onPress={() => router.navigate('/(tabs)')}
          />
          <Text style={[styles.headerTitle, { color: palette.primaryText }]}>Statistics</Text>
          <View style={styles.headerRight}>
            <CircleIconButton
              icon="search"
              accessibilityLabel="Search transactions"
              onPress={() => router.push('/transactions')}
            />
            <CircleIconButton
              icon="bell"
              badge={alertCount > 0}
              accessibilityLabel="Notifications"
              onPress={() => router.push('/notifications')}
            />
          </View>
        </View>

        {/* Segmented Control */}
        <View style={styles.segmentWrap}>
          <SegmentedControl
            options={[
              { key: 'categories', label: 'Categories' },
              { key: 'monthly', label: 'Monthly Spending' },
            ]}
            value={activeTab}
            onChange={setActiveTab}
          />
        </View>

        {activeTab === 'categories' ? (
          <FadeSlideIn key="categories" offsetY={10} duration={220} style={styles.body}>
            {/* Subtle Month Stepper */}
            <View style={styles.monthBar}>
              <AnimatedPressable
                scaleDown={0.86}
                onPress={() => handleStepMonth(-1)}
                contentStyle={[styles.stepBtn, { backgroundColor: palette.secondaryBg }]}
              >
                <AppIcon name="chevron-left" size={18} color={palette.primaryText} />
              </AnimatedPressable>
              <AnimatedPressable
                scaleDown={0.95}
                onPress={() => setMonthPickerOpen(true)}
                contentStyle={styles.monthCenter}
              >
                <Text style={[styles.monthBarText, { color: palette.primaryText }]}>
                  {formatMonthYear(selectedYear, selectedMonth)}
                </Text>
              </AnimatedPressable>
              <AnimatedPressable
                scaleDown={0.86}
                onPress={() => handleStepMonth(1)}
                contentStyle={[styles.stepBtn, { backgroundColor: palette.secondaryBg }]}
              >
                <AppIcon name="chevron-right" size={18} color={palette.primaryText} />
              </AnimatedPressable>
            </View>

            {/* Donut Chart matching Screen 2 */}
            <CategoryDonutChart
              items={categoryBreakdown}
              totalMinor={totalMonthSpendingMinor}
              year={selectedYear}
              month={selectedMonth}
              currencyCode={settings.currencyCode}
              locale={settings.locale}
              onPressMonth={() => setMonthPickerOpen(true)}
            />

            {/* Manage Categories Action */}
            <View style={styles.catToolbar}>
              <Text style={[styles.subHeading, { color: palette.primaryText }]}>
                Spending Breakdown
              </Text>
              <AnimatedPressable
                scaleDown={0.93}
                onPress={() => router.push('/categories')}
                contentStyle={[styles.manageCatBtn, { backgroundColor: palette.secondaryBg }]}
              >
                <AppIcon name="plus" size={14} color={palette.accentText} />
                <Text style={[styles.manageCatText, { color: palette.accentText }]}>
                  Categories
                </Text>
              </AnimatedPressable>
            </View>

            {/* 2-Column Category Grid */}
            {categoryBreakdown.length === 0 ? (
              <EmptyState
                compact
                icon="pie-chart"
                title="No spending this month"
                description={`Expenses logged in ${formatMonthYear(selectedYear, selectedMonth)} will appear here.`}
                actionLabel="Add Expense"
                onAction={() =>
                  router.push({ pathname: '/transaction/new', params: { type: 'expense' } })
                }
              />
            ) : (
              <View style={styles.grid}>
                {pairedCategories.map((pair, idx) => (
                  <View key={idx} style={styles.gridRow}>
                    {pair.map((item) => {
                      const bounds = getMonthBounds(selectedYear, selectedMonth);
                      return (
                        <CategoryGridCard
                          key={item.categoryId}
                          item={item}
                          currencyCode={settings.currencyCode}
                          locale={settings.locale}
                          onPress={() =>
                            router.push({
                              pathname: '/transactions',
                              params: {
                                categoryId: item.categoryId,
                                type: 'expense',
                                startDate: bounds.startDate,
                                endDate: bounds.endDate,
                              },
                            })
                          }
                        />
                      );
                    })}
                    {pair.length === 1 && <View style={styles.gridSpacer} />}
                  </View>
                ))}
              </View>
            )}
          </FadeSlideIn>
        ) : (
          <FadeSlideIn key="monthly" offsetY={10} duration={220} style={styles.body}>
            {/* Large Monthly Analytics Card matching Screen 3 */}
            <View
              style={[
                styles.analyticsCard,
                SHADOW.card,
                { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
              ]}
            >
              <View style={styles.analyticsTop}>
                <View style={styles.analyticsCopy}>
                  <Text style={[styles.analyticsEyebrow, { color: palette.secondaryText }]}>
                    {rangeKey === '7D'
                      ? '7-day expenses'
                      : rangeKey === '1M'
                        ? 'Monthly expenses'
                        : 'Avg. monthly expenses'}
                  </Text>
                  <Text
                    adjustsFontSizeToFit
                    numberOfLines={1}
                    minimumFontScale={0.6}
                    style={[styles.analyticsHero, { color: palette.primaryText }]}
                  >
                    {formatCurrency(
                      rangeKey === '7D' || rangeKey === '1M'
                        ? trend.totalExpenseMinor
                        : trend.averageMonthlyExpenseMinor,
                      settings.currencyCode,
                      settings.locale
                    )}
                  </Text>

                  <View style={styles.deltaRow}>
                    {hasPrevMonthBaseline ? (
                      <>
                        <AppIcon
                          name={expenseDeltaPositive ? 'trending-up' : 'trending-down'}
                          size={14}
                          color={expenseDeltaPositive ? palette.expense : palette.income}
                        />
                        <Text
                          style={[
                            styles.deltaValue,
                            { color: expenseDeltaPositive ? palette.expense : palette.income },
                          ]}
                        >
                          {formatCurrency(
                            Math.abs(trend.expenseDeltaMinor),
                            settings.currencyCode,
                            settings.locale,
                            { showDecimals: false }
                          )}
                        </Text>
                        <Text style={[styles.deltaLabel, { color: palette.secondaryText }]}>
                          {expenseDeltaPositive ? 'more' : 'less'} than last month
                        </Text>
                      </>
                    ) : (
                      <Text style={[styles.deltaLabel, { color: palette.secondaryText }]}>
                        Log last month’s spending for MoM comparison
                      </Text>
                    )}
                  </View>
                </View>

                <AnimatedPressable
                  scaleDown={0.88}
                  onPress={() => router.push('/reports')}
                  contentStyle={[styles.moreBtn, { backgroundColor: palette.elevatedSurface }]}
                  accessibilityLabel="Open full reports"
                >
                  <AppIcon name="more-horizontal" size={18} color={palette.primaryText} />
                </AnimatedPressable>
              </View>

              {/* Income / Expense Legend */}
              <View style={styles.legendRow}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendRing, { borderColor: palette.chartBlue }]} />
                  <Text style={[styles.legendText, { color: palette.secondaryText }]}>Income</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendRing, { borderColor: palette.expense }]} />
                  <Text style={[styles.legendText, { color: palette.secondaryText }]}>Expense</Text>
                </View>
              </View>

              {/* Interactive Victory Native Line Chart */}
              <MonthlyTrendChart
                buckets={trend.buckets}
                currencyCode={settings.currencyCode}
                locale={settings.locale}
                hasAnyData={trend.hasAnyData}
              />

              {/* Range Filter Pills matching Screen 3 */}
              <View style={styles.rangeRow}>
                {RANGE_OPTIONS.map((opt) => {
                  const active = rangeKey === opt.key;
                  return (
                    <AnimatedPressable
                      key={opt.key}
                      scaleDown={0.9}
                      haptic="selection"
                      onPress={() => {
                        if (opt.key === 'CUSTOM') {
                          setDraftStart(customRange.startDate);
                          setDraftEnd(customRange.endDate);
                          setCustomModalOpen(true);
                        } else {
                          setRangeKey(opt.key);
                        }
                      }}
                      style={{ flex: 1 }}
                      contentStyle={[
                        styles.rangePill,
                        {
                          backgroundColor: active ? palette.rangeActiveBg : 'transparent',
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.rangeLabel,
                          {
                            color: active ? palette.rangeActiveText : palette.secondaryText,
                            fontFamily: active ? FONT_FAMILY.bold : FONT_FAMILY.medium,
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </AnimatedPressable>
                  );
                })}
              </View>
            </View>

            {/* Computed Financial Insights Grid matching Screen 3 */}
            <View style={styles.grid}>
              {pairedInsights.map((pair, idx) => (
                <View key={idx} style={styles.gridRow}>
                  {pair.map((ins) => (
                    <InsightCard key={ins.id} insight={ins} />
                  ))}
                  {pair.length === 1 && <View style={styles.gridSpacer} />}
                </View>
              ))}
            </View>
          </FadeSlideIn>
        )}
      </ScrollView>

      <MonthYearPickerModal
        visible={monthPickerOpen}
        year={selectedYear}
        month={selectedMonth}
        onSelect={(y, m) => setSelectedPeriod(y, m)}
        onClose={() => setMonthPickerOpen(false)}
      />

      {/* Custom Date Range Modal */}
      <Modal
        visible={customModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCustomModalOpen(false)}
      >
        <Pressable
          style={[styles.overlay, { backgroundColor: palette.overlay }]}
          onPress={() => setCustomModalOpen(false)}
        >
          <Pressable
            style={[
              styles.modalCard,
              SHADOW.card,
              { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
            ]}
            onPress={() => {}}
          >
            <Text style={[styles.modalTitle, { color: palette.primaryText }]}>
              Custom Date Range
            </Text>
            <View style={styles.modalFields}>
              <DatePickerField label="Start Date" value={draftStart} onChange={setDraftStart} />
              <DatePickerField label="End Date" value={draftEnd} onChange={setDraftEnd} />
            </View>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setCustomModalOpen(false)}
                style={[styles.modalBtn, { backgroundColor: palette.elevatedSurface }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.primaryText }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setCustomRange({
                    startDate: draftStart <= draftEnd ? draftStart : draftEnd,
                    endDate: draftStart <= draftEnd ? draftEnd : draftStart,
                  });
                  setRangeKey('CUSTOM');
                  setCustomModalOpen(false);
                }}
                style={[styles.modalBtn, { backgroundColor: palette.primaryYellow }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.onYellow }]}>Apply</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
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
  headerRight: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  segmentWrap: {
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
  },
  body: {
    paddingHorizontal: SPACING.lg,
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
  monthCenter: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
  },
  monthBarText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.base,
  },
  catToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.xs,
  },
  subHeading: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.lg,
  },
  manageCatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  manageCatText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
  },
  grid: {
    gap: SPACING.sm,
  },
  gridRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  gridSpacer: {
    flex: 1,
  },
  analyticsCard: {
    borderRadius: RADIUS.xxl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  analyticsTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  analyticsCopy: {
    flex: 1,
  },
  analyticsEyebrow: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.sm,
    marginBottom: 2,
  },
  analyticsHero: {
    fontFamily: FONT_FAMILY.extraBold,
    fontSize: FONT_SIZE.statHero,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.6,
  },
  deltaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  deltaValue: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
    fontVariant: ['tabular-nums'],
  },
  deltaLabel: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.sm,
  },
  moreBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendRing: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    borderWidth: 2,
  },
  legendText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
  },
  rangeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    gap: 4,
  },
  rangePill: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
  },
  rangeLabel: {
    fontSize: FONT_SIZE.xs,
  },
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.xl,
    gap: SPACING.lg,
  },
  modalTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xl,
  },
  modalFields: {
    gap: SPACING.md,
  },
  modalActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  modalBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
  },
  modalBtnText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
});
