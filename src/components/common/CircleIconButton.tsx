import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useThemePalette } from '@/hooks/useThemePalette';
import { AppIcon } from './AppIcon';
import { AnimatedPressable } from './Motion';

interface CircleIconButtonProps {
  icon: string;
  onPress: () => void;
  size?: number;
  iconSize?: number;
  badge?: boolean;
  backgroundColor?: string;
  iconColor?: string;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
}

export function CircleIconButton({
  icon,
  onPress,
  size = 42,
  iconSize = 19,
  badge = false,
  backgroundColor,
  iconColor,
  accessibilityLabel,
  style,
}: CircleIconButtonProps) {
  const palette = useThemePalette();
  return (
    <AnimatedPressable
      onPress={onPress}
      scaleDown={0.88}
      pressedOpacity={0.82}
      haptic="selection"
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={style}
      contentStyle={[
        styles.button,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: backgroundColor ?? palette.secondaryBg,
          borderColor: palette.cardBorder,
        },
      ]}
    >
      <AppIcon name={icon} size={iconSize} color={iconColor ?? palette.primaryText} />
      {badge && (
        <View
          style={[
            styles.badge,
            { backgroundColor: palette.expense, borderColor: palette.primaryBg },
          ]}
        />
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  badge: {
    position: 'absolute',
    top: 8,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
});
