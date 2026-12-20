import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';
import { getBrandLogoSource } from '@/constants/brandLogos';
import { getWalletPresetByIcon } from '@/constants/wallets';
import { FONT_FAMILY } from '@/theme';
import { AppIcon } from './AppIcon';

interface WalletIconProps {
  icon: string;
  color: string;
  size?: number;
  containerSize?: number;
  bare?: boolean;
  rounded?: 'squircle' | 'circle';
}

/**
 * Custom crisp multi-layer SVG stacked bills & coin icon for Cash wallets.
 */
function CashBillsGlyph({ color, size }: { color: string; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 28 28" fill="none">
      {/* Tilted back banknote for stacked-bill depth */}
      <Rect
        x="3.5"
        y="4.5"
        width="18.5"
        height="11.5"
        rx="2.6"
        transform="rotate(-9 12.75 10.25)"
        fill={color}
        fillOpacity={0.28}
        stroke={color}
        strokeOpacity={0.55}
        strokeWidth="1.2"
      />
      {/* Main front banknote */}
      <Rect
        x="4"
        y="9.5"
        width="20"
        height="12.5"
        rx="2.8"
        fill={color}
        fillOpacity={0.22}
        stroke={color}
        strokeWidth="1.75"
      />
      {/* Inner corner detail accents */}
      <Circle cx="7.4" cy="15.75" r="1.05" fill={color} fillOpacity={0.75} />
      <Circle cx="20.6" cy="15.75" r="1.05" fill={color} fillOpacity={0.75} />
      {/* Center coin emblem */}
      <Circle
        cx="14"
        cy="15.75"
        r="3.6"
        fill={color}
        fillOpacity={0.32}
        stroke={color}
        strokeWidth="1.5"
      />
      {/* Minimal currency mark inside coin */}
      <Line
        x1="14"
        y1="13.9"
        x2="14"
        y2="17.6"
        stroke={color}
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function WalletIcon({
  icon,
  color,
  size,
  containerSize = 36,
  bare = false,
  rounded = 'squircle',
}: WalletIconProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [icon]);

  const glyphSize = size ?? Math.round(containerSize * 0.58);
  const preset = icon.startsWith('preset:') ? getWalletPresetByIcon(icon) : undefined;

  // Exact official Bank / E-Wallet logo (bundled offline in assets/logos/)
  if (preset) {
    const badgeSize = bare ? Math.max(20, size ?? 22) : containerSize;
    const isCircle = rounded === 'circle';
    const cornerRadius = isCircle ? Math.round(badgeSize / 2) : Math.round(badgeSize * 0.26);
    const logoSource = getBrandLogoSource(preset.id);

    if (logoSource && !imgError) {
      return (
        <View
          style={[
            styles.logoFrame,
            {
              width: badgeSize,
              height: badgeSize,
              borderRadius: cornerRadius,
              backgroundColor: preset.color,
              borderWidth: isCircle ? 1.5 : 0.8,
              borderColor: isCircle ? 'rgba(255, 255, 255, 0.28)' : 'rgba(255, 255, 255, 0.14)',
            },
          ]}
        >
          <Image
            source={logoSource}
            onError={() => setImgError(true)}
            resizeMode="cover"
            style={{
              width: badgeSize,
              height: badgeSize,
              borderRadius: cornerRadius,
            }}
          />
        </View>
      );
    }

    // Fallback monogram badge if image ever fails to load
    const len = preset.shortCode.length;
    const fontSize =
      len === 1
        ? Math.round(badgeSize * 0.48)
        : len === 2
          ? Math.round(badgeSize * 0.36)
          : len === 3
            ? Math.round(badgeSize * 0.27)
            : Math.round(badgeSize * 0.225);

    return (
      <View
        style={[
          styles.presetBadge,
          {
            width: badgeSize,
            height: badgeSize,
            borderRadius: isCircle ? Math.round(badgeSize / 2) : Math.round(badgeSize * 0.32),
            backgroundColor: preset.color,
            borderWidth: isCircle ? 1.5 : 1,
            borderColor: isCircle ? 'rgba(255, 255, 255, 0.28)' : 'rgba(255, 255, 255, 0.22)',
          },
        ]}
      >
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          style={[
            styles.presetCode,
            {
              color: preset.textColor ?? '#FFFFFF',
              fontSize,
            },
          ]}
        >
          {preset.shortCode}
        </Text>
      </View>
    );
  }

  // Upgraded Cash Bills icon (also auto-upgrades legacy 'banknote' wallets)
  const isCash = icon === 'cash-bills' || icon === 'banknote';
  if (bare) {
    return isCash ? (
      <CashBillsGlyph color={color} size={size ?? 20} />
    ) : (
      <AppIcon name={icon} size={size ?? 18} color={color} />
    );
  }

  return (
    <View
      style={[
        styles.container,
        {
          width: containerSize,
          height: containerSize,
          borderRadius: containerSize / 2,
          backgroundColor: `${color}24`,
        },
      ]}
    >
      {isCash ? (
        <CashBillsGlyph color={color} size={Math.round(containerSize * 0.68)} />
      ) : (
        <AppIcon name={icon} size={glyphSize} color={color} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoFrame: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 0.8,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  presetBadge: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    paddingHorizontal: 2,
  },
  presetCode: {
    fontFamily: FONT_FAMILY.extraBold,
    letterSpacing: -0.3,
    includeFontPadding: false,
    textAlign: 'center',
  },
});
