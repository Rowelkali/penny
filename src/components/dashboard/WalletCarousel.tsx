import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useThemePalette } from '@/hooks/useThemePalette';
import { getWalletTypeMeta } from '@/constants/wallets';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/theme';
import type { WalletWithBalance } from '@/types/models';
import { formatCurrency } from '@/utils/currency';
import { AppIcon } from '@/components/common/AppIcon';
import { WalletIcon } from '@/components/common/WalletIcon';

const SIDE_PADDING = SPACING.lg;
const CARD_HEIGHT = 178;

function deriveCardLastFour(id: string): string {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = Math.abs(hash) % 10000;
  return String(num).padStart(4, '0');
}

function getCardBadgeLabel(accountType: WalletWithBalance['accountType']): string {
  switch (accountType) {
    case 'bank':
      return 'BANK CARD';
    case 'ewallet':
      return 'E-WALLET';
    case 'savings':
      return 'SAVINGS';
    case 'cash':
      return 'CASH';
    default:
      return getWalletTypeMeta(accountType).label.toUpperCase();
  }
}

function EmvChipSvg({ accountType }: { accountType: WalletWithBalance['accountType'] }) {
  if (accountType === 'cash') {
    return (
      <View style={styles.cashChipBadge}>
        <AppIcon name="banknote" size={14} color="rgba(255,255,255,0.92)" strokeWidth={2.2} />
      </View>
    );
  }

  if (accountType === 'ewallet') {
    return (
      <View style={styles.ewalletChipBadge}>
        <AppIcon name="smartphone" size={13} color="rgba(255,255,255,0.94)" strokeWidth={2.2} />
      </View>
    );
  }

  return (
    <Svg width={36} height={26} viewBox="0 0 36 26">
      <Defs>
        <LinearGradient id="emvGold" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#F8E7A1" />
          <Stop offset="50%" stopColor="#D9B45A" />
          <Stop offset="100%" stopColor="#B88E34" />
        </LinearGradient>
      </Defs>
      <Rect
        x="0.5"
        y="0.5"
        width="35"
        height="25"
        rx="5"
        fill="url(#emvGold)"
        stroke="rgba(255,255,255,0.35)"
        strokeWidth="1"
      />
      <Path
        d="M12 0.5V25.5 M24 0.5V25.5 M0.5 9H12 M24 9H35.5 M0.5 17H12 M24 17H35.5 M12 13H24"
        stroke="rgba(85,58,10,0.45)"
        strokeWidth="1"
        fill="none"
      />
    </Svg>
  );
}

function ContactlessWavesSvg() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path
        d="M8.5 15.5a5 5 0 0 0 0-7"
        stroke="rgba(255,255,255,0.75)"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <Path
        d="M12 18a8.5 8.5 0 0 0 0-12"
        stroke="rgba(255,255,255,0.75)"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <Path
        d="M15.5 20.5a12 12 0 0 0 0-17"
        stroke="rgba(255,255,255,0.68)"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </Svg>
  );
}

interface CardGradientColors {
  start: string;
  mid: string;
  end: string;
  borderGlow: string;
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function toHex(r: number, g: number, b: number): string {
  const hr = clampByte(r).toString(16).padStart(2, '0');
  const hg = clampByte(g).toString(16).padStart(2, '0');
  const hb = clampByte(b).toString(16).padStart(2, '0');
  return `#${hr}${hg}${hb}`;
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  ratioB: number
): [number, number, number] {
  const ratioA = 1 - ratioB;
  return [
    a[0] * ratioA + b[0] * ratioB,
    a[1] * ratioA + b[1] * ratioB,
    a[2] * ratioA + b[2] * ratioB,
  ];
}

function parseHexColor(hexColor: string): [number, number, number] {
  const cleaned = hexColor.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return [
      parseInt(cleaned.slice(0, 2), 16),
      parseInt(cleaned.slice(2, 4), 16),
      parseInt(cleaned.slice(4, 6), 16),
    ];
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return [
      parseInt((cleaned[0] ?? '2') + (cleaned[0] ?? '2'), 16),
      parseInt((cleaned[1] ?? '8') + (cleaned[1] ?? '8'), 16),
      parseInt((cleaned[2] ?? 'a') + (cleaned[2] ?? 'a'), 16),
    ];
  }
  // Fallback #28A7E0
  return [40, 167, 224];
}

/**
 * Pure color helper turning any bank/e-wallet brand hex into a rich,
 * high-contrast 3-stop gradient suitable for white foreground typography.
 */
function deriveCardGradient(hexColor: string): CardGradientColors {
  const base = parseHexColor(hexColor);
  const luminance = (0.299 * base[0] + 0.587 * base[1] + 0.114 * base[2]) / 255;

  // Slightly darken overly bright colors (e.g., bright yellow/lime) for crisp white text contrast.
  const startRgb: [number, number, number] =
    luminance > 0.62 ? mixRgb(base, [18, 30, 56], 0.34) : base;

  const midRgb = mixRgb([startRgb[0] * 0.72, startRgb[1] * 0.72, startRgb[2] * 0.72], [16, 32, 63], 0.25);
  const endRgb = mixRgb(startRgb, [11, 21, 43], 0.62);
  const glowRgb = mixRgb(base, [220, 245, 255], 0.42);

  return {
    start: toHex(startRgb[0], startRgb[1], startRgb[2]),
    mid: toHex(midRgb[0], midRgb[1], midRgb[2]),
    end: toHex(endRgb[0], endRgb[1], endRgb[2]),
    borderGlow: toHex(glowRgb[0], glowRgb[1], glowRgb[2]),
  };
}

interface WalletCarouselProps {
  wallets: WalletWithBalance[];
  currencyCode: string;
  locale: string;
  onPressWallet: (wallet: WalletWithBalance) => void;
  onPressAddWallet: () => void;
}

interface CoverflowCardWrapperProps {
  children: React.ReactNode;
  index: number;
  cardWidth: number;
  slotWidth: number;
  scrollX: SharedValue<number>;
}

function CoverflowCardWrapper({
  children,
  index,
  cardWidth,
  slotWidth,
  scrollX,
}: CoverflowCardWrapperProps) {
  const animatedStyle = useAnimatedStyle(() => {
    const distance = slotWidth > 0 ? (scrollX.value - index * slotWidth) / slotWidth : 0;
    const scale = interpolate(distance, [-2, -1, 0, 1, 2], [0.78, 0.88, 1, 0.88, 0.78], Extrapolation.CLAMP);
    const translateX = interpolate(distance, [-2, -1, 0, 1, 2], [30, 14, 0, -14, -30], Extrapolation.CLAMP);
    const opacity = interpolate(distance, [-2, -1, 0, 1, 2], [0.55, 0.86, 1, 0.86, 0.55], Extrapolation.CLAMP);
    const zIndex = Math.round(20 - Math.min(Math.abs(distance), 3) * 5);

    return {
      transform: [{ translateX }, { scale }],
      opacity,
      zIndex,
    };
  }, [index, slotWidth]);

  return (
    <Animated.View style={[styles.cardSlot, { width: cardWidth }, animatedStyle]}>
      {children}
    </Animated.View>
  );
}

interface ActiveGlowOverlayProps {
  index: number;
  slotWidth: number;
  scrollX: SharedValue<number>;
  borderColor: string;
}

function ActiveGlowOverlay({
  index,
  slotWidth,
  scrollX,
  borderColor,
}: ActiveGlowOverlayProps) {
  const animatedStyle = useAnimatedStyle(() => {
    const distance = slotWidth > 0 ? Math.abs(scrollX.value - index * slotWidth) / slotWidth : 0;
    const opacity = interpolate(distance, [0, 0.5], [1, 0.15], Extrapolation.CLAMP);
    return { opacity };
  }, [index, slotWidth]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        styles.activeBorderOverlay,
        {
          borderColor,
          shadowColor: borderColor,
        },
        animatedStyle,
      ]}
    />
  );
}

interface ActiveCheckBadgeProps {
  index: number;
  slotWidth: number;
  scrollX: SharedValue<number>;
}

function ActiveCheckBadge({ index, slotWidth, scrollX }: ActiveCheckBadgeProps) {
  const animatedStyle = useAnimatedStyle(() => {
    const distance = slotWidth > 0 ? Math.abs(scrollX.value - index * slotWidth) / slotWidth : 0;
    const opacity = interpolate(distance, [0, 0.45], [1, 0], Extrapolation.CLAMP);
    const scale = interpolate(distance, [0, 0.45], [1, 0.6], Extrapolation.CLAMP);
    return {
      opacity,
      transform: [{ scale }],
    };
  }, [index, slotWidth]);

  return (
    <Animated.View pointerEvents="none" style={[styles.checkBadge, animatedStyle]}>
      <AppIcon name="check" size={14} color="#FFFFFF" strokeWidth={3} />
    </Animated.View>
  );
}

interface PaginationDotProps {
  index: number;
  slotWidth: number;
  scrollX: SharedValue<number>;
  activeColor: string;
  inactiveColor: string;
  onPress: () => void;
}

function PaginationDot({
  index,
  slotWidth,
  scrollX,
  activeColor,
  inactiveColor,
  onPress,
}: PaginationDotProps) {
  const animatedStyle = useAnimatedStyle(() => {
    const distance = slotWidth > 0 ? Math.abs(scrollX.value - index * slotWidth) / slotWidth : 0;
    const size = interpolate(distance, [0, 1], [8.5, 7], Extrapolation.CLAMP);
    const opacity = interpolate(distance, [0, 1], [1, 0.3], Extrapolation.CLAMP);
    return {
      width: size,
      height: size,
      borderRadius: size / 2,
      opacity,
    };
  }, [index, slotWidth]);

  const activeFillStyle = useAnimatedStyle(() => {
    const distance = slotWidth > 0 ? Math.abs(scrollX.value - index * slotWidth) / slotWidth : 0;
    const opacity = interpolate(distance, [0, 0.5], [1, 0], Extrapolation.CLAMP);
    return { opacity };
  }, [index, slotWidth]);

  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`Go to wallet card ${index + 1}`}
      style={styles.dotHit}
    >
      <Animated.View
        style={[
          styles.dotBase,
          { backgroundColor: inactiveColor },
          animatedStyle,
        ]}
      >
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.dotFill,
            { backgroundColor: activeColor },
            activeFillStyle,
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}

export function WalletCarousel({
  wallets,
  currencyCode,
  locale,
  onPressWallet,
  onPressAddWallet,
}: WalletCarouselProps) {
  const palette = useThemePalette();
  const { width: screenWidth } = useWindowDimensions();
  const scrollRef = useRef<Animated.ScrollView>(null);

  const hasWallets = wallets.length >= 1;
  const totalItems = wallets.length + 1;
  const initialIndex = wallets.length >= 3 ? 1 : 0;

  const cardWidth = useMemo(
    () => Math.min(Math.max(Math.round(screenWidth * 0.74), 266), 312),
    [screenWidth]
  );
  const slotWidth = cardWidth;
  const sideInset = useMemo(
    () => Math.max(SIDE_PADDING, Math.round((screenWidth - cardWidth) / 2)),
    [cardWidth, screenWidth]
  );

  const scrollX = useSharedValue(initialIndex * slotWidth);
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const didAutoCenterRef = useRef(false);
  const prevWalletCountRef = useRef(wallets.length);

  const scrollToIndex = useCallback(
    (index: number, animated = true) => {
      const clamped = Math.max(0, Math.min(totalItems - 1, index));
      scrollRef.current?.scrollTo({
        x: clamped * slotWidth,
        y: 0,
        animated,
      });
      setActiveIndex(clamped);
    },
    [slotWidth, totalItems]
  );

  // Center on the middle card (index 1) on initial mount when user has 3+ wallets,
  // or when wallets transition from empty -> 3+.
  useEffect(() => {
    const transitionedToThreePlus = prevWalletCountRef.current < 3 && wallets.length >= 3;
    prevWalletCountRef.current = wallets.length;

    if (!hasWallets) {
      didAutoCenterRef.current = false;
      return;
    }

    if (!didAutoCenterRef.current || transitionedToThreePlus) {
      const target = wallets.length >= 3 ? 1 : 0;
      didAutoCenterRef.current = true;
      scrollX.value = target * slotWidth;
      setActiveIndex(target);
      const raf = requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({
          x: target * slotWidth,
          y: 0,
          animated: false,
        });
      });
      return () => cancelAnimationFrame(raf);
    }

    if (activeIndex > totalItems - 1) {
      scrollToIndex(totalItems - 1, false);
    }
  }, [activeIndex, hasWallets, scrollToIndex, scrollX, slotWidth, totalItems, wallets.length]);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x;
    },
  });

  const syncActiveIndex = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (slotWidth <= 0) return;
      const offsetX = event.nativeEvent.contentOffset.x;
      const next = Math.max(0, Math.min(totalItems - 1, Math.round(offsetX / slotWidth)));
      setActiveIndex(next);
    },
    [slotWidth, totalItems]
  );

  const activeDotColor = palette.isDark ? palette.primaryYellow : palette.primaryText;
  const inactiveDotColor = palette.isDark ? 'rgba(165, 176, 200, 0.9)' : 'rgba(17, 26, 46, 0.65)';

  return (
    <View style={styles.sectionWrap}>
      {/* Subtle rounded section backdrop sitting behind header & upper carousel */}
      <View
        pointerEvents="none"
        style={[
          styles.sectionBackdrop,
          {
            backgroundColor: palette.isDark
              ? 'rgba(23, 34, 58, 0.72)'
              : palette.secondaryBg,
            borderColor: palette.cardBorder,
          },
        ]}
      />

      {/* Section header matching reference */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View style={[styles.walletIconBadge, { backgroundColor: palette.incomeBg }]}>
            <AppIcon name="wallet" size={17} color={palette.income} strokeWidth={2.2} />
          </View>
          <Text style={[styles.sectionTitle, { color: palette.primaryText }]}>
            My Wallets
          </Text>
        </View>

        <Pressable
          onPress={onPressAddWallet}
          style={styles.seeAllBtn}
          hitSlop={8}
        >
          <Text style={[styles.seeAllText, { color: palette.accentText }]}>See All</Text>
          <AppIcon name="chevron-right" size={15} color={palette.accentText} />
        </Pressable>
      </View>

      {!hasWallets ? (
        <View style={styles.emptyWrap}>
          <Pressable
            onPress={onPressAddWallet}
            style={({ pressed }) => [
              styles.emptyAddCard,
              {
                backgroundColor: palette.cardBgMuted,
                borderColor: palette.divider,
                opacity: pressed ? 0.84 : 1,
              },
            ]}
          >
            <View style={[styles.addIcon, { backgroundColor: palette.elevatedSurface }]}>
              <AppIcon name="plus" size={22} color={palette.accentText} />
            </View>
            <Text style={[styles.addLabel, { color: palette.primaryText }]}>
              Add Bank or E-Wallet
            </Text>
            <Text style={[styles.addSub, { color: palette.secondaryText }]}>
              Track cash, banks, and e-wallets offline
            </Text>
          </Pressable>
        </View>
      ) : (
        <>
          <Animated.ScrollView
            ref={scrollRef}
            horizontal
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            disableIntervalMomentum
            snapToInterval={slotWidth}
            snapToAlignment="start"
            scrollEventThrottle={16}
            onScroll={scrollHandler}
            onMomentumScrollEnd={syncActiveIndex}
            onScrollEndDrag={syncActiveIndex}
            contentContainerStyle={{
              paddingHorizontal: sideInset,
              paddingVertical: 10,
            }}
          >
            {wallets.map((wallet, index) => {
              const gradient = deriveCardGradient(wallet.color);
              const gradId = `wallet-grad-${wallet.id.replace(/[^a-zA-Z0-9_-]/g, '')}-${index}`;
              const lastFour = deriveCardLastFour(wallet.id);
              const badgeLabel = getCardBadgeLabel(wallet.accountType);
              const cardShadowColor = palette.isDark
                ? gradient.borderGlow
                : 'rgba(17, 26, 46, 0.34)';

              return (
                <CoverflowCardWrapper
                  key={wallet.id}
                  index={index}
                  cardWidth={cardWidth}
                  slotWidth={slotWidth}
                  scrollX={scrollX}
                >
                  <Pressable
                    onPress={() => {
                      if (index === activeIndex) {
                        onPressWallet(wallet);
                      } else {
                        scrollToIndex(index, true);
                      }
                    }}
                    style={({ pressed }) => [
                      styles.cardShadow,
                      {
                        width: cardWidth,
                        height: CARD_HEIGHT,
                        shadowColor: cardShadowColor,
                        shadowOpacity: palette.isDark ? 0.36 : 0.24,
                        opacity: pressed ? 0.94 : 1,
                      },
                    ]}
                  >
                    <View style={styles.cardClip}>
                      {/* Realistic credit-card gradient background + gloss + decorative curves */}
                      <Svg
                        style={StyleSheet.absoluteFill}
                        viewBox="0 0 300 184"
                        preserveAspectRatio="none"
                      >
                        <Defs>
                          <LinearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                            <Stop offset="0%" stopColor={gradient.start} />
                            <Stop offset="55%" stopColor={gradient.mid} />
                            <Stop offset="100%" stopColor={gradient.end} />
                          </LinearGradient>
                        </Defs>
                        <Rect width="300" height="184" fill={`url(#${gradId})`} />
                        <Path
                          d="M0 0 L190 0 L95 184 L0 184 Z"
                          fill="rgba(255,255,255,0.05)"
                        />
                        <Circle cx="268" cy="24" r="78" fill="rgba(255,255,255,0.08)" />
                        <Circle cx="256" cy="166" r="52" fill="rgba(255,255,255,0.05)" />
                        <Path
                          d="M0 132 Q 95 92, 185 128 T 300 98 L 300 184 L 0 184 Z"
                          fill="rgba(255,255,255,0.06)"
                        />
                      </Svg>

                      {/* Credit-card foreground layout */}
                      <View style={styles.cardContent}>
                        {/* Top row: Brand logo + name on left, contactless NFC icon on right */}
                        <View style={styles.topRow}>
                          <View style={styles.brandLeft}>
                            <WalletIcon
                              icon={wallet.icon}
                              color="#FFFFFF"
                              containerSize={38}
                              rounded="circle"
                            />
                            <Text numberOfLines={1} style={styles.walletName}>
                              {wallet.name}
                            </Text>
                          </View>
                          <View style={styles.topRightIcons}>
                            <ContactlessWavesSvg />
                          </View>
                        </View>

                        {/* Middle row: EMV chip + balance */}
                        <View style={styles.middleRow}>
                          <EmvChipSvg accountType={wallet.accountType} />
                          <View style={styles.balanceWrap}>
                            <Text style={styles.balanceCaption}>CURRENT BALANCE</Text>
                            <Text
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              minimumFontScale={0.58}
                              style={styles.balance}
                            >
                              {formatCurrency(wallet.balanceMinor, currencyCode, locale)}
                            </Text>
                          </View>
                        </View>

                        {/* Bottom footer: masked number + card type pill */}
                        <View style={styles.footerRow}>
                          <Text numberOfLines={1} style={styles.cardDigits}>
                            {wallet.accountType === 'cash'
                              ? 'OFFLINE CASH WALLET'
                              : `•••• •••• •••• ${lastFour}`}
                          </Text>
                          <View style={styles.cardTypePill}>
                            <Text numberOfLines={1} style={styles.cardTypePillText}>
                              {badgeLabel}
                            </Text>
                          </View>
                        </View>
                      </View>
                    </View>

                    {/* Luminous active border glow */}
                    <ActiveGlowOverlay
                      index={index}
                      slotWidth={slotWidth}
                      scrollX={scrollX}
                      borderColor={gradient.borderGlow}
                    />

                    {/* Active green checkmark badge */}
                    <ActiveCheckBadge
                      index={index}
                      slotWidth={slotWidth}
                      scrollX={scrollX}
                    />
                  </Pressable>
                </CoverflowCardWrapper>
              );
            })}

            {/* Trailing Add Wallet card */}
            <CoverflowCardWrapper
              index={totalItems - 1}
              cardWidth={cardWidth}
              slotWidth={slotWidth}
              scrollX={scrollX}
            >
              <Pressable
                onPress={onPressAddWallet}
                style={({ pressed }) => [
                  styles.addCard,
                  {
                    width: cardWidth,
                    height: CARD_HEIGHT,
                    backgroundColor: palette.cardBgMuted,
                    borderColor: palette.divider,
                    opacity: pressed ? 0.84 : 1,
                  },
                ]}
              >
                <View style={[styles.addIcon, { backgroundColor: palette.elevatedSurface }]}>
                  <AppIcon name="plus" size={22} color={palette.accentText} />
                </View>
                <Text style={[styles.addLabel, { color: palette.primaryText }]}>
                  Add Wallet
                </Text>
                <Text style={[styles.addSub, { color: palette.secondaryText }]}>
                  Bank or E-Wallet
                </Text>
              </Pressable>
            </CoverflowCardWrapper>
          </Animated.ScrollView>

          {/* Centered pagination dots */}
          <View style={styles.dotsRow}>
            {Array.from({ length: totalItems }, (_, i) => (
              <PaginationDot
                key={`wallet-dot-${i}`}
                index={i}
                slotWidth={slotWidth}
                scrollX={scrollX}
                activeColor={activeDotColor}
                inactiveColor={inactiveDotColor}
                onPress={() => scrollToIndex(i, true)}
              />
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionWrap: {
    position: 'relative',
    paddingBottom: 4,
  },
  sectionBackdrop: {
    position: 'absolute',
    top: 0,
    left: SIDE_PADDING,
    right: SIDE_PADDING,
    bottom: 24,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SIDE_PADDING + SPACING.sm,
    paddingTop: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  walletIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  seeAllText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.sm,
  },
  cardSlot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardShadow: {
    borderRadius: RADIUS.xl,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.32,
    shadowRadius: 16,
    elevation: 8,
  },
  cardClip: {
    flex: 1,
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
  },
  cardContent: {
    flex: 1,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: SPACING.md,
    justifyContent: 'space-between',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingRight: 26,
  },
  brandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  topRightIcons: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletName: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base + 1,
    color: '#FFFFFF',
    flexShrink: 1,
  },
  middleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cashChipBadge: {
    width: 34,
    height: 26,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ewalletChipBadge: {
    width: 34,
    height: 26,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  balanceWrap: {
    flex: 1,
    gap: 1,
  },
  balanceCaption: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 9,
    letterSpacing: 0.9,
    color: 'rgba(255, 255, 255, 0.7)',
  },
  balance: {
    fontFamily: FONT_FAMILY.extraBold,
    fontSize: 25,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
    textAlign: 'left',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardDigits: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 11,
    letterSpacing: 1.1,
    color: 'rgba(255, 255, 255, 0.8)',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  cardTypePill: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    borderRadius: RADIUS.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  cardTypePillText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 9,
    letterSpacing: 0.6,
    color: '#FFFFFF',
  },
  activeBorderOverlay: {
    borderRadius: RADIUS.xl,
    borderWidth: 1.6,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.55,
    shadowRadius: 10,
  },
  checkBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#22C55E',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.5)',
  },
  addCard: {
    borderRadius: RADIUS.xl,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    padding: SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  emptyWrap: {
    paddingHorizontal: SIDE_PADDING + SPACING.sm,
    paddingTop: 4,
    paddingBottom: SPACING.md,
  },
  emptyAddCard: {
    height: CARD_HEIGHT,
    borderRadius: RADIUS.xl,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    padding: SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  addLabel: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
    textAlign: 'center',
  },
  addSub: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
    textAlign: 'center',
  },
  dotsRow: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  dotHit: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 12,
    height: 12,
  },
  dotBase: {
    overflow: 'hidden',
  },
  dotFill: {
    borderRadius: 99,
  },
});
