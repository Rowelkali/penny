import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import { AppIcon } from '@/components/common/AppIcon';
import { AnimatedPressable, SHEET_SPRING } from '@/components/common/Motion';

interface GuideItem {
  key: string;
  icon: string;
  darkColor: string;
  lightColor: string;
  title: string;
  hint: string;
  route: '/transaction/new' | '/scan-receipt' | '/wallets' | '/budgets' | '/(tabs)/statistics' | '/ask-ai';
}

const GUIDE_ITEMS: readonly GuideItem[] = [
  {
    key: 'scan',
    icon: 'scan-line',
    darkColor: '#FFF65C',
    lightColor: '#B45309',
    title: 'Scan Receipt',
    hint: 'Tap + → Scan',
    route: '/scan-receipt',
  },
  {
    key: 'log',
    icon: 'plus-circle',
    darkColor: '#64D891',
    lightColor: '#16A34A',
    title: 'Add Entry',
    hint: 'Tap + → Expense',
    route: '/transaction/new',
  },
  {
    key: 'wallets',
    icon: 'wallet',
    darkColor: '#28A7E0',
    lightColor: '#0284C7',
    title: 'My Wallets',
    hint: 'Swipe or See All',
    route: '/wallets',
  },
  {
    key: 'budgets',
    icon: 'target',
    darkColor: '#FF984B',
    lightColor: '#EA580C',
    title: 'Budgets',
    hint: 'Monthly limits',
    route: '/budgets',
  },
  {
    key: 'stats',
    icon: 'bar-chart-3',
    darkColor: '#CE82CD',
    lightColor: '#9333EA',
    title: 'Statistics',
    hint: 'Charts & trends',
    route: '/(tabs)/statistics',
  },
  {
    key: 'ai',
    icon: 'sparkles',
    darkColor: '#64D891',
    lightColor: '#16A34A',
    title: 'Ask Penny AI',
    hint: 'Local Q&A',
    route: '/ask-ai',
  },
];

interface QuickGuideSheetProps {
  visible: boolean;
  onClose: () => void;
  onStartTour: () => void;
  onNavigate: (route: GuideItem['route']) => void;
}

export function QuickGuideSheet({
  visible,
  onClose,
  onStartTour,
  onNavigate,
}: QuickGuideSheetProps) {
  const palette = useThemePalette();
  const insets = useSafeAreaInsets();
  const [rendered, setRendered] = useState(visible);

  const backdropOpacity = useSharedValue(0);
  const sheetY = useSharedValue(320);

  useEffect(() => {
    if (visible) {
      setRendered(true);
      backdropOpacity.value = withTiming(1, { duration: 180, easing: Easing.out(Easing.quad) });
      sheetY.value = withSpring(0, SHEET_SPRING);
    } else if (rendered) {
      backdropOpacity.value = withTiming(0, { duration: 160, easing: Easing.in(Easing.quad) });
      sheetY.value = withTiming(320, { duration: 180, easing: Easing.in(Easing.cubic) });
      const timer = setTimeout(() => setRendered(false), 190);
      return () => clearTimeout(timer);
    }
  }, [backdropOpacity, rendered, sheetY, visible]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: sheetY.value }],
  }));

  const triggerAfterClose = (fn: () => void) => {
    onClose();
    setTimeout(fn, 200);
  };

  if (!rendered) return null;

  return (
    <Modal visible={rendered} transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.root}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { backgroundColor: palette.overlay }, backdropStyle]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>

        <Animated.View
          style={[
            styles.card,
            SHADOW.tabBar,
            {
              backgroundColor: palette.secondaryBg,
              borderColor: palette.cardBorder,
              marginBottom: Math.max(insets.bottom, 12),
            },
            sheetStyle,
          ]}
        >
          <View style={styles.headerRow}>
            <View style={styles.headerCopy}>
              <Text style={[styles.title, { color: palette.primaryText }]}>Quick Guide</Text>
              <Text style={[styles.subtitle, { color: palette.secondaryText }]}>
                Tap any shortcut to jump right in
              </Text>
            </View>
            <AnimatedPressable
              scaleDown={0.88}
              onPress={onClose}
              hitSlop={8}
              contentStyle={[styles.closeCircle, { backgroundColor: palette.elevatedSurface }]}
            >
              <AppIcon name="x" size={16} color={palette.primaryText} />
            </AnimatedPressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
          >
            {/* Slim Spotlight Tour Launcher */}
            <AnimatedPressable
              scaleDown={0.97}
              haptic="light"
              onPress={() => triggerAfterClose(onStartTour)}
              contentStyle={[styles.tourPill, { backgroundColor: palette.primaryYellow }]}
            >
              <AppIcon name="sparkles" size={16} color={palette.onYellow} strokeWidth={2.4} />
              <Text style={[styles.tourText, { color: palette.onYellow }]}>
                Start 6-Step Spotlight Tour
              </Text>
              <AppIcon name="arrow-right" size={16} color={palette.onYellow} strokeWidth={2.4} />
            </AnimatedPressable>

            {/* Compact 2-Column × 3-Row Shortcut Grid */}
            <View style={styles.grid}>
              {GUIDE_ITEMS.map((item) => {
                const tint = palette.isDark ? item.darkColor : item.lightColor;
                return (
                  <AnimatedPressable
                    key={item.key}
                    scaleDown={0.96}
                    haptic="selection"
                    onPress={() => triggerAfterClose(() => onNavigate(item.route))}
                    style={styles.gridTileWrap}
                    contentStyle={[
                      styles.gridTile,
                      {
                        backgroundColor: palette.cardBg,
                        borderColor: palette.cardBorder,
                      },
                    ]}
                  >
                    <View style={[styles.tileIcon, { backgroundColor: `${tint}1A` }]}>
                      <AppIcon name={item.icon} size={16} color={tint} />
                    </View>
                    <View style={styles.tileCopy}>
                      <Text
                        style={[styles.tileTitle, { color: palette.primaryText }]}
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>
                      <Text
                        style={[styles.tileHint, { color: palette.secondaryText }]}
                        numberOfLines={1}
                      >
                        {item.hint}
                      </Text>
                    </View>
                  </AnimatedPressable>
                );
              })}
            </View>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  card: {
    maxHeight: '54%',
    marginHorizontal: SPACING.md,
    borderRadius: RADIUS.xxl,
    borderWidth: 1,
    padding: SPACING.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  headerCopy: {
    flex: 1,
    paddingRight: SPACING.sm,
  },
  title: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.lg,
  },
  subtitle: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
    marginTop: 1,
  },
  closeCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    gap: SPACING.sm,
  },
  tourPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: RADIUS.lg,
  },
  tourText: {
    flex: 1,
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 8,
  },
  gridTileWrap: {
    width: '48.5%',
  },
  gridTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  tileIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileCopy: {
    flex: 1,
    gap: 1,
  },
  tileTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xs,
  },
  tileHint: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 10,
  },
});
