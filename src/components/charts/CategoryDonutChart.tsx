import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Line as SvgLine } from 'react-native-svg';
import { Pie, PolarChart } from 'victory-native';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, SPACING } from '@/theme';
import type { CategoryBreakdownItem } from '@/types/models';
import { formatCurrency } from '@/utils/currency';
import { formatMonthYear } from '@/utils/dates';
import { AppIcon } from '@/components/common/AppIcon';

interface CategoryDonutChartProps {
  items: CategoryBreakdownItem[];
  totalMinor: number;
  year: number;
  month: number;
  currencyCode: string;
  locale: string;
  onPressMonth: () => void;
}

const CHART_SIZE = 248;
const OUTER_RING_SIZE = 264;
const TICK_COUNT = 72;

export function CategoryDonutChart({
  items,
  totalMinor,
  year,
  month,
  currencyCode,
  locale,
  onPressMonth,
}: CategoryDonutChartProps) {
  const palette = useThemePalette();

  const chartData = useMemo(() => {
    const positive = items.filter((i) => i.totalMinor > 0);
    if (positive.length === 0) return [];
    return positive.map((item) => ({
      label: item.name,
      value: item.totalMinor / 100,
      color: item.color,
    }));
  }, [items]);

  const ticks = useMemo(() => {
    const cx = OUTER_RING_SIZE / 2;
    const cy = OUTER_RING_SIZE / 2;
    const rInner = OUTER_RING_SIZE / 2 - 14;
    const rOuter = OUTER_RING_SIZE / 2 - 2;
    const list: { x1: number; y1: number; x2: number; y2: number; color: string }[] = [];

    for (let i = 0; i < TICK_COUNT; i++) {
      const angle = ((i / TICK_COUNT) * 360 - 90) * (Math.PI / 180);
      const frac = i / TICK_COUNT;

      // Map tick color softly to matching category segment when populated
      let color = 'rgba(165, 176, 200, 0.22)';
      if (totalMinor > 0 && items.length > 0) {
        let acc = 0;
        for (const item of items) {
          acc += item.totalMinor / totalMinor;
          if (frac <= acc) {
            color = `${item.color}66`;
            break;
          }
        }
      }

      list.push({
        x1: cx + Math.cos(angle) * rInner,
        y1: cy + Math.sin(angle) * rInner,
        x2: cx + Math.cos(angle) * rOuter,
        y2: cy + Math.sin(angle) * rOuter,
        color,
      });
    }
    return list;
  }, [items, totalMinor]);

  const topCategory = items[0];

  return (
    <View style={styles.container}>
      <View style={[styles.ringFrame, { width: OUTER_RING_SIZE, height: OUTER_RING_SIZE }]}>
        {/* Decorative radial tick marks matching reference Screen 2 */}
        <Svg
          width={OUTER_RING_SIZE}
          height={OUTER_RING_SIZE}
          style={StyleSheet.absoluteFill}
        >
          {ticks.map((t, idx) => (
            <SvgLine
              key={idx}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={t.color}
              strokeWidth={1.6}
              strokeLinecap="round"
            />
          ))}
        </Svg>

        {/* Victory Native Skia Donut Chart (guarded for zero-data) */}
        <View style={{ width: CHART_SIZE, height: CHART_SIZE }}>
          {chartData.length > 0 ? (
            <PolarChart
              data={chartData}
              labelKey="label"
              valueKey="value"
              colorKey="color"
            >
              <Pie.Chart innerRadius="79%" startAngle={-90} circleSweepDegrees={360}>
                {() => (
                  <>
                    <Pie.Slice animate={{ type: 'timing', duration: 420 }} />
                    <Pie.SliceAngularInset
                      angularInset={{
                        angularStrokeWidth: chartData.length > 1 ? 3 : 0,
                        angularStrokeColor: palette.primaryBg,
                      }}
                    />
                  </>
                )}
              </Pie.Chart>
            </PolarChart>
          ) : (
            <View
              style={[
                styles.emptyRing,
                { borderColor: palette.elevatedSurface },
              ]}
            />
          )}
        </View>

        {/* Centered Total Spending & Month Selector */}
        <View pointerEvents="box-none" style={styles.centerOverlay}>
          <View
            style={[
              styles.centerIconWrap,
              {
                backgroundColor: topCategory ? `${topCategory.color}26` : palette.elevatedSurface,
              },
            ]}
          >
            <AppIcon
              name={topCategory?.icon ?? 'wallet'}
              size={18}
              color={topCategory?.color ?? palette.primaryYellow}
            />
          </View>

          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            minimumFontScale={0.6}
            style={[styles.totalText, { color: palette.primaryText }]}
          >
            {formatCurrency(totalMinor, currencyCode, locale)}
          </Text>

          <Pressable
            onPress={onPressMonth}
            hitSlop={10}
            style={styles.monthBtn}
          >
            <Text style={[styles.monthText, { color: palette.secondaryText }]}>
              {formatMonthYear(year, month)}
            </Text>
            <AppIcon name="chevron-down" size={14} color={palette.secondaryText} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.xs,
  },
  ringFrame: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyRing: {
    flex: 1,
    margin: 18,
    borderRadius: 999,
    borderWidth: 16,
  },
  centerOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    width: 158,
    gap: 5,
  },
  centerIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  totalText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 25,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
    width: '100%',
  },
  monthBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  monthText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.sm,
  },
});
