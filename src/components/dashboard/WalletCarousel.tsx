import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useThemePalette } from '@/hooks/useThemePalette';
import { getWalletTypeMeta } from '@/constants/wallets';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { WalletWithBalance } from '@/types/models';
import { formatCurrency } from '@/utils/currency';
import { formatRelativeTimeAgo } from '@/utils/dates';
import { AppIcon } from '@/components/common/AppIcon';
import { WalletIcon } from '@/components/common/WalletIcon';

interface WalletCarouselProps {
  wallets: WalletWithBalance[];
  currencyCode: string;
  locale: string;
  onPressWallet: (wallet: WalletWithBalance) => void;
  onPressAddWallet: () => void;
}

export function WalletCarousel({
  wallets,
  currencyCode,
  locale,
  onPressWallet,
  onPressAddWallet,
}: WalletCarouselProps) {
  const palette = useThemePalette();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {wallets.map((wallet) => {
        const typeMeta = getWalletTypeMeta(wallet.accountType);
        return (
          <Pressable
            key={wallet.id}
            onPress={() => onPressWallet(wallet)}
            style={({ pressed }) => [
              styles.card,
              SHADOW.card,
              {
                backgroundColor: palette.cardBg,
                borderColor: palette.cardBorder,
                opacity: pressed ? 0.86 : 1,
              },
            ]}
          >
            <View style={styles.topRow}>
              <WalletIcon icon={wallet.icon} color={wallet.color} containerSize={34} />
              <Text numberOfLines={1} style={[styles.name, { color: palette.primaryText }]}>
                {wallet.name}
              </Text>
            </View>

            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.65}
              style={[styles.balance, { color: palette.primaryText }]}
            >
              {formatCurrency(wallet.balanceMinor, currencyCode, locale)}
            </Text>

            <Text numberOfLines={1} style={[styles.meta, { color: palette.secondaryText }]}>
              {typeMeta.label} · {formatRelativeTimeAgo(wallet.updatedAt).replace('Updated ', '')}
            </Text>
          </Pressable>
        );
      })}

      {/* Add Wallet Card */}
      <Pressable
        onPress={onPressAddWallet}
        style={({ pressed }) => [
          styles.addCard,
          {
            backgroundColor: palette.cardBgMuted,
            borderColor: palette.divider,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <View style={[styles.addIcon, { backgroundColor: palette.elevatedSurface }]}>
          <AppIcon name="plus" size={20} color={palette.accentText} />
        </View>
        <Text style={[styles.addLabel, { color: palette.primaryText }]}>Add Wallet</Text>
        <Text style={[styles.addSub, { color: palette.secondaryText }]}>Manual record</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: SPACING.lg,
    gap: SPACING.sm,
  },
  card: {
    width: 162,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.md,
    justifyContent: 'space-between',
    minHeight: 118,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    marginBottom: SPACING.md,
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    flex: 1,
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.md,
  },
  balance: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xl,
    fontVariant: ['tabular-nums'],
    marginBottom: 4,
  },
  meta: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
  addCard: {
    width: 136,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderStyle: 'dashed',
    padding: SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 118,
    gap: 5,
  },
  addIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  addLabel: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.md,
  },
  addSub: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
});
