import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Mask, Rect } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW } from '@/theme';
import { AppIcon } from '@/components/common/AppIcon';
import { AnimatedPressable, MOTION_SPRING } from '@/components/common/Motion';
import {
  measureTourTarget,
  type SpotlightRect,
  type TourTargetId,
} from './tourTargets';

interface TourStepConfig {
  id: TourTargetId;
  title: string;
  body: string;
  icon: string;
  radius: number;
  padding: number;
}

const TOUR_STEPS: readonly TourStepConfig[] = [
  {
    id: 'hero',
    title: 'Total Balance',
    body: 'Your combined balance, income, and expenses update automatically.',
    icon: 'wallet',
    radius: 26,
    padding: 5,
  },
  {
    id: 'wallets',
    title: 'My Wallets',
    body: 'Swipe cards to switch accounts, or tap See All to add banks.',
    icon: 'credit-card',
    radius: 24,
    padding: 5,
  },
  {
    id: 'quickActions',
    title: 'Quick Actions',
    body: 'One-tap shortcuts to scan receipts, log items, or set budgets.',
    icon: 'zap',
    radius: 22,
    padding: 5,
  },
  {
    id: 'headerActions',
    title: 'Help, Search & Alerts',
    body: 'Tap ? for this guide, Search to filter, or Bell for alerts.',
    icon: 'help-circle',
    radius: 22,
    padding: 6,
  },
  {
    id: 'tabBarPlus',
    title: 'Yellow + Button',
    body: 'Tap + anytime to scan a receipt or record income & expenses.',
    icon: 'plus-circle',
    radius: 30,
    padding: 5,
  },
  {
    id: 'tabBarNav',
    title: 'Main Navigation',
    body: 'Jump between Home, Statistics charts, and Settings here.',
    icon: 'layers',
    radius: 36,
    padding: 5,
  },
];

interface SpotlightTourProps {
  visible: boolean;
  onFinish: () => void;
  onSkip: () => void;
  onBeforeStep?: (targetId: TourTargetId) => Promise<void> | void;
}

export function SpotlightTour({
  visible,
  onFinish,
  onSkip,
  onBeforeStep,
}: SpotlightTourProps) {
  const palette = useThemePalette();
  const insets = useSafeAreaInsets();
  const { width: screenW, height: screenH } = useWindowDimensions();

  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);

  const ringX = useSharedValue(24);
  const ringY = useSharedValue(120);
  const ringW = useSharedValue(screenW - 48);
  const ringH = useSharedValue(120);
  const ringRadius = useSharedValue(24);
  const ringPulse = useSharedValue(1);
  const overlayOpacity = useSharedValue(0);
  const cardOpacity = useSharedValue(0);
  const cardShift = useSharedValue(10);

  const currentStep = TOUR_STEPS[stepIdx] ?? TOUR_STEPS[0]!;
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  useEffect(() => {
    if (!visible) {
      overlayOpacity.value = 0;
      setStepIdx(0);
      setRect(null);
      return;
    }
    overlayOpacity.value = withTiming(1, { duration: 200, easing: Easing.out(Easing.quad) });
    ringPulse.value = withRepeat(
      withSequence(
        withTiming(1.025, { duration: 850, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 850, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
  }, [overlayOpacity, ringPulse, visible]);

  useEffect(() => {
    if (!visible) return;
    let active = true;

    const runMeasure = async () => {
      cardOpacity.value = 0;
      cardShift.value = 8;

      if (onBeforeStep) {
        await onBeforeStep(currentStep.id);
      }

      const measured = await measureTourTarget(currentStep.id);
      if (!active) return;

      if (measured) {
        const pad = currentStep.padding;
        const padded: SpotlightRect = {
          x: Math.max(4, measured.x - pad),
          y: Math.max(insets.top > 0 ? 4 : 2, measured.y - pad),
          width: Math.min(screenW - 8, measured.width + pad * 2),
          height: measured.height + pad * 2,
        };
        setRect(padded);
        ringX.value = withSpring(padded.x, MOTION_SPRING);
        ringY.value = withSpring(padded.y, MOTION_SPRING);
        ringW.value = withSpring(padded.width, MOTION_SPRING);
        ringH.value = withSpring(padded.height, MOTION_SPRING);
        ringRadius.value = withSpring(currentStep.radius, MOTION_SPRING);
      } else {
        setRect(null);
      }

      cardOpacity.value = withTiming(1, { duration: 180, easing: Easing.out(Easing.cubic) });
      cardShift.value = withSpring(0, MOTION_SPRING);
    };

    void runMeasure();
    return () => {
      active = false;
    };
  }, [
    cardOpacity,
    cardShift,
    currentStep,
    insets.top,
    onBeforeStep,
    ringH,
    ringRadius,
    ringW,
    ringX,
    ringY,
    screenW,
    visible,
  ]);

  const overlayStyle = useAnimatedStyle(() => ({
    opacity: overlayOpacity.value,
  }));

  const ringStyle = useAnimatedStyle(() => ({
    left: ringX.value,
    top: ringY.value,
    width: ringW.value,
    height: ringH.value,
    borderRadius: ringRadius.value,
    transform: [{ scale: ringPulse.value }],
  }));

  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.value,
    transform: [{ translateY: cardShift.value }],
  }));

  if (!visible) return null;

  const bubbleWidth = Math.min(296, screenW - 32);
  const targetCenterX = rect ? rect.x + rect.width / 2 : screenW / 2;
  const bubbleLeft = Math.max(
    16,
    Math.min(screenW - 16 - bubbleWidth, targetCenterX - bubbleWidth / 2)
  );
  const arrowLeft = Math.max(18, Math.min(bubbleWidth - 32, targetCenterX - bubbleLeft - 6));

  const targetMidY = rect ? rect.y + rect.height / 2 : screenH * 0.4;
  const placeCardAbove = targetMidY > screenH * 0.52;
  const bubbleVerticalStyle = rect
    ? placeCardAbove
      ? { bottom: Math.max(insets.bottom + 14, screenH - rect.y + 12) }
      : { top: Math.min(screenH - insets.bottom - 148, rect.y + rect.height + 12) }
    : { top: screenH * 0.36 };

  const scrimColor = palette.isDark ? 'rgba(6, 10, 20, 0.56)' : 'rgba(17, 26, 46, 0.44)';

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onSkip}>
      <Animated.View style={[styles.root, overlayStyle]}>
        {/* Lighter SVG scrim with crisp rounded spotlight cutout */}
        <Svg width={screenW} height={screenH} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <Mask id="pennySpotlightMask">
              <Rect x="0" y="0" width={screenW} height={screenH} fill="#FFFFFF" />
              {rect && (
                <Rect
                  x={rect.x}
                  y={rect.y}
                  width={rect.width}
                  height={rect.height}
                  rx={currentStep.radius}
                  ry={currentStep.radius}
                  fill="#000000"
                />
              )}
            </Mask>
          </Defs>
          <Rect
            x="0"
            y="0"
            width={screenW}
            height={screenH}
            fill={scrimColor}
            mask="url(#pennySpotlightMask)"
          />
        </Svg>

        {/* Tapping outside bubble advances smoothly */}
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (isLast) onFinish();
            else setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
          }}
        />

        {/* Pulsing yellow ring around the spotlighted target */}
        {rect && (
          <Animated.View pointerEvents="none" style={[styles.spotlightRing, ringStyle]} />
        )}

        {/* Compact floating coach bubble */}
        <Animated.View
          style={[
            styles.bubble,
            SHADOW.card,
            bubbleVerticalStyle,
            {
              left: bubbleLeft,
              width: bubbleWidth,
              backgroundColor: palette.cardBg,
              borderColor: palette.cardBorder,
            },
            cardAnimStyle,
          ]}
        >
          {/* Directional pointer arrow toward the highlighted control */}
          {rect && (
            <View
              pointerEvents="none"
              style={[
                styles.arrow,
                placeCardAbove ? styles.arrowDown : styles.arrowUp,
                {
                  left: arrowLeft,
                  backgroundColor: palette.cardBg,
                  borderColor: palette.cardBorder,
                },
              ]}
            />
          )}

          {/* Row 1: Icon badge + title + counter + close */}
          <View style={styles.headerRow}>
            <View style={[styles.iconBadge, { backgroundColor: palette.primaryYellow }]}>
              <AppIcon name={currentStep.icon} size={13} color={palette.onYellow} strokeWidth={2.4} />
            </View>
            <Text style={[styles.title, { color: palette.primaryText }]} numberOfLines={1}>
              {currentStep.title}
            </Text>
            <Text style={[styles.counter, { color: palette.mutedText }]}>
              {stepIdx + 1}/{TOUR_STEPS.length}
            </Text>
            <AnimatedPressable
              scaleDown={0.86}
              onPress={onSkip}
              hitSlop={10}
              contentStyle={[styles.closeBtn, { backgroundColor: palette.elevatedSurface }]}
            >
              <AppIcon name="x" size={12} color={palette.secondaryText} strokeWidth={2.4} />
            </AnimatedPressable>
          </View>

          {/* Row 2: One crisp sentence */}
          <Text style={[styles.body, { color: palette.secondaryText }]}>{currentStep.body}</Text>

          {/* Row 3: Tiny dots + Back / Next */}
          <View style={styles.footerRow}>
            <View style={styles.dots}>
              {TOUR_STEPS.map((s, idx) => (
                <View
                  key={s.id}
                  style={[
                    styles.dot,
                    {
                      width: idx === stepIdx ? 14 : 5,
                      backgroundColor:
                        idx === stepIdx
                          ? palette.isDark
                            ? palette.primaryYellow
                            : palette.primaryText
                          : palette.divider,
                    },
                  ]}
                />
              ))}
            </View>

            <View style={styles.navButtons}>
              {stepIdx > 0 && (
                <AnimatedPressable
                  scaleDown={0.92}
                  onPress={() => setStepIdx((i) => Math.max(0, i - 1))}
                  hitSlop={6}
                  contentStyle={styles.backBtn}
                >
                  <Text style={[styles.backText, { color: palette.secondaryText }]}>Back</Text>
                </AnimatedPressable>
              )}
              <AnimatedPressable
                scaleDown={0.93}
                haptic="light"
                onPress={() => {
                  if (isLast) onFinish();
                  else setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
                }}
                contentStyle={[styles.nextBtn, { backgroundColor: palette.primaryYellow }]}
              >
                <Text style={[styles.nextText, { color: palette.onYellow }]}>
                  {isLast ? 'Got it' : 'Next'}
                </Text>
              </AnimatedPressable>
            </View>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  spotlightRing: {
    position: 'absolute',
    borderWidth: 2.5,
    borderColor: '#FFF65C',
    shadowColor: '#FFF65C',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.65,
    shadowRadius: 10,
  },
  bubble: {
    position: 'absolute',
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 6,
  },
  arrow: {
    position: 'absolute',
    width: 12,
    height: 12,
    transform: [{ rotate: '45deg' }],
  },
  arrowUp: {
    top: -6,
    borderTopWidth: 1,
    borderLeftWidth: 1,
  },
  arrowDown: {
    bottom: -6,
    borderBottomWidth: 1,
    borderRightWidth: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
  },
  counter: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
  },
  closeBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
    lineHeight: 17,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
    gap: 8,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    height: 5,
    borderRadius: 3,
  },
  navButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backBtn: {
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  backText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
  },
  nextBtn: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  nextText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xs,
  },
});
