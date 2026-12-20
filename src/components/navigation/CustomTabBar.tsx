import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { RADIUS, SHADOW, SPACING } from '@/theme';
import { AppIcon } from '@/components/common/AppIcon';
import { QuickAddSheet } from '@/components/ai/QuickAddSheet';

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

export function CustomTabBar({ state, emitter, navigateToTab }: CustomTabBarProps) {
  const palette = useThemePalette();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const aiEnabled = usePennyStore((s) => s.settings.aiEnabled);
  const receiptScannerEnabled = usePennyStore((s) => s.settings.receiptScannerEnabled);
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  const bottomOffset = Math.max(insets.bottom, 12);

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: bottomOffset }]}
    >
      <View
        style={[
          styles.bar,
          SHADOW.tabBar,
          {
            backgroundColor: palette.tabBarBg,
            borderColor: palette.cardBorder,
          },
        ]}
      >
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
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="button"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={label}
              style={({ pressed }) => [
                styles.tabButton,
                isFocused && { backgroundColor: palette.tabBarActiveBg },
                pressed && { opacity: 0.85, transform: [{ scale: 0.94 }] },
              ]}
            >
              <AppIcon
                name={icon}
                size={21}
                color={isFocused ? palette.tabBarActiveIcon : palette.tabBarInactiveIcon}
                strokeWidth={isFocused ? 2.2 : 1.9}
              />
            </Pressable>
          );
        })}

        {/* Floating Yellow Add Transaction / Scan Receipt Action matching reference */}
        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            if (receiptScannerEnabled || aiEnabled) {
              setQuickAddOpen(true);
            } else {
              router.push('/transaction/new');
            }
          }}
          accessibilityRole="button"
          accessibilityLabel="Add Transaction or Scan Receipt"
          style={({ pressed }) => [
            styles.addButton,
            SHADOW.yellowGlow,
            {
              backgroundColor: palette.primaryYellow,
              transform: [{ scale: pressed ? 0.92 : 1 }],
            },
          ]}
        >
          <AppIcon name="plus" size={24} color={palette.onYellow} strokeWidth={2.5} />
        </Pressable>
      </View>

      <QuickAddSheet
        visible={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        aiEnabled={aiEnabled}
        scannerEnabled={receiptScannerEnabled}
        onScanReceipt={() => router.push('/scan-receipt')}
        onAddExpense={() => router.push({ pathname: '/transaction/new', params: { type: 'expense' } })}
        onAddIncome={() => router.push({ pathname: '/transaction/new', params: { type: 'income' } })}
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
  tabButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
