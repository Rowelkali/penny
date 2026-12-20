import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  BANK_PRESETS,
  CASH_PRESETS,
  EWALLET_PRESETS,
  type PresetRegion,
  type WalletPreset,
} from '@/constants/wallets';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/theme';
import type { AccountType } from '@/types/models';
import { AppIcon } from '@/components/common/AppIcon';
import { WalletIcon } from '@/components/common/WalletIcon';

interface WalletPresetPickerProps {
  accountType: AccountType;
  selectedIcon: string;
  onSelectPreset: (preset: WalletPreset) => void;
  compact?: boolean;
}

type RegionFilter = 'ALL' | PresetRegion;

export function WalletPresetPicker({
  accountType,
  selectedIcon,
  onSelectPreset,
  compact = false,
}: WalletPresetPickerProps) {
  const palette = useThemePalette();
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState<RegionFilter>('ALL');

  const baseList = useMemo(() => {
    if (accountType === 'ewallet') return EWALLET_PRESETS;
    if (accountType === 'bank' || accountType === 'savings') return BANK_PRESETS;
    if (accountType === 'cash') return CASH_PRESETS;
    return [];
  }, [accountType]);

  const showSearchAndRegion = accountType === 'bank' || accountType === 'ewallet' || accountType === 'savings';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseList.filter((item) => {
      if (showSearchAndRegion && region !== 'ALL' && item.region !== region) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.shortCode.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [baseList, region, search, showSearchAndRegion]);

  if (baseList.length === 0) return null;

  const title =
    accountType === 'ewallet'
      ? 'Choose an E-Wallet'
      : accountType === 'cash'
        ? 'Cash Wallet Styles'
        : 'Choose a Bank';

  const placeholder =
    accountType === 'ewallet'
      ? 'Search e-wallets (GCash, Maya, PayPal...)'
      : 'Search banks (BDO, BPI, SeaBank, HSBC...)';

  // Compact horizontal row for Onboarding Step 3
  if (compact) {
    return (
      <View style={styles.wrap}>
        <Text style={[styles.label, { color: palette.secondaryText }]}>{title}</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.compactRow}
        >
          {baseList.map((preset) => {
            const active = selectedIcon === preset.icon;
            return (
              <Pressable
                key={preset.id}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  onSelectPreset(preset);
                }}
                style={[
                  styles.compactChip,
                  {
                    backgroundColor: active ? `${preset.color}22` : palette.cardBg,
                    borderColor: active ? preset.color : palette.cardBorder,
                  },
                ]}
              >
                <WalletIcon icon={preset.icon} color={preset.color} containerSize={26} />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.compactName,
                    {
                      color: palette.primaryText,
                      fontFamily: active ? FONT_FAMILY.bold : FONT_FAMILY.medium,
                    },
                  ]}
                >
                  {preset.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: palette.secondaryText }]}>{title}</Text>

      {showSearchAndRegion && (
        <>
          <View
            style={[
              styles.searchBox,
              { backgroundColor: palette.elevatedSurface, borderColor: palette.cardBorder },
            ]}
          >
            <AppIcon name="search" size={15} color={palette.secondaryText} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={placeholder}
              placeholderTextColor={palette.mutedText}
              style={[styles.searchInput, { color: palette.primaryText }]}
            />
            {search.length > 0 && (
              <Pressable onPress={() => setSearch('')} hitSlop={8}>
                <AppIcon name="x" size={14} color={palette.secondaryText} />
              </Pressable>
            )}
          </View>

          <View style={styles.regionRow}>
            {([
              { key: 'ALL', label: 'All' },
              { key: 'PH', label: 'Philippines' },
              { key: 'Global', label: 'Global' },
            ] as const).map((tab) => {
              const active = region === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => setRegion(tab.key)}
                  style={[
                    styles.regionPill,
                    {
                      backgroundColor: active ? palette.primaryYellow : palette.cardBg,
                      borderColor: active ? palette.primaryYellow : palette.cardBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.regionText,
                      { color: active ? palette.onYellow : palette.secondaryText },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}

      {filtered.length === 0 ? (
        <Text style={[styles.emptyHint, { color: palette.mutedText }]}>
          No matching preset found — enter a custom name above.
        </Text>
      ) : (
        <View style={styles.grid}>
          {filtered.map((preset) => {
            const active = selectedIcon === preset.icon;
            return (
              <Pressable
                key={preset.id}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  onSelectPreset(preset);
                }}
                style={({ pressed }) => [
                  styles.presetCard,
                  {
                    backgroundColor: active ? `${preset.color}20` : palette.cardBg,
                    borderColor: active ? preset.color : palette.cardBorder,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <WalletIcon icon={preset.icon} color={preset.color} containerSize={32} />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.presetName,
                    {
                      color: palette.primaryText,
                      fontFamily: active ? FONT_FAMILY.bold : FONT_FAMILY.medium,
                    },
                  ]}
                >
                  {preset.name}
                </Text>
                {active && <AppIcon name="check" size={14} color={palette.accentText} />}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  label: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.sm,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    height: 40,
  },
  searchInput: {
    flex: 1,
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.sm,
    paddingVertical: 0,
  },
  regionRow: {
    flexDirection: 'row',
    gap: 6,
  },
  regionPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  regionText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetCard: {
    width: '48.6%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: RADIUS.md,
    borderWidth: 1.2,
  },
  presetName: {
    flex: 1,
    fontSize: FONT_SIZE.xs,
  },
  compactRow: {
    gap: 8,
    paddingVertical: 2,
  },
  compactChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    borderWidth: 1.2,
  },
  compactName: {
    fontSize: FONT_SIZE.xs,
  },
  emptyHint: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
    textAlign: 'center',
    paddingVertical: SPACING.sm,
  },
});
