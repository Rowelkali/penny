import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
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

interface QuickAddSheetProps {
  visible: boolean;
  onClose: () => void;
  onScanReceipt: () => void;
  onAddExpense: () => void;
  onAddIncome: () => void;
  onTransfer?: () => void;
  onAskAi?: () => void;
  aiEnabled: boolean;
  scannerEnabled: boolean;
}

export function QuickAddSheet({
  visible,
  onClose,
  onScanReceipt,
  onAddExpense,
  onAddIncome,
  onTransfer,
  onAskAi,
  aiEnabled,
  scannerEnabled,
}: QuickAddSheetProps) {
  const palette = useThemePalette();
  const insets = useSafeAreaInsets();
  const [rendered, setRendered] = useState(visible);

  const backdropOpacity = useSharedValue(0);
  const sheetY = useSharedValue(340);

  useEffect(() => {
    if (visible) {
      setRendered(true);
      backdropOpacity.value = withTiming(1, { duration: 190, easing: Easing.out(Easing.quad) });
      sheetY.value = withSpring(0, SHEET_SPRING);
    } else if (rendered) {
      backdropOpacity.value = withTiming(0, { duration: 170, easing: Easing.in(Easing.quad) });
      sheetY.value = withTiming(340, { duration: 190, easing: Easing.in(Easing.cubic) });
      const timer = setTimeout(() => setRendered(false), 200);
      return () => clearTimeout(timer);
    }
  }, [backdropOpacity, rendered, sheetY, visible]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: sheetY.value }],
  }));

  const handleAction = (fn: () => void) => {
    onClose();
    setTimeout(fn, 210);
  };

  if (!rendered) return null;

  return (
    <Modal visible={rendered} transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: palette.overlay },
            backdropStyle,
          ]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheet,
            SHADOW.tabBar,
            {
              backgroundColor: palette.secondaryBg,
              borderColor: palette.cardBorder,
              paddingBottom: Math.max(insets.bottom, 16) + SPACING.md,
            },
            sheetStyle,
          ]}
        >
          <View style={[styles.handle, { backgroundColor: palette.divider }]} />
          <Text style={[styles.title, { color: palette.primaryText }]}>Quick Add</Text>
          <Text style={[styles.subtitle, { color: palette.secondaryText }]}>
            Record manually or scan locally with Penny AI
          </Text>

          <View style={styles.optionsList}>
            {scannerEnabled && (
              <AnimatedPressable
                scaleDown={0.96}
                haptic="light"
                onPress={() => handleAction(onScanReceipt)}
                contentStyle={[
                  styles.primaryOption,
                  SHADOW.yellowGlow,
                  { backgroundColor: palette.primaryYellow },
                ]}
              >
                <View style={[styles.primaryIcon, { backgroundColor: 'rgba(17,26,46,0.12)' }]}>
                  <AppIcon name="scan-line" size={22} color={palette.onYellow} strokeWidth={2.4} />
                </View>
                <View style={styles.optionCopy}>
                  <Text style={[styles.primaryLabel, { color: palette.onYellow }]}>
                    Scan Receipt
                  </Text>
                  <Text style={[styles.primaryDesc, { color: palette.onYellowMuted }]}>
                    On-device OCR & smart validation • 100% offline
                  </Text>
                </View>
                <AppIcon name="chevron-right" size={18} color={palette.onYellow} />
              </AnimatedPressable>
            )}

            <View style={styles.rowPair}>
              <AnimatedPressable
                scaleDown={0.95}
                haptic="light"
                onPress={() => handleAction(onAddExpense)}
                style={styles.pairFlex}
                contentStyle={[
                  styles.pairCard,
                  { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
                ]}
              >
                <View style={[styles.pairIcon, { backgroundColor: palette.expenseBg }]}>
                  <AppIcon name="arrow-up" size={20} color={palette.expense} strokeWidth={2.5} />
                </View>
                <Text style={[styles.pairLabel, { color: palette.primaryText }]}>Add Expense</Text>
                <Text style={[styles.pairSub, { color: palette.secondaryText }]}>Manual entry</Text>
              </AnimatedPressable>

              <AnimatedPressable
                scaleDown={0.95}
                haptic="light"
                onPress={() => handleAction(onAddIncome)}
                style={styles.pairFlex}
                contentStyle={[
                  styles.pairCard,
                  { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
                ]}
              >
                <View style={[styles.pairIcon, { backgroundColor: palette.incomeBg }]}>
                  <AppIcon name="arrow-down" size={20} color={palette.income} strokeWidth={2.5} />
                </View>
                <Text style={[styles.pairLabel, { color: palette.primaryText }]}>Add Income</Text>
                <Text style={[styles.pairSub, { color: palette.secondaryText }]}>Manual entry</Text>
              </AnimatedPressable>
            </View>

            {onTransfer && (
              <AnimatedPressable
                scaleDown={0.96}
                haptic="light"
                onPress={() => handleAction(onTransfer)}
                contentStyle={[
                  styles.askRow,
                  { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
                ]}
              >
                <View style={[styles.askIcon, { backgroundColor: `${palette.chartBlue}22` }]}>
                  <AppIcon name="arrow-left-right" size={18} color={palette.chartBlue} />
                </View>
                <View style={styles.optionCopy}>
                  <Text style={[styles.askLabel, { color: palette.primaryText }]}>
                    Transfer Between Wallets
                  </Text>
                  <Text style={[styles.askSub, { color: palette.secondaryText }]}>
                    Move funds without affecting income or expenses
                  </Text>
                </View>
                <AppIcon name="chevron-right" size={16} color={palette.secondaryText} />
              </AnimatedPressable>
            )}

            {aiEnabled && onAskAi && (
              <AnimatedPressable
                scaleDown={0.96}
                haptic="light"
                onPress={() => handleAction(onAskAi)}
                contentStyle={[
                  styles.askRow,
                  { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
                ]}
              >
                <View style={[styles.askIcon, { backgroundColor: palette.primaryYellowDim }]}>
                  <AppIcon name="sparkles" size={18} color={palette.accentText} />
                </View>
                <View style={styles.optionCopy}>
                  <Text style={[styles.askLabel, { color: palette.primaryText }]}>
                    Ask Penny AI
                  </Text>
                  <Text style={[styles.askSub, { color: palette.secondaryText }]}>
                    Query your local spending, budgets & totals
                  </Text>
                </View>
                <AppIcon name="chevron-right" size={16} color={palette.secondaryText} />
              </AnimatedPressable>
            )}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: RADIUS.xxl,
    borderTopRightRadius: RADIUS.xxl,
    borderTopWidth: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: SPACING.md,
  },
  title: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xl,
  },
  subtitle: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.sm,
    marginTop: 2,
    marginBottom: SPACING.md,
  },
  optionsList: {
    gap: SPACING.sm,
  },
  primaryOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
  },
  primaryIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionCopy: {
    flex: 1,
    gap: 2,
  },
  primaryLabel: {
    fontFamily: FONT_FAMILY.extraBold,
    fontSize: FONT_SIZE.base,
  },
  primaryDesc: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
  },
  rowPair: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  pairFlex: {
    flex: 1,
  },
  pairCard: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.md,
    alignItems: 'center',
    gap: 6,
  },
  pairIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pairLabel: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
  pairSub: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
  askRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.sm + 2,
  },
  askIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  askLabel: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.md,
  },
  askSub: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
});
