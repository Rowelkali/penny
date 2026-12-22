import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { ToastMessage } from '@/types/models';
import { AppIcon } from './AppIcon';
import { AnimatedPressable, MOTION_SPRING } from './Motion';

function ToastItem({
  toast,
  onDismiss,
}: {
  toast: ToastMessage;
  onDismiss: () => void;
}) {
  const palette = useThemePalette();
  const translateY = useSharedValue(-28);
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.95);

  useEffect(() => {
    opacity.value = withTiming(1, { duration: 180, easing: Easing.out(Easing.quad) });
    translateY.value = withSpring(0, MOTION_SPRING);
    scale.value = withSpring(1, MOTION_SPRING);
  }, [opacity, scale, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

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
    <Animated.View style={animStyle}>
      <AnimatedPressable
        scaleDown={0.96}
        haptic="none"
        onPress={onDismiss}
        contentStyle={[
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
      </AnimatedPressable>
    </Animated.View>
  );
}

export function ToastHost() {
  const toasts = usePennyStore((s) => s.toasts);
  const dismissToast = usePennyStore((s) => s.dismissToast);
  const insets = useSafeAreaInsets();

  if (toasts.length === 0) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.container, { top: insets.top + 12 }]}
    >
      {toasts.map((toast) => (
        <ToastItem
          key={toast.id}
          toast={toast}
          onDismiss={() => dismissToast(toast.id)}
        />
      ))}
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
