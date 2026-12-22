import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/theme';
import { AppIcon } from '@/components/common/AppIcon';

interface ZoomableImageModalProps {
  visible: boolean;
  imageUri: string | null;
  title?: string;
  onClose: () => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 5;

export function ZoomableImageModal({
  visible,
  imageUri,
  title = 'Receipt Image',
  onClose,
}: ZoomableImageModalProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [zoomLabel, setZoomLabel] = useState('1.0×');

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);

  const resetTransform = (animated = true) => {
    if (animated) {
      scale.value = withSpring(1, { damping: 20, stiffness: 260 });
      translateX.value = withSpring(0, { damping: 20, stiffness: 260 });
      translateY.value = withSpring(0, { damping: 20, stiffness: 260 });
    } else {
      scale.value = 1;
      translateX.value = 0;
      translateY.value = 0;
    }
    savedScale.value = 1;
    savedX.value = 0;
    savedY.value = 0;
    setZoomLabel('1.0×');
  };

  useEffect(() => {
    if (visible) {
      resetTransform(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, imageUri]);

  const updateZoomText = (value: number) => {
    setZoomLabel(`${value.toFixed(1)}×`);
  };

  const composedGesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .onStart(() => {
        savedScale.value = scale.value;
      })
      .onUpdate((e) => {
        const next = Math.max(MIN_SCALE, Math.min(MAX_SCALE, savedScale.value * e.scale));
        scale.value = next;
      })
      .onEnd(() => {
        if (scale.value <= 1.05) {
          scale.value = withSpring(1, { damping: 20, stiffness: 260 });
          translateX.value = withSpring(0, { damping: 20, stiffness: 260 });
          translateY.value = withSpring(0, { damping: 20, stiffness: 260 });
          savedScale.value = 1;
          savedX.value = 0;
          savedY.value = 0;
          scheduleOnRN(updateZoomText, 1);
        } else {
          savedScale.value = scale.value;
          scheduleOnRN(updateZoomText, scale.value);
        }
      });

    const pan = Gesture.Pan()
      .onStart(() => {
        savedX.value = translateX.value;
        savedY.value = translateY.value;
      })
      .onUpdate((e) => {
        if (scale.value <= 1.02) return;
        const maxOffsetX = (width * (scale.value - 1)) / 2;
        const maxOffsetY = (height * (scale.value - 1)) / 2;
        translateX.value = Math.max(-maxOffsetX, Math.min(maxOffsetX, savedX.value + e.translationX));
        translateY.value = Math.max(-maxOffsetY, Math.min(maxOffsetY, savedY.value + e.translationY));
      })
      .onEnd(() => {
        savedX.value = translateX.value;
        savedY.value = translateY.value;
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd(() => {
        if (scale.value > 1.2) {
          scale.value = withSpring(1, { damping: 20, stiffness: 260 });
          translateX.value = withSpring(0, { damping: 20, stiffness: 260 });
          translateY.value = withSpring(0, { damping: 20, stiffness: 260 });
          savedScale.value = 1;
          savedX.value = 0;
          savedY.value = 0;
          scheduleOnRN(updateZoomText, 1);
        } else {
          scale.value = withSpring(2.5, { damping: 20, stiffness: 260 });
          savedScale.value = 2.5;
          scheduleOnRN(updateZoomText, 2.5);
        }
      });

    return Gesture.Simultaneous(doubleTap, pinch, pan);
  }, [height, savedScale, savedX, savedY, scale, translateX, translateY, width]);

  const animatedImgStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  if (!visible || !imageUri) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.root}>
        {/* Interactive Zoom Surface */}
        <View style={styles.canvas}>
          <GestureDetector gesture={composedGesture}>
            <Animated.Image
              source={{ uri: imageUri }}
              resizeMode="contain"
              style={[{ width, height: height * 0.84 }, animatedImgStyle]}
            />
          </GestureDetector>
        </View>

        {/* Floating Top Bar */}
        <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 12) + 8 }]}>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close full screen receipt"
            style={styles.circleBtn}
          >
            <AppIcon name="x" size={20} color="#F5F7FC" />
          </Pressable>

          <View style={styles.titleWrap}>
            <Text numberOfLines={1} style={styles.title}>
              {title}
            </Text>
            <View style={styles.zoomPill}>
              <Text style={styles.zoomText}>{zoomLabel}</Text>
            </View>
          </View>

          <Pressable
            onPress={() => resetTransform(true)}
            accessibilityRole="button"
            accessibilityLabel="Reset zoom"
            style={styles.resetBtn}
          >
            <Text style={styles.resetText}>Reset</Text>
          </Pressable>
        </View>

        {/* Bottom Hint */}
        <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <View style={styles.hintPill}>
            <AppIcon name="zoom-in" size={14} color="#FFF65C" />
            <Text style={styles.hintText}>Pinch or double-tap to zoom</Text>
          </View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#060A14',
  },
  canvas: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.sm,
    backgroundColor: 'rgba(6, 10, 20, 0.72)',
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SPACING.sm,
  },
  title: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
    color: '#F5F7FC',
  },
  zoomPill: {
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 246, 92, 0.18)',
  },
  zoomText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 10,
    color: '#FFF65C',
    fontVariant: ['tabular-nums'],
  },
  resetBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  resetText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
    color: '#F5F7FC',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingTop: SPACING.sm,
  },
  hintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  hintText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
    color: '#F5F7FC',
  },
});
