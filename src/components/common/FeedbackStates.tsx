import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/theme';
import { AppIcon } from './AppIcon';

export function LoadingState({ message = 'Loading your records...' }: { message?: string }) {
  const palette = useThemePalette();
  return (
    <View style={[styles.center, { backgroundColor: palette.primaryBg }]}>
      <ActivityIndicator size="large" color={palette.accentText} />
      <Text style={[styles.message, { color: palette.secondaryText }]}>{message}</Text>
    </View>
  );
}

export function ErrorBanner({
  message,
  onRetry,
  onDismiss,
}: {
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}) {
  const palette = useThemePalette();
  return (
    <View style={[styles.banner, { backgroundColor: palette.dangerBg, borderColor: palette.expense }]}>
      <AppIcon name="alert-circle" size={18} color={palette.expense} />
      <Text style={[styles.bannerText, { color: palette.primaryText }]} numberOfLines={3}>
        {message}
      </Text>
      {onRetry && (
        <Pressable onPress={onRetry} style={styles.bannerAction}>
          <Text style={[styles.bannerActionText, { color: palette.accentText }]}>Retry</Text>
        </Pressable>
      )}
      {onDismiss && (
        <Pressable onPress={onDismiss} hitSlop={8}>
          <AppIcon name="x" size={16} color={palette.secondaryText} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.md,
    padding: SPACING.xl,
  },
  message: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.md,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    marginBottom: SPACING.md,
  },
  bannerText: {
    flex: 1,
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.sm,
    lineHeight: 18,
  },
  bannerAction: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  bannerActionText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
  },
});
