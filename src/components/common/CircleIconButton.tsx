import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useThemePalette } from '@/hooks/useThemePalette';
import { AppIcon } from './AppIcon';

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
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.button,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: backgroundColor ?? palette.secondaryBg,
          borderColor: palette.cardBorder,
          opacity: pressed ? 0.78 : 1,
          transform: [{ scale: pressed ? 0.94 : 1 }],
        },
        style,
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
    </Pressable>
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
