import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Bar, CartesianChart } from 'victory-native';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { getDatabase } from '@/database';
import { calculateFinancialReport } from '@/services/finance/calculations';
import { exportAndShareCsv } from '@/services/dataPortability/csvExport';
import { exportAndShareJsonBackup } from '@/services/dataPortability/jsonBackup';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { ReportGrouping } from '@/types/models';
import { formatCompactCurrency, formatCurrency } from '@/utils/currency';
import { addDays, getMonthBounds, getTodayString, getWeekStart } from '@/utils/dates';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { DatePickerField } from '@/components/common/DatePickerField';
import { EmptyState } from '@/components/common/EmptyState';
import { ScreenContainer } from '@/components/common/ScreenContainer';

const GROUPINGS: { key: ReportGrouping; label: string }[] = [
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'annual', label: 'Annual' },
  { key: 'custom', label: 'Custom' },
];

export default function ReportsScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const transactions = usePennyStore((s) => s.transactions);
  const transactionsWithDetails = usePennyStore((s) => s.transactionsWithDetails);
  const categories = usePennyStore((s) => s.categories);
  const settings = usePennyStore((s) => s.settings);
  const showToast = usePennyStore((s) => s.showToast);

  const today = getTodayString();
  const now = new Date();
  const [grouping, setGrouping] = useState<ReportGrouping>('monthly');
  const [customStart, setCustomStart] = useState(addDays(today, -30));
  const [customEnd, setCustomEnd] = useState(today);
  const [exporting, setExporting] = useState(false);

  const bounds = useMemo(() => {
    switch (grouping) {
      case 'daily':
        return { startDate: addDays(today, -13), endDate: today };
      case 'weekly': {
        const ws = getWeekStart(today, settings.weekStartDay);
        return { startDate: addDays(ws, -42), endDate: addDays(ws, 6) };
      }
      case 'annual':
        return { startDate: `${now.getFullYear() - 3}-01-01`, endDate: `${now.getFullYear()}-12-31` };
      case 'custom':
        return customStart <= customEnd
          ? { startDate: customStart, endDate: customEnd }
          : { startDate: customEnd, endDate: customStart };
      case 'monthly':
      default: {
        const startYear = now.getMonth() < 5 ? now.getFullYear() - 1 : now.getFullYear();
        const startMonth = ((now.getMonth() + 7) % 12) + 1;
        return {
          startDate: getMonthBounds(startYear, startMonth).startDate,
          endDate: getMonthBounds(now.getFullYear(), now.getMonth() + 1).endDate,
        };
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grouping, customStart, customEnd, settings.weekStartDay, today]);

  const report = useMemo(
    () =>
      calculateFinancialReport(
        transactions,
        categories,
        bounds.startDate,
        bounds.endDate,
        grouping,
        settings.weekStartDay
      ),
    [transactions, categories, bounds.startDate, bounds.endDate, grouping, settings.weekStartDay]
  );

  const filteredDetails = useMemo(
    () =>
      transactionsWithDetails.filter(
        (t) => t.transactionDate >= report.startDate && t.transactionDate <= report.endDate
      ),
    [transactionsWithDetails, report.startDate, report.endDate]
  );

  const barData = useMemo(() => {
    const rows = report.rows.slice(-6);
    if (rows.length === 0) return [];
    const safe =
      rows.length >= 2
        ? rows
        : [
            rows[0]!,
            {
              key: 'pad',
              label: '',
              startDate: '',
              endDate: '',
              incomeMinor: 0,
              expenseMinor: 0,
              netSavingsMinor: 0,
              transactionCount: 0,
            },
          ];
    return safe.map((r, i) => ({
      x: i,
      income: r.incomeMinor / 100,
      expense: r.expenseMinor / 100,
    }));
  }, [report.rows]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      await exportAndShareCsv(
        filteredDetails,
        settings.currencyCode,
        `penny-report-${report.startDate}-to-${report.endDate}.csv`
      );
      showToast('CSV report exported', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to export CSV', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleExportJson = async () => {
    setExporting(true);
    try {
      const db = await getDatabase();
      await exportAndShareJsonBackup(db);
      showToast('JSON backup exported', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to export backup', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <View style={styles.header}>
        <CircleIconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
        <Text style={[styles.headerTitle, { color: palette.primaryText }]}>Financial Reports</Text>
        <CircleIconButton
          icon="share-2"
          accessibilityLabel="Export CSV"
          onPress={handleExportCsv}
        />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Grouping Pills */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsRow}>
          {GROUPINGS.map((g) => {
            const active = grouping === g.key;
            return (
              <Pressable
                key={g.key}
                onPress={() => setGrouping(g.key)}
                style={[
                  styles.pill,
                  { backgroundColor: active ? palette.primaryYellow : palette.cardBg },
                ]}
              >
                <Text
                  style={[
                    styles.pillText,
                    { color: active ? palette.onYellow : palette.secondaryText },
                  ]}
                >
                  {g.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {grouping === 'custom' && (
          <View style={styles.customDates}>
            <View style={styles.dateCol}>
              <DatePickerField label="Start Date" value={customStart} onChange={setCustomStart} />
            </View>
            <View style={styles.dateCol}>
              <DatePickerField label="End Date" value={customEnd} onChange={setCustomEnd} />
            </View>
          </View>
        )}

        {/* Period Summary Card */}
        <View style={[styles.summaryCard, SHADOW.card, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
          <Text style={[styles.rangeCaption, { color: palette.secondaryText }]}>
            {report.startDate} to {report.endDate}
          </Text>
          <View style={styles.kpiRow}>
            <View style={styles.kpi}>
              <Text style={[styles.kpiLabel, { color: palette.secondaryText }]}>Income</Text>
              <Text style={[styles.kpiVal, { color: palette.income }]}>
                {formatCurrency(report.summary.totalIncomeMinor, settings.currencyCode, settings.locale, { showDecimals: false })}
              </Text>
            </View>
            <View style={styles.kpi}>
              <Text style={[styles.kpiLabel, { color: palette.secondaryText }]}>Expenses</Text>
              <Text style={[styles.kpiVal, { color: palette.expense }]}>
                {formatCurrency(report.summary.totalExpenseMinor, settings.currencyCode, settings.locale, { showDecimals: false })}
              </Text>
            </View>
          </View>
          <View style={[styles.savingsBox, { backgroundColor: palette.secondaryBg }]}>
            <Text style={[styles.kpiLabel, { color: palette.secondaryText }]}>Net Savings</Text>
            <View style={styles.savingsRow}>
              <Text
                style={[
                  styles.savingsVal,
                  { color: report.summary.netSavingsMinor >= 0 ? palette.primaryYellow : palette.expense },
                ]}
              >
                {formatCurrency(report.summary.netSavingsMinor, settings.currencyCode, settings.locale)}
              </Text>
              {report.summary.savingsRatePercent !== null && (
                <Text style={[styles.rateBadge, { color: palette.secondaryText }]}>
                  {report.summary.savingsRatePercent.toFixed(1)}% rate
                </Text>
              )}
            </View>
          </View>
        </View>

        {!report.hasData ? (
          <EmptyState
            icon="file-text"
            title="No data in this period"
            description="Record income or expenses within this timeframe to generate breakdown charts and savings trends."
          />
        ) : (
          <>
            {/* Income vs Expense Comparison Bar Chart */}
            {barData.length > 0 && (
              <View style={[styles.sectionCard, SHADOW.card, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
                <Text style={[styles.sectionTitle, { color: palette.primaryText }]}>
                  Income vs Expenses
                </Text>
                <View style={{ height: 180 }}>
                  <CartesianChart
                    data={barData}
                    xKey="x"
                    yKeys={['income', 'expense']}
                    domainPadding={{ left: 24, right: 24, top: 14, bottom: 0 }}
                  >
                    {({ points, chartBounds }) => (
                      <>
                        <Bar
                          points={points.income}
                          chartBounds={chartBounds}
                          color={palette.income}
                          barWidth={14}
                          roundedCorners={{ topLeft: 5, topRight: 5 }}
                        />
                        <Bar
                          points={points.expense}
                          chartBounds={chartBounds}
                          color={palette.expense}
                          barWidth={14}
                          roundedCorners={{ topLeft: 5, topRight: 5 }}
                        />
                      </>
                    )}
                  </CartesianChart>
                </View>
                <View style={styles.legendRow}>
                  <View style={styles.legendItem}>
                    <View style={[styles.dot, { backgroundColor: palette.income }]} />
                    <Text style={[styles.legendText, { color: palette.secondaryText }]}>Income</Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View style={[styles.dot, { backgroundColor: palette.expense }]} />
                    <Text style={[styles.legendText, { color: palette.secondaryText }]}>Expenses</Text>
                  </View>
                </View>
              </View>
            )}

            {/* Savings Trend Table */}
            <View style={[styles.sectionCard, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
              <Text style={[styles.sectionTitle, { color: palette.primaryText }]}>
                Savings Trend
              </Text>
              {report.rows.map((r, idx) => (
                <View
                  key={r.key}
                  style={[
                    styles.trendRow,
                    idx < report.rows.length - 1 && { borderBottomWidth: 1, borderBottomColor: palette.divider },
                  ]}
                >
                  <View style={styles.trendLeft}>
                    <Text style={[styles.trendLabel, { color: palette.primaryText }]}>{r.label}</Text>
                    <Text style={[styles.trendSub, { color: palette.secondaryText }]}>
                      +{formatCompactCurrency(r.incomeMinor, settings.currencyCode, true)} / −{formatCompactCurrency(r.expenseMinor, settings.currencyCode, true)}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.trendNet,
                      { color: r.netSavingsMinor >= 0 ? palette.income : palette.expense },
                    ]}
                  >
                    {r.netSavingsMinor >= 0 ? '+' : ''}
                    {formatCurrency(r.netSavingsMinor, settings.currencyCode, settings.locale, { showDecimals: false })}
                  </Text>
                </View>
              ))}
            </View>

            {/* Category Breakdown */}
            {report.categoryBreakdown.length > 0 && (
              <View style={[styles.sectionCard, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
                <Text style={[styles.sectionTitle, { color: palette.primaryText }]}>
                  Category Breakdown
                </Text>
                {report.categoryBreakdown.map((cat) => (
                  <View key={cat.categoryId} style={styles.catRow}>
                    <View style={[styles.catIcon, { backgroundColor: `${cat.color}24` }]}>
                      <AppIcon name={cat.icon} size={15} color={cat.color} />
                    </View>
                    <View style={styles.catMid}>
                      <View style={styles.catTop}>
                        <Text style={[styles.catName, { color: palette.primaryText }]}>{cat.name}</Text>
                        <Text style={[styles.catAmt, { color: palette.primaryText }]}>
                          {formatCurrency(cat.totalMinor, settings.currencyCode, settings.locale, { showDecimals: false })} ({cat.percentage.toFixed(0)}%)
                        </Text>
                      </View>
                      <View style={[styles.catTrack, { backgroundColor: palette.elevatedSurface }]}>
                        <View
                          style={[
                            styles.catFill,
                            { width: `${Math.min(100, cat.percentage)}%`, backgroundColor: cat.color },
                          ]}
                        />
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </>
        )}

        {/* Export Actions */}
        <View style={styles.exportRow}>
          <Pressable
            onPress={handleExportCsv}
            disabled={exporting}
            style={[styles.exportBtn, { backgroundColor: palette.primaryYellow, opacity: exporting ? 0.6 : 1 }]}
          >
            <AppIcon name="file-spreadsheet" size={17} color={palette.onYellow} />
            <Text style={[styles.exportText, { color: palette.onYellow }]}>Export CSV</Text>
          </Pressable>
          <Pressable
            onPress={handleExportJson}
            disabled={exporting}
            style={[styles.exportBtn, { backgroundColor: palette.elevatedSurface, opacity: exporting ? 0.6 : 1 }]}
          >
            <AppIcon name="download" size={17} color={palette.primaryText} />
            <Text style={[styles.exportText, { color: palette.primaryText }]}>JSON Backup</Text>
          </Pressable>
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
  headerTitle: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.xl },
  scroll: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.md,
  },
  pillsRow: { gap: 8 },
  pill: { paddingHorizontal: 15, paddingVertical: 9, borderRadius: RADIUS.pill },
  pillText: { fontFamily: FONT_FAMILY.semiBold, fontSize: FONT_SIZE.sm },
  customDates: { flexDirection: 'row', gap: SPACING.sm },
  dateCol: { flex: 1 },
  summaryCard: {
    borderRadius: RADIUS.xxl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  rangeCaption: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.xs },
  kpiRow: { flexDirection: 'row', gap: SPACING.md },
  kpi: { flex: 1, gap: 3 },
  kpiLabel: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.xs },
  kpiVal: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.xl, fontVariant: ['tabular-nums'] },
  savingsBox: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 4,
  },
  savingsRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  savingsVal: { fontFamily: FONT_FAMILY.extraBold, fontSize: 22, fontVariant: ['tabular-nums'] },
  rateBadge: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.xs },
  sectionCard: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  sectionTitle: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.base, marginBottom: 4 },
  legendRow: { flexDirection: 'row', justifyContent: 'center', gap: SPACING.lg, marginTop: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.xs },
  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  trendLeft: { gap: 2 },
  trendLabel: { fontFamily: FONT_FAMILY.semiBold, fontSize: FONT_SIZE.sm },
  trendSub: { fontFamily: FONT_FAMILY.regular, fontSize: FONT_SIZE.xs },
  trendNet: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.md, fontVariant: ['tabular-nums'] },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginVertical: 3 },
  catIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  catMid: { flex: 1, gap: 5 },
  catTop: { flexDirection: 'row', justifyContent: 'space-between' },
  catName: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.sm },
  catAmt: { fontFamily: FONT_FAMILY.semiBold, fontSize: FONT_SIZE.xs, fontVariant: ['tabular-nums'] },
  catTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  catFill: { height: '100%', borderRadius: 3 },
  exportRow: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.xs },
  exportBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: RADIUS.pill,
  },
  exportText: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.md },
});
