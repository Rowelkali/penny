import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import { AppIcon } from './AppIcon';

export function ToastHost() {
  const toasts = usePennyStore((s) => s.toasts);
  const dismissToast = usePennyStore((s) => s.dismissToast);
  const palette = useThemePalette();
  const insets = useSafeAreaInsets();

  if (toasts.length === 0) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.container, { top: insets.top + 12 }]}
    >
      {toasts.map((toast) => {
        const iconName =
          toast.type === 'success'
            ? 'check-circle-2'
            : toast.type === 'error'
              ? 'alert-circle'
              : toast.type === 'warning'
                ? 'alert-triangle'
                : 'info';
        const accent =
          toast.type === 'success'
            ? palette.income
            : toast.type === 'error'
              ? palette.expense
              : toast.type === 'warning'
                ? palette.warning
                : palette.chartBlue;

        return (
          <Pressable
            key={toast.id}
            onPress={() => dismissToast(toast.id)}
            style={[
              styles.toast,
              SHADOW.card,
              {
                backgroundColor: palette.elevatedSurface,
                borderColor: accent,
              },
            ]}
          >
            <AppIcon name={iconName} size={18} color={accent} />
            <Text style={[styles.text, { color: palette.primaryText }]} numberOfLines={2}>
              {toast.message}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: SPACING.md,
    right: SPACING.md,
    zIndex: 999,
    gap: SPACING.xs,
    alignItems: 'center',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    maxWidth: '100%',
  },
  text: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.md,
    flexShrink: 1,
  },
});
