import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useThemePalette } from '@/hooks/useThemePalette';

interface ScreenContainerProps {
  children: React.ReactNode;
  edges?: Edge[];
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}

export function ScreenContainer({
  children,
  edges = ['top'],
  style,
  contentStyle,
}: ScreenContainerProps) {
  const palette = useThemePalette();
  return (
    <SafeAreaView
      edges={edges}
      style={[styles.safe, { backgroundColor: palette.primaryBg }, style]}
    >
      <View style={[styles.inner, contentStyle]}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  inner: {
    flex: 1,
  },
});
