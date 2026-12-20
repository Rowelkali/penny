import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY } from '@/theme';

interface MiniProgressRingProps {
  percentage: number;
  color: string;
  size?: number;
  strokeWidth?: number;
}

export function MiniProgressRing({
  percentage,
  color,
  size = 40,
  strokeWidth = 3.5,
}: MiniProgressRingProps) {
  const palette = useThemePalette();
  const clamped = Math.max(0, Math.min(100, percentage));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={palette.elevatedSurface}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Text style={[styles.label, { color: palette.primaryText }]}>
        {Math.round(clamped)}%
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    position: 'absolute',
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 9.5,
    fontVariant: ['tabular-nums'],
  },
});
