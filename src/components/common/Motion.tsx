import React, { useEffect } from 'react';
import {
  Pressable,
  type AccessibilityRole,
  type AccessibilityState,
  type Insets,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

/**
 * Shared spring presets tuned for crisp, responsive 60fps mobile interactions.
 */
export const MOTION_SPRING = {
  damping: 18,
  stiffness: 280,
  mass: 0.7,
} as const;

export const SNAPPY_SPRING = {
  damping: 16,
  stiffness: 360,
  mass: 0.65,
} as const;

export const SHEET_SPRING = {
  damping: 22,
  stiffness: 260,
  mass: 0.85,
} as const;

export interface AnimatedPressableProps {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  scaleDown?: number;
  pressedOpacity?: number;
  haptic?: 'selection' | 'light' | 'medium' | 'none';
  hitSlop?: number | Insets;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityState?: AccessibilityState;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}

/**
 * Drop-in Pressable with spring scale squish + subtle opacity dip + optional haptics.
 * Runs entirely on the UI thread via React Native Reanimated.
 */
export function AnimatedPressable({
  children,
  onPress,
  disabled = false,
  scaleDown = 0.96,
  pressedOpacity = 0.92,
  haptic = 'selection',
  hitSlop,
  accessibilityRole = 'button',
  accessibilityLabel,
  accessibilityState,
  style,
  contentStyle,
}: AnimatedPressableProps) {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  const handlePressIn = () => {
    if (disabled) return;
    scale.value = withSpring(scaleDown, SNAPPY_SPRING);
    opacity.value = withTiming(pressedOpacity, { duration: 90, easing: Easing.out(Easing.quad) });
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, SNAPPY_SPRING);
    opacity.value = withTiming(1, { duration: 150, easing: Easing.out(Easing.quad) });
  };

  const handlePress = () => {
    if (disabled) return;
    if (haptic === 'selection') {
      Haptics.selectionAsync().catch(() => {});
    } else if (haptic === 'light') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } else if (haptic === 'medium') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
    onPress?.();
  };

  return (
    <Pressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
      hitSlop={hitSlop}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      style={style}
    >
      <Animated.View style={[contentStyle, animatedStyle]}>{children}</Animated.View>
    </Pressable>
  );
}

export interface FadeSlideInProps {
  children: React.ReactNode;
  delay?: number;
  offsetY?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Mount-triggered fade + upward glide used for staggered dashboard sections
 * and segmented view transitions without layout flicker.
 */
export function FadeSlideIn({
  children,
  delay = 0,
  offsetY = 12,
  duration = 260,
  style,
}: FadeSlideInProps) {
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(offsetY);

  useEffect(() => {
    const timing = { duration, easing: Easing.out(Easing.cubic) };
    opacity.value = delay > 0 ? withDelay(delay, withTiming(1, timing)) : withTiming(1, timing);
    translateY.value =
      delay > 0
        ? withDelay(delay, withSpring(0, { damping: 20, stiffness: 240, mass: 0.75 }))
        : withSpring(0, { damping: 20, stiffness: 240, mass: 0.75 });
  }, [delay, duration, offsetY, opacity, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}
