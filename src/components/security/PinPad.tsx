import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, SPACING } from '@/theme';
import { AppIcon } from '@/components/common/AppIcon';
import { AnimatedPressable } from '@/components/common/Motion';

const KEY_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
] as const;

interface PinPadProps {
  title: string;
  subtitle?: string;
  errorMessage?: string | null;
  shakeKey?: number;
  showBiometricButton?: boolean;
  onBiometricPress?: () => void;
  onCancel?: () => void;
  onComplete: (pin: string) => void;
}

export function PinPad({
  title,
  subtitle,
  errorMessage,
  shakeKey = 0,
  showBiometricButton = false,
  onBiometricPress,
  onCancel,
  onComplete,
}: PinPadProps) {
  const palette = useThemePalette();
  const [digits, setDigits] = useState('');
  const shakeX = useSharedValue(0);

  useEffect(() => {
    if (shakeKey > 0) {
      setDigits('');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      shakeX.value = withSequence(
        withTiming(-10, { duration: 45 }),
        withTiming(10, { duration: 45 }),
        withTiming(-8, { duration: 45 }),
        withTiming(8, { duration: 45 }),
        withTiming(0, { duration: 45 })
      );
    }
  }, [shakeKey, shakeX]);

  const dotsStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const handleDigit = (d: string) => {
    if (digits.length >= 4) return;
    const next = digits + d;
    setDigits(next);
    if (next.length === 4) {
      setTimeout(() => {
        onComplete(next);
      }, 90);
    }
  };

  const handleBackspace = () => {
    if (digits.length === 0) return;
    setDigits((prev) => prev.slice(0, -1));
  };

  const activeDotColor = palette.isDark ? palette.primaryYellow : palette.primaryText;

  return (
    <View style={styles.container}>
      <View style={[styles.iconWrap, { backgroundColor: palette.cardBg }]}>
        <AppIcon name="key-round" size={28} color={palette.accentText} />
      </View>

      <Text style={[styles.title, { color: palette.primaryText }]}>{title}</Text>
      {subtitle ? (
        <Text style={[styles.subtitle, { color: palette.secondaryText }]}>{subtitle}</Text>
      ) : null}

      {/* 4-Digit Indicator Dots */}
      <Animated.View style={[styles.dotsRow, dotsStyle]}>
        {[0, 1, 2, 3].map((idx) => {
          const filled = idx < digits.length;
          return (
            <View
              key={idx}
              style={[
                styles.dot,
                {
                  backgroundColor: filled ? activeDotColor : 'transparent',
                  borderColor: errorMessage
                    ? palette.expense
                    : filled
                      ? activeDotColor
                      : palette.divider,
                },
              ]}
            />
          );
        })}
      </Animated.View>

      <Text style={[styles.errorText, { color: palette.expense }]}>
        {errorMessage ?? ' '}
      </Text>

      {/* Numeric Keypad */}
      <View style={styles.keypad}>
        {KEY_ROWS.map((row, rIdx) => (
          <View key={rIdx} style={styles.keyRow}>
            {row.map((num) => (
              <AnimatedPressable
                key={num}
                scaleDown={0.9}
                haptic="selection"
                onPress={() => handleDigit(num)}
                contentStyle={[
                  styles.keyBtn,
                  { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
                ]}
              >
                <Text style={[styles.keyText, { color: palette.primaryText }]}>{num}</Text>
              </AnimatedPressable>
            ))}
          </View>
        ))}

        {/* Bottom Row: Biometric / Cancel | 0 | Backspace */}
        <View style={styles.keyRow}>
          {showBiometricButton && onBiometricPress ? (
            <AnimatedPressable
              scaleDown={0.9}
              haptic="light"
              onPress={onBiometricPress}
              accessibilityLabel="Use biometrics"
              contentStyle={[styles.keyBtnGhost]}
            >
              <AppIcon name="fingerprint" size={26} color={palette.accentText} />
            </AnimatedPressable>
          ) : onCancel ? (
            <AnimatedPressable
              scaleDown={0.9}
              onPress={onCancel}
              contentStyle={[styles.keyBtnGhost]}
            >
              <Text style={[styles.cancelText, { color: palette.secondaryText }]}>Cancel</Text>
            </AnimatedPressable>
          ) : (
            <View style={styles.keyBtnGhost} />
          )}

          <AnimatedPressable
            scaleDown={0.9}
            haptic="selection"
            onPress={() => handleDigit('0')}
            contentStyle={[
              styles.keyBtn,
              { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
            ]}
          >
            <Text style={[styles.keyText, { color: palette.primaryText }]}>0</Text>
          </AnimatedPressable>

          <AnimatedPressable
            scaleDown={0.9}
            haptic="selection"
            onPress={handleBackspace}
            accessibilityLabel="Delete digit"
            contentStyle={[styles.keyBtnGhost]}
          >
            <AppIcon name="delete" size={22} color={palette.secondaryText} />
          </AnimatedPressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    width: '100%',
    paddingHorizontal: SPACING.xl,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  title: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xl,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.sm,
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 260,
    lineHeight: 19,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 18,
    marginTop: SPACING.xl,
    marginBottom: SPACING.xs,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
  },
  errorText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
    minHeight: 18,
    marginBottom: SPACING.lg,
    textAlign: 'center',
  },
  keypad: {
    gap: 14,
    alignItems: 'center',
  },
  keyRow: {
    flexDirection: 'row',
    gap: 20,
    alignItems: 'center',
  },
  keyBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyBtnGhost: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 26,
    fontVariant: ['tabular-nums'],
  },
  cancelText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.sm,
  },
});
