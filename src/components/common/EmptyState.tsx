import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/theme';
import { AppIcon } from './AppIcon';

interface EmptyStateProps {
  icon?: string;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}

export function EmptyState({
  icon = 'wallet',
  title,
  description,
  actionLabel,
  onAction,
  compact = false,
}: EmptyStateProps) {
  const palette = useThemePalette();

  return (
    <View
      style={[
        styles.container,
        compact ? styles.compact : styles.regular,
        { backgroundColor: palette.cardBgMuted, borderColor: palette.cardBorder },
      ]}
    >
      <View style={[styles.iconCircle, { backgroundColor: palette.elevatedSurface }]}>
        <AppIcon name={icon} size={compact ? 22 : 28} color={palette.accentText} />
      </View>
      <Text style={[styles.title, { color: palette.primaryText }]}>{title}</Text>
      <Text style={[styles.description, { color: palette.secondaryText }]}>{description}</Text>
      {actionLabel && onAction && (
        <Pressable
          onPress={onAction}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: palette.primaryYellow, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Text style={[styles.buttonText, { color: palette.onYellow }]}>{actionLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.xl,
    borderWidth: 1,
  },
  regular: {
    paddingVertical: SPACING.xxl,
    paddingHorizontal: SPACING.xl,
  },
  compact: {
    paddingVertical: SPACING.xl,
    paddingHorizontal: SPACING.lg,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  title: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.lg,
    textAlign: 'center',
    marginBottom: SPACING.xxs,
  },
  description: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.md,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 280,
  },
  button: {
    marginTop: SPACING.lg,
    paddingVertical: 11,
    paddingHorizontal: 22,
    borderRadius: RADIUS.pill,
  },
  buttonText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
});
