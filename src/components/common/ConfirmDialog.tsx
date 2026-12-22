import React, { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import { AnimatedPressable, MOTION_SPRING } from '@/components/common/Motion';

interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const palette = useThemePalette();
  const scale = useSharedValue(0.92);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      scale.value = 0.92;
      opacity.value = 0;
      opacity.value = withTiming(1, { duration: 160, easing: Easing.out(Easing.quad) });
      scale.value = withSpring(1, MOTION_SPRING);
    }
  }, [opacity, scale, visible]);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={[styles.overlay, { backgroundColor: palette.overlay }]} onPress={onCancel}>
        <Pressable onPress={() => {}} style={styles.cardWrap}>
          <Animated.View
            style={[
              styles.card,
              SHADOW.card,
              { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
              cardStyle,
            ]}
          >
            <Text style={[styles.title, { color: palette.primaryText }]}>{title}</Text>
            <Text style={[styles.message, { color: palette.secondaryText }]}>{message}</Text>
            <View style={styles.actions}>
              <AnimatedPressable
                scaleDown={0.94}
                haptic="selection"
                onPress={onCancel}
                style={styles.buttonFlex}
                contentStyle={[styles.button, { backgroundColor: palette.elevatedSurface }]}
              >
                <Text style={[styles.buttonText, { color: palette.primaryText }]}>
                  {cancelLabel}
                </Text>
              </AnimatedPressable>
              <AnimatedPressable
                scaleDown={0.94}
                haptic="light"
                onPress={onConfirm}
                style={styles.buttonFlex}
                contentStyle={[
                  styles.button,
                  { backgroundColor: destructive ? palette.expense : palette.primaryYellow },
                ]}
              >
                <Text
                  style={[
                    styles.buttonText,
                    { color: destructive ? palette.white : palette.onYellow },
                  ]}
                >
                  {confirmLabel}
                </Text>
              </AnimatedPressable>
            </View>
          </Animated.View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  cardWrap: {
    width: '100%',
    maxWidth: 380,
  },
  card: {
    width: '100%',
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.xl,
  },
  title: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xl,
    marginBottom: SPACING.xs,
  },
  message: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.md,
    lineHeight: 21,
    marginBottom: SPACING.xl,
  },
  actions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  buttonFlex: {
    flex: 1,
  },
  button: {
    paddingVertical: 13,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
});
