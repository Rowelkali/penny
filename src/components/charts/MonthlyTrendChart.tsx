import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CartesianChart, Line, useChartPressState } from 'victory-native';
import { Circle as SkiaCircle, Line as SkiaLine, vec } from '@shopify/react-native-skia';
import {
  runOnJS,
  useAnimatedReaction,
  useDerivedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { TrendBucket } from '@/types/models';
import { formatCompactCurrency, formatCurrency } from '@/utils/currency';

function ActiveCrosshair({
  xPos,
  top,
  bottom,
  color,
}: {
  xPos: SharedValue<number>;
  top: number;
  bottom: number;
  color: string;
}) {
  const p1 = useDerivedValue(() => vec(xPos.value, top), [xPos, top]);
  const p2 = useDerivedValue(() => vec(xPos.value, bottom), [xPos, bottom]);
  return (
    <SkiaLine
      p1={p1}
      p2={p2}
      color={color}
      strokeWidth={1.2}
    />
  );
}

interface MonthlyTrendChartProps {
  buckets: TrendBucket[];
  currencyCode: string;
  locale: string;
  hasAnyData: boolean;
}

const CHART_HEIGHT = 210;

export function MonthlyTrendChart({
  buckets,
  currencyCode,
  locale,
  hasAnyData,
}: MonthlyTrendChartProps) {
  const palette = useThemePalette();
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const { state: pressState, isActive: isPressing } = useChartPressState({
    x: 0,
    y: { income: 0, expense: 0 },
  });

  const bucketsSignature = buckets.map((b) => b.key).join('|');
  useEffect(() => {
    setSelectedIdx(null);
  }, [bucketsSignature]);

  useAnimatedReaction(
    () => pressState.matchedIndex.value,
    (next, prev) => {
      if (next >= 0 && next !== prev) {
        runOnJS(setSelectedIdx)(next);
      }
    },
    [setSelectedIdx]
  );

  // Always guarantee at least 2 finite numeric points for Victory Native CartesianChart
  const chartData = useMemo(() => {
    const safeBuckets =
      buckets.length >= 2
        ? buckets
        : [
            buckets[0] ?? {
              index: 0,
              key: 'a',
              label: '',
              fullLabel: '',
              startDate: '',
              endDate: '',
              incomeMinor: 0,
              expenseMinor: 0,
              netMinor: 0,
            },
            {
              index: 1,
              key: 'b',
              label: '',
              fullLabel: '',
              startDate: '',
              endDate: '',
              incomeMinor: 0,
              expenseMinor: 0,
              netMinor: 0,
            },
          ];

    return safeBuckets.map((b, i) => ({
      x: i,
      income: b.incomeMinor / 100,
      expense: b.expenseMinor / 100,
    }));
  }, [buckets]);

  const maxY = useMemo(() => {
    const maxVal = chartData.reduce(
      (max, d) => Math.max(max, d.income, d.expense),
      0
    );
    if (maxVal <= 0) return 1000;
    return Math.ceil(maxVal * 1.18);
  }, [chartData]);

  const yTicks = useMemo(() => {
    const steps = 4;
    const list: number[] = [];
    for (let i = steps; i >= 0; i--) {
      list.push(Math.round((maxY * 100 * i) / steps));
    }
    return list;
  }, [maxY]);

  const activeIndex = useMemo(() => {
    if (selectedIdx !== null && selectedIdx >= 0 && selectedIdx < buckets.length) {
      return selectedIdx;
    }
    // Default to the latest bucket with activity, or the last bucket
    for (let i = buckets.length - 1; i >= 0; i--) {
      const b = buckets[i]!;
      if (b.incomeMinor > 0 || b.expenseMinor > 0) return i;
    }
    return null;
  }, [selectedIdx, buckets]);

  const inspectedBucket = activeIndex !== null ? buckets[activeIndex] ?? null : null;

  // Compact X-axis label sampling for 1Y (12 months) so labels never collide
  const labelStride = buckets.length > 8 ? 2 : 1;

  return (
    <View style={styles.container}>
      {/* Floating Tooltip matching Screen 3 */}
      {hasAnyData && inspectedBucket ? (
        <View style={[styles.tooltipCard, SHADOW.card, { backgroundColor: palette.chartTooltipBg }]}>
          <Text style={[styles.tooltipPeriod, { color: palette.mutedText }]}>
            {inspectedBucket.fullLabel}
          </Text>
          <View style={styles.tooltipRow}>
            <View style={[styles.dot, { backgroundColor: palette.chartBlue }]} />
            <Text style={[styles.tooltipText, { color: palette.chartTooltipText }]}>
              Income: {formatCurrency(inspectedBucket.incomeMinor, currencyCode, locale, { showDecimals: false })}
            </Text>
          </View>
          <View style={styles.tooltipRow}>
            <View style={[styles.dot, { backgroundColor: palette.expense }]} />
            <Text style={[styles.tooltipText, { color: palette.chartTooltipText }]}>
              Expenses: {formatCurrency(inspectedBucket.expenseMinor, currencyCode, locale, { showDecimals: false })}
            </Text>
          </View>
        </View>
      ) : null}

      <View style={styles.chartRow}>
        {/* Crisp RN Y-Axis Labels */}
        <View style={[styles.yAxis, { height: CHART_HEIGHT }]}>
          {yTicks.map((tickMinor, idx) => (
            <Text
              key={idx}
              style={[styles.axisLabel, { color: palette.mutedText }]}
              numberOfLines={1}
            >
              {formatCompactCurrency(tickMinor, currencyCode, false)}
            </Text>
          ))}
        </View>

        {/* Victory Native Skia Line Chart */}
        <View style={[styles.canvasWrap, { height: CHART_HEIGHT }]}>
          {/* Subtle horizontal gridlines */}
          <View pointerEvents="none" style={styles.gridOverlay}>
            {yTicks.map((_, idx) => (
              <View
                key={idx}
                style={[styles.gridLine, { borderTopColor: palette.chartGridLine }]}
              />
            ))}
          </View>

          <CartesianChart
            data={chartData}
            xKey="x"
            yKeys={['income', 'expense']}
            domain={{ y: [0, maxY] }}
            domainPadding={{ left: 10, right: 10, top: 8, bottom: 2 }}
            chartPressState={pressState}
          >
            {({ points, chartBounds }) => (
              <>
                <Line
                  points={points.income}
                  color={palette.chartBlue}
                  strokeWidth={2.5}
                  curveType="linear"
                  animate={{ type: 'timing', duration: 380 }}
                />
                <Line
                  points={points.expense}
                  color={palette.expense}
                  strokeWidth={2.5}
                  curveType="linear"
                  animate={{ type: 'timing', duration: 380 }}
                />

                {/* Active touch scrub crosshair & glowing points */}
                {isPressing ? (
                  <>
                    <ActiveCrosshair
                      xPos={pressState.x.position}
                      top={chartBounds.top}
                      bottom={chartBounds.bottom}
                      color={palette.chartCrosshair}
                    />
                    <SkiaCircle
                      cx={pressState.x.position}
                      cy={pressState.y.income.position}
                      r={5.5}
                      color={palette.chartBlue}
                    />
                    <SkiaCircle
                      cx={pressState.x.position}
                      cy={pressState.y.expense.position}
                      r={5.5}
                      color={palette.expense}
                    />
                  </>
                ) : null}
              </>
            )}
          </CartesianChart>

          {!hasAnyData ? (
            <View pointerEvents="none" style={styles.emptyOverlay}>
              <Text style={[styles.emptyText, { color: palette.secondaryText }]}>
                No transactions recorded for this period yet
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Interactive X-Axis Labels — tap any label to inspect exact values */}
      <View style={styles.xAxisRow}>
        {buckets.map((b, idx) => {
          const isSelected = activeIndex === idx;
          const showLabel = idx % labelStride === 0 || idx === buckets.length - 1 || isSelected;
          return (
            <Pressable
              key={b.key}
              onPress={() => setSelectedIdx(idx)}
              style={[
                styles.xLabelBtn,
                isSelected && hasAnyData && { backgroundColor: palette.elevatedSurface },
              ]}
              hitSlop={4}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.xLabelText,
                  {
                    color: isSelected && hasAnyData ? palette.primaryText : palette.mutedText,
                    fontFamily: isSelected && hasAnyData ? FONT_FAMILY.bold : FONT_FAMILY.medium,
                  },
                ]}
              >
                {showLabel ? b.label : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  tooltipCard: {
    alignSelf: 'center',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 14,
    paddingVertical: 9,
    marginBottom: SPACING.sm,
    gap: 2,
  },
  tooltipPeriod: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: 10,
    marginBottom: 2,
  },
  tooltipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  tooltipText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
    fontVariant: ['tabular-nums'],
  },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 6,
  },
  yAxis: {
    width: 38,
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingVertical: 2,
  },
  axisLabel: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: 10.5,
    fontVariant: ['tabular-nums'],
  },
  canvasWrap: {
    flex: 1,
    position: 'relative',
  },
  gridOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  gridLine: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
  },
  emptyOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.sm,
    textAlign: 'center',
    paddingHorizontal: SPACING.lg,
  },
  xAxisRow: {
    flexDirection: 'row',
    marginLeft: 44,
    marginTop: 8,
    justifyContent: 'space-between',
  },
  xLabelBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
  },
  xLabelText: {
    fontSize: 11,
  },
});
