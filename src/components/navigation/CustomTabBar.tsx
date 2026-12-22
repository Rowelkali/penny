import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { RADIUS, SHADOW, SPACING } from '@/theme';
import { AppIcon } from '@/components/common/AppIcon';
import { MOTION_SPRING, SNAPPY_SPRING } from '@/components/common/Motion';
import { QuickAddSheet } from '@/components/ai/QuickAddSheet';
import { registerTourTarget, unregisterTourTarget } from '@/components/guide/tourTargets';

export interface CustomTabBarProps {
  state: {
    index: number;
    routes: { key: string; name: string }[];
  };
  emitter: {
    emit: (options: {
      type: 'tabPress';
      target: string;
      canPreventDefault: true;
    }) => { defaultPrevented: boolean };
  };
  navigateToTab: (routeKey: string) => void;
}

const TAB_ICONS: Record<string, string> = {
  index: 'home',
  statistics: 'bar-chart-3',
  settings: 'settings',
};

const TAB_LABELS: Record<string, string> = {
  index: 'Home',
  statistics: 'Statistics',
  settings: 'Settings',
};

function TabIconButton({
  icon,
  label,
  isFocused,
  activeColor,
  inactiveColor,
  onPress,
  onLayoutX,
}: {
  icon: string;
  label: string;
  isFocused: boolean;
  activeColor: string;
  inactiveColor: string;
  onPress: () => void;
  onLayoutX: (x: number) => void;
}) {
  const pressScale = useSharedValue(1);
  const focusScale = useSharedValue(isFocused ? 1.08 : 1);

  useEffect(() => {
    focusScale.value = withSpring(isFocused ? 1.08 : 1, MOTION_SPRING);
  }, [focusScale, isFocused]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value * focusScale.value }],
  }));

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => {
        pressScale.value = withSpring(0.86, SNAPPY_SPRING);
      }}
      onPressOut={() => {
        pressScale.value = withSpring(1, SNAPPY_SPRING);
      }}
      onLayout={(e) => onLayoutX(e.nativeEvent.layout.x)}
      accessibilityRole="button"
      accessibilityState={{ selected: isFocused }}
      accessibilityLabel={label}
      style={styles.tabButton}
    >
      <Animated.View style={animatedStyle}>
        <AppIcon
          name={icon}
          size={21}
          color={isFocused ? activeColor : inactiveColor}
          strokeWidth={isFocused ? 2.2 : 1.9}
        />
      </Animated.View>
    </Pressable>
  );
}

export function CustomTabBar({ state, emitter, navigateToTab }: CustomTabBarProps) {
  const palette = useThemePalette();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const aiEnabled = usePennyStore((s) => s.settings.aiEnabled);
  const receiptScannerEnabled = usePennyStore((s) => s.settings.receiptScannerEnabled);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [tabPositions, setTabPositions] = useState<number[]>([]);
  const barRef = useRef<React.ComponentRef<typeof View>>(null);
  const plusRef = useRef<React.ComponentRef<typeof View>>(null);

  useEffect(() => {
    registerTourTarget('tabBarNav', (cb) => {
      barRef.current?.measureInWindow(cb);
    });
    registerTourTarget('tabBarPlus', (cb) => {
      plusRef.current?.measureInWindow(cb);
    });
    return () => {
      unregisterTourTarget('tabBarNav');
      unregisterTourTarget('tabBarPlus');
    };
  }, []);

  const indicatorX = useSharedValue(10);
  const indicatorOpacity = useSharedValue(0);
  const plusScale = useSharedValue(1);
  const plusRotate = useSharedValue(0);

  const activeX = tabPositions[state.index];
  useEffect(() => {
    if (typeof activeX !== 'number') return;
    if (indicatorOpacity.value === 0) {
      indicatorX.value = activeX;
      indicatorOpacity.value = 1;
    } else {
      indicatorX.value = withSpring(activeX, MOTION_SPRING);
    }
  }, [activeX, indicatorOpacity, indicatorX]);

  useEffect(() => {
    plusRotate.value = withSpring(quickAddOpen ? 45 : 0, SNAPPY_SPRING);
  }, [plusRotate, quickAddOpen]);

  const indicatorStyle = useAnimatedStyle(() => ({
    opacity: indicatorOpacity.value,
    transform: [{ translateX: indicatorX.value }],
  }));

  const plusStyle = useAnimatedStyle(() => ({
    transform: [{ scale: plusScale.value }, { rotate: `${plusRotate.value}deg` }],
  }));

  const bottomOffset = Math.max(insets.bottom, 12);

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: bottomOffset }]}
    >
      <View
        ref={barRef}
        collapsable={false}
        style={[
          styles.bar,
          SHADOW.tabBar,
          {
            backgroundColor: palette.tabBarBg,
            borderColor: palette.cardBorder,
          },
        ]}
      >
        {/* Gliding active tab circle pill */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.activeIndicator,
            { backgroundColor: palette.tabBarActiveBg },
            indicatorStyle,
          ]}
        />

        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const icon = TAB_ICONS[route.name] ?? 'home';
          const label = TAB_LABELS[route.name] ?? route.name;

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              Haptics.selectionAsync().catch(() => {});
              navigateToTab(route.key);
            }
          };

          return (
            <TabIconButton
              key={route.key}
              icon={icon}
              label={label}
              isFocused={isFocused}
              activeColor={palette.tabBarActiveIcon}
              inactiveColor={palette.tabBarInactiveIcon}
              onPress={onPress}
              onLayoutX={(x) => {
                setTabPositions((prev) => {
                  if (prev[index] === x) return prev;
                  const next = [...prev];
                  next[index] = x;
                  return next;
                });
              }}
            />
          );
        })}

        {/* Floating Yellow Add Transaction / Scan Receipt Action matching reference */}
        <View ref={plusRef} collapsable={false}>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              if (receiptScannerEnabled || aiEnabled) {
                setQuickAddOpen((v) => !v);
              } else {
                router.push('/transaction/new');
              }
            }}
            onPressIn={() => {
              plusScale.value = withSpring(0.88, SNAPPY_SPRING);
            }}
            onPressOut={() => {
              plusScale.value = withSpring(1, SNAPPY_SPRING);
            }}
            accessibilityRole="button"
            accessibilityLabel="Add Transaction or Scan Receipt"
          >
            <Animated.View
              style={[
                styles.addButton,
                SHADOW.yellowGlow,
                { backgroundColor: palette.primaryYellow },
                plusStyle,
              ]}
            >
              <AppIcon name="plus" size={24} color={palette.onYellow} strokeWidth={2.5} />
            </Animated.View>
          </Pressable>
        </View>
      </View>

      <QuickAddSheet
        visible={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        aiEnabled={aiEnabled}
        scannerEnabled={receiptScannerEnabled}
        onScanReceipt={() => router.push('/scan-receipt')}
        onAddExpense={() => router.push({ pathname: '/transaction/new', params: { type: 'expense' } })}
        onAddIncome={() => router.push({ pathname: '/transaction/new', params: { type: 'income' } })}
        onTransfer={() => router.push('/transfers')}
        onAskAi={() => router.push('/ask-ai')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: SPACING.xl,
    right: SPACING.xl,
    alignItems: 'center',
  },
  bar: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 320,
    height: 66,
    paddingHorizontal: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  activeIndicator: {
    position: 'absolute',
    left: 0,
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  tabButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  addButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
