import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/theme';
import type { TransactionWithDetails } from '@/types/models';
import { formatSignedCurrency } from '@/utils/currency';
import { AppIcon } from '@/components/common/AppIcon';
import { AnimatedPressable, MOTION_SPRING } from '@/components/common/Motion';

const LEFT_REVEAL_WIDTH = 76;
const RIGHT_ACTION_WIDTH = 72;

interface TransactionRowProps {
  transaction: TransactionWithDetails;
  currencyCode: string;
  locale: string;
  onPress: () => void;
  onEdit?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
}

export function TransactionRow({
  transaction,
  currencyCode,
  locale,
  onPress,
  onEdit,
  onDuplicate,
  onDelete,
}: TransactionRowProps) {
  const palette = useThemePalette();
  const isIncome = transaction.type === 'income';
  const hasLeftAction = Boolean(onEdit);
  const rightActionsCount = (onDuplicate ? 1 : 0) + (onDelete ? 1 : 0);
  const rightRevealWidth = rightActionsCount * RIGHT_ACTION_WIDTH;
  const swipeEnabled = hasLeftAction || rightRevealWidth > 0;

  const translateX = useSharedValue(0);
  const startX = useSharedValue(0);

  const closeRow = () => {
    translateX.value = withSpring(0, MOTION_SPRING);
  };

  const triggerHaptic = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(swipeEnabled)
        .activeOffsetX([-16, 16])
        .failOffsetY([-10, 10])
        .onStart(() => {
          startX.value = translateX.value;
        })
        .onUpdate((e) => {
          const next = startX.value + e.translationX;
          const maxRight = hasLeftAction ? LEFT_REVEAL_WIDTH + 18 : 0;
          const maxLeft = rightRevealWidth > 0 ? -(rightRevealWidth + 18) : 0;
          translateX.value = Math.max(maxLeft, Math.min(maxRight, next));
        })
        .onEnd((e) => {
          const finalX = startX.value + e.translationX;
          if (hasLeftAction && (finalX > LEFT_REVEAL_WIDTH * 0.55 || e.velocityX > 480)) {
            translateX.value = withSpring(LEFT_REVEAL_WIDTH, MOTION_SPRING);
            scheduleOnRN(triggerHaptic);
          } else if (
            rightRevealWidth > 0 &&
            (finalX < -rightRevealWidth * 0.45 || e.velocityX < -480)
          ) {
            translateX.value = withSpring(-rightRevealWidth, MOTION_SPRING);
            scheduleOnRN(triggerHaptic);
          } else {
            translateX.value = withSpring(0, MOTION_SPRING);
          }
        }),
    [hasLeftAction, rightRevealWidth, startX, swipeEnabled, translateX]
  );

  const rowAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const handlePressRow = () => {
    if (Math.abs(translateX.value) > 4) {
      closeRow();
      return;
    }
    onPress();
  };

  const cardContent = (
    <AnimatedPressable
      onPress={handlePressRow}
      scaleDown={0.975}
      haptic="selection"
      contentStyle={[
        styles.row,
        {
          backgroundColor: palette.cardBg,
          borderColor: palette.cardBorder,
        },
      ]}
    >
      <View
        style={[
          styles.iconCircle,
          { backgroundColor: `${transaction.categoryColor}24` },
        ]}
      >
        <AppIcon
          name={transaction.categoryIcon}
          size={18}
          color={transaction.categoryColor}
        />
      </View>

      <View style={styles.mid}>
        <Text numberOfLines={1} style={[styles.title, { color: palette.primaryText }]}>
          {transaction.title}
        </Text>
        <Text numberOfLines={1} style={[styles.subtitle, { color: palette.secondaryText }]}>
          {transaction.categoryName} · {transaction.walletName}
        </Text>
      </View>

      <View style={styles.right}>
        <Text
          numberOfLines={1}
          style={[
            styles.amount,
            { color: isIncome ? palette.income : palette.expense },
          ]}
        >
          {formatSignedCurrency(transaction.amountMinor, transaction.type, currencyCode, locale)}
        </Text>
        <Text numberOfLines={1} style={[styles.typeBadge, { color: palette.secondaryText }]}>
          {isIncome ? 'Income' : 'Expense'}
        </Text>
      </View>

      <AppIcon name="chevron-right" size={16} color={palette.mutedText} />
    </AnimatedPressable>
  );

  if (!swipeEnabled) {
    return cardContent;
  }

  return (
    <View style={[styles.swipeContainer, { backgroundColor: palette.secondaryBg }]}>
      {/* Left Revealed Action (Swipe Right -> Edit) */}
      {hasLeftAction && (
        <View style={[styles.leftTray, { width: LEFT_REVEAL_WIDTH }]}>
          <Pressable
            onPress={() => {
              closeRow();
              triggerHaptic();
              onEdit?.();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${transaction.title}`}
            style={[styles.actionBtn, { backgroundColor: palette.primaryYellow }]}
          >
            <AppIcon name="pencil" size={16} color={palette.onYellow} />
            <Text style={[styles.actionText, { color: palette.onYellow }]}>Edit</Text>
          </Pressable>
        </View>
      )}

      {/* Right Revealed Actions (Swipe Left -> Copy / Delete) */}
      {rightRevealWidth > 0 && (
        <View style={[styles.rightTray, { width: rightRevealWidth }]}>
          {onDuplicate && (
            <Pressable
              onPress={() => {
                closeRow();
                triggerHaptic();
                onDuplicate();
              }}
              accessibilityRole="button"
              accessibilityLabel={`Duplicate ${transaction.title}`}
              style={[styles.actionBtn, { backgroundColor: palette.chartBlue }]}
            >
              <AppIcon name="copy" size={16} color={palette.white} />
              <Text style={[styles.actionText, { color: palette.white }]}>Copy</Text>
            </Pressable>
          )}
          {onDelete && (
            <Pressable
              onPress={() => {
                closeRow();
                triggerHaptic();
                onDelete();
              }}
              accessibilityRole="button"
              accessibilityLabel={`Delete ${transaction.title}`}
              style={[styles.actionBtn, { backgroundColor: palette.danger }]}
            >
              <AppIcon name="trash-2" size={16} color={palette.white} />
              <Text style={[styles.actionText, { color: palette.white }]}>Delete</Text>
            </Pressable>
          )}
        </View>
      )}

      <GestureDetector gesture={panGesture}>
        <Animated.View style={rowAnimStyle}>{cardContent}</Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  swipeContainer: {
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    position: 'relative',
  },
  leftTray: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
  },
  rightTray: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
  },
  actionBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  actionText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mid: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.base,
  },
  subtitle: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.sm,
  },
  right: {
    alignItems: 'flex-end',
    gap: 2,
  },
  amount: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
    fontVariant: ['tabular-nums'],
  },
  typeBadge: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
});
