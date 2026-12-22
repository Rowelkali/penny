import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Animated, {
  FadeInLeft,
  FadeInRight,
  FadeOutLeft,
  FadeOutRight,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useThemePalette } from '@/hooks/useThemePalette';
import { usePennyStore } from '@/store/usePennyStore';
import { SUPPORTED_CURRENCIES, getCurrencyInfo } from '@/constants/currencies';
import { WALLET_TYPES, getWalletTypeMeta } from '@/constants/wallets';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { AccountType } from '@/types/models';
import { parseAmountToMinor } from '@/utils/currency';
import { AppIcon } from '@/components/common/AppIcon';
import { AnimatedPressable, FadeSlideIn, MOTION_SPRING } from '@/components/common/Motion';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { UserAvatar } from '@/components/common/UserAvatar';
import { WalletIcon } from '@/components/common/WalletIcon';
import { WalletPresetPicker } from '@/components/wallets/WalletPresetPicker';
import { pickProfileImageFromLibrary } from '@/services/profile/avatarService';

const TOTAL_STEPS = 6;

function ProgressDot({
  active,
  completed,
  activeColor,
  inactiveColor,
}: {
  active: boolean;
  completed: boolean;
  activeColor: string;
  inactiveColor: string;
}) {
  const width = useSharedValue(active ? 24 : 8);

  useEffect(() => {
    width.value = withSpring(active ? 24 : 8, MOTION_SPRING);
  }, [active, width]);

  const animStyle = useAnimatedStyle(() => ({
    width: width.value,
  }));

  return (
    <Animated.View
      style={[
        styles.dot,
        animStyle,
        { backgroundColor: active || completed ? activeColor : inactiveColor },
      ]}
    />
  );
}

export default function OnboardingScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const categories = usePennyStore((s) => s.categories);
  const completeOnboarding = usePennyStore((s) => s.completeOnboarding);

  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [userName, setUserName] = useState('Alex');
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [currencyCode, setCurrencyCode] = useState('PHP');
  const [walletName, setWalletName] = useState('Cash Wallet');
  const [walletType, setWalletType] = useState<AccountType>('cash');
  const [walletIcon, setWalletIcon] = useState('cash-bills');
  const [walletColor, setWalletColor] = useState('#22C55E');
  const [openingBalanceText, setOpeningBalanceText] = useState('');
  const [budgetAmountText, setBudgetAmountText] = useState('');
  const [budgetCategoryId, setBudgetCategoryId] = useState('cat_food');
  const [saving, setSaving] = useState(false);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense' && !c.isArchived),
    [categories]
  );

  const selectedCurrency = getCurrencyInfo(currencyCode);

  const handleFinish = async (skipWallet = false, skipBudget = false) => {
    if (saving) return;
    setSaving(true);
    try {
      const openingMinor =
        parseAmountToMinor(openingBalanceText, { allowZero: true, allowNegative: false }) ?? 0;
      const meta = getWalletTypeMeta(walletType);

      const firstWallet = skipWallet
        ? {
            name: 'Cash Wallet',
            accountType: 'cash' as AccountType,
            openingBalanceMinor: 0,
            icon: 'cash-bills',
            color: '#22C55E',
          }
        : {
            name: walletName.trim() || 'Cash Wallet',
            accountType: walletType,
            openingBalanceMinor: openingMinor,
            icon: walletIcon || meta.defaultIcon,
            color: walletColor || meta.defaultColor,
          };

      const budgetMinor = skipBudget
        ? null
        : parseAmountToMinor(budgetAmountText, { allowZero: false, allowNegative: false });

      await completeOnboarding({
        userName: userName.trim() || 'Alex',
        avatarUri,
        currencyCode: selectedCurrency.code,
        locale: selectedCurrency.locale,
        firstWallet,
        firstBudget:
          budgetMinor && budgetMinor > 0
            ? { categoryId: budgetCategoryId, amountMinor: budgetMinor }
            : null,
      });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.replace('/(tabs)');
    } finally {
      setSaving(false);
    }
  };

  const goNext = () => {
    if (step < TOTAL_STEPS - 1) {
      setDirection(1);
      setStep((s) => s + 1);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  };

  const goBack = () => {
    if (step > 0) {
      setDirection(-1);
      setStep((s) => s - 1);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  };

  const activeDotColor = palette.isDark ? palette.primaryYellow : palette.primaryText;
  const stepEntering =
    direction > 0
      ? FadeInRight.duration(260).springify().damping(22).stiffness(240)
      : FadeInLeft.duration(260).springify().damping(22).stiffness(240);
  const stepExiting = direction > 0 ? FadeOutLeft.duration(160) : FadeOutRight.duration(160);

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Top Progress Dots */}
        <View style={styles.topBar}>
          {step > 0 ? (
            <AnimatedPressable
              scaleDown={0.9}
              onPress={goBack}
              contentStyle={[styles.backBtn, { backgroundColor: palette.secondaryBg }]}
            >
              <AppIcon name="chevron-left" size={20} color={palette.primaryText} />
            </AnimatedPressable>
          ) : (
            <View style={styles.backPlaceholder} />
          )}

          <View style={styles.dotsRow}>
            {Array.from({ length: TOTAL_STEPS }).map((_, idx) => (
              <ProgressDot
                key={idx}
                active={idx === step}
                completed={idx < step}
                activeColor={activeDotColor}
                inactiveColor={palette.divider}
              />
            ))}
          </View>

          {step >= 3 && step <= 4 ? (
            <AnimatedPressable scaleDown={0.92} onPress={goNext} hitSlop={8}>
              <Text style={[styles.skipText, { color: palette.secondaryText }]}>Skip</Text>
            </AnimatedPressable>
          ) : (
            <View style={styles.backPlaceholder} />
          )}
        </View>

        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Animated.View key={step} entering={stepEntering} exiting={stepExiting}>
          {/* Step 0: Welcome */}
          {step === 0 && (
            <View style={styles.heroCenter}>
              <Animated.View
                entering={ZoomIn.duration(340).springify().damping(15)}
                style={[
                  styles.brandCoin,
                  SHADOW.yellowGlow,
                  { backgroundColor: palette.primaryYellow },
                ]}
              >
                <Text style={[styles.brandP, { color: palette.onYellow }]}>P</Text>
              </Animated.View>
              <Text style={[styles.brandTitle, { color: palette.primaryText }]}>Penny</Text>
              <Text style={[styles.tagline, { color: palette.secondaryText }]}>
                Take control of your money. Understand your spending. Build better financial habits.
              </Text>

              <FadeSlideIn delay={90} offsetY={14} style={styles.fullWidth}>
                <View style={[styles.nameCard, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
                <Pressable
                  onPress={async () => {
                    const res = await pickProfileImageFromLibrary(avatarUri);
                    if (res.status === 'picked') setAvatarUri(res.uri);
                  }}
                  style={styles.avatarPickerRow}
                >
                  <UserAvatar
                    name={userName.trim() || 'Alex'}
                    avatarUri={avatarUri}
                    size={54}
                    editable
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.bulletTitle, { color: palette.primaryText }]}>
                      {avatarUri ? 'Profile photo added' : 'Add a profile photo'}
                    </Text>
                    <Text style={[styles.bulletDesc, { color: palette.secondaryText }]}>
                      Optional · stored only on this device
                    </Text>
                  </View>
                </Pressable>
                <Text style={[styles.label, { color: palette.secondaryText }]}>
                  What should Penny call you?
                </Text>
                <TextInput
                  value={userName}
                  onChangeText={setUserName}
                  placeholder="Alex"
                  placeholderTextColor={palette.mutedText}
                  style={[
                    styles.input,
                    { backgroundColor: palette.elevatedSurface, color: palette.primaryText },
                  ]}
                />
                </View>
              </FadeSlideIn>
            </View>
          )}

          {/* Step 1: Offline-First Privacy */}
          {step === 1 && (
            <View style={styles.sectionWrap}>
              <Animated.View
                entering={ZoomIn.duration(300).springify().damping(16)}
                style={[styles.featureBadge, { backgroundColor: palette.cardBg }]}
              >
                <AppIcon name="shield-check" size={38} color={palette.income} />
              </Animated.View>
              <Text style={[styles.title, { color: palette.primaryText }]}>
                Private by design.{'\n'}100% offline-first.
              </Text>
              <Text style={[styles.subtitle, { color: palette.secondaryText }]}>
                Your financial records live exclusively inside a local SQLite database on this device.
              </Text>

              <View style={styles.bulletList}>
                {[
                  { icon: 'lock', title: 'No account or sign-up', desc: 'Start tracking instantly without an email or password.' },
                  { icon: 'landmark', title: 'No bank linking', desc: 'All wallets and transactions are manual records you control.' },
                  { icon: 'download', title: 'Own your data', desc: 'Export CSV reports or full JSON backups whenever you like.' },
                ].map((item, idx) => (
                  <FadeSlideIn key={item.title} delay={idx * 65} offsetY={12}>
                    <View
                      style={[styles.bulletCard, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
                    >
                      <View style={[styles.bulletIcon, { backgroundColor: palette.elevatedSurface }]}>
                        <AppIcon name={item.icon} size={18} color={palette.accentText} />
                      </View>
                      <View style={styles.bulletCopy}>
                        <Text style={[styles.bulletTitle, { color: palette.primaryText }]}>{item.title}</Text>
                        <Text style={[styles.bulletDesc, { color: palette.secondaryText }]}>{item.desc}</Text>
                      </View>
                    </View>
                  </FadeSlideIn>
                ))}
              </View>
            </View>
          )}

          {/* Step 2: Currency Selection */}
          {step === 2 && (
            <View style={styles.sectionWrap}>
              <Text style={[styles.title, { color: palette.primaryText }]}>
                Choose your currency
              </Text>
              <Text style={[styles.subtitle, { color: palette.secondaryText }]}>
                Used to format amounts across Penny. Changing currency later never converts your stored records.
              </Text>

              <View style={styles.currencyGrid}>
                {SUPPORTED_CURRENCIES.map((c) => {
                  const selected = c.code === currencyCode;
                  return (
                    <AnimatedPressable
                      key={c.code}
                      scaleDown={0.97}
                      onPress={() => setCurrencyCode(c.code)}
                      contentStyle={[
                        styles.currencyCard,
                        {
                          backgroundColor: selected ? palette.primaryYellowDim : palette.cardBg,
                          borderColor: selected ? palette.primaryYellow : palette.cardBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.currencySym,
                          { color: selected ? palette.accentText : palette.primaryText },
                        ]}
                      >
                        {c.symbol}
                      </Text>
                      <View style={styles.currencyCopy}>
                        <Text style={[styles.currencyCode, { color: palette.primaryText }]}>
                          {c.code}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={[styles.currencyName, { color: palette.secondaryText }]}
                        >
                          {c.name}
                        </Text>
                      </View>
                      {selected && <AppIcon name="check" size={18} color={palette.accentText} />}
                    </AnimatedPressable>
                  );
                })}
              </View>
            </View>
          )}

          {/* Step 3: Create First Wallet */}
          {step === 3 && (
            <View style={styles.sectionWrap}>
              <Text style={[styles.title, { color: palette.primaryText }]}>
                Create your first wallet
              </Text>
              <Text style={[styles.subtitle, { color: palette.secondaryText }]}>
                Manually track cash, bank, e-wallet, or savings balances. You can add more anytime.
              </Text>

              <View style={styles.formBlock}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Wallet Name</Text>
                <TextInput
                  value={walletName}
                  onChangeText={setWalletName}
                  placeholder="Cash Wallet"
                  placeholderTextColor={palette.mutedText}
                  style={[
                    styles.input,
                    { backgroundColor: palette.elevatedSurface, color: palette.primaryText },
                  ]}
                />

                <Text style={[styles.label, { color: palette.secondaryText, marginTop: SPACING.sm }]}>
                  Account Type
                </Text>
                <View style={styles.chipWrap}>
                  {WALLET_TYPES.map((wt) => {
                    const active = walletType === wt.type;
                    return (
                      <AnimatedPressable
                        key={wt.type}
                        scaleDown={0.94}
                        onPress={() => {
                          setWalletType(wt.type);
                          setWalletIcon(wt.defaultIcon);
                          setWalletColor(wt.defaultColor);
                          setWalletName((prev) =>
                            WALLET_TYPES.some((x) => x.label === prev) || !prev.trim()
                              ? wt.label
                              : prev
                          );
                        }}
                        contentStyle={[
                          styles.typeChip,
                          {
                            backgroundColor: active ? `${wt.defaultColor}28` : palette.cardBg,
                            borderColor: active ? wt.defaultColor : palette.cardBorder,
                          },
                        ]}
                      >
                        <WalletIcon icon={wt.defaultIcon} color={wt.defaultColor} size={16} bare />
                        <Text style={[styles.typeChipText, { color: palette.primaryText }]}>
                          {wt.label}
                        </Text>
                      </AnimatedPressable>
                    );
                  })}
                </View>

                <View style={{ marginTop: SPACING.sm }}>
                  <WalletPresetPicker
                    compact
                    accountType={walletType}
                    selectedIcon={walletIcon}
                    onSelectPreset={(preset) => {
                      setWalletName(preset.name);
                      setWalletIcon(preset.icon);
                      setWalletColor(preset.color);
                    }}
                  />
                </View>

                <Text style={[styles.label, { color: palette.secondaryText, marginTop: SPACING.sm }]}>
                  Opening Balance (optional)
                </Text>
                <View style={[styles.amountInputWrap, { backgroundColor: palette.elevatedSurface }]}>
                  <Text style={[styles.symPrefix, { color: palette.accentText }]}>
                    {selectedCurrency.symbol}
                  </Text>
                  <TextInput
                    value={openingBalanceText}
                    onChangeText={setOpeningBalanceText}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    placeholderTextColor={palette.mutedText}
                    style={[styles.amountInput, { color: palette.primaryText }]}
                  />
                </View>
              </View>
            </View>
          )}

          {/* Step 4: Optional Monthly Budget */}
          {step === 4 && (
            <View style={styles.sectionWrap}>
              <Text style={[styles.title, { color: palette.primaryText }]}>
                Set a monthly budget
              </Text>
              <Text style={[styles.subtitle, { color: palette.secondaryText }]}>
                Optional — pick a category limit to track progress and get local alerts at 80% and 100%.
              </Text>

              <View style={styles.formBlock}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Category</Text>
                <View style={styles.chipWrap}>
                  {expenseCategories.slice(0, 6).map((cat) => {
                    const active = budgetCategoryId === cat.id;
                    return (
                      <AnimatedPressable
                        key={cat.id}
                        scaleDown={0.94}
                        onPress={() => setBudgetCategoryId(cat.id)}
                        contentStyle={[
                          styles.typeChip,
                          {
                            backgroundColor: active ? `${cat.color}28` : palette.cardBg,
                            borderColor: active ? cat.color : palette.cardBorder,
                          },
                        ]}
                      >
                        <AppIcon name={cat.icon} size={15} color={cat.color} />
                        <Text style={[styles.typeChipText, { color: palette.primaryText }]}>
                          {cat.name}
                        </Text>
                      </AnimatedPressable>
                    );
                  })}
                </View>

                <Text style={[styles.label, { color: palette.secondaryText, marginTop: SPACING.sm }]}>
                  Monthly Limit ({selectedCurrency.code})
                </Text>
                <View style={[styles.amountInputWrap, { backgroundColor: palette.elevatedSurface }]}>
                  <Text style={[styles.symPrefix, { color: palette.accentText }]}>
                    {selectedCurrency.symbol}
                  </Text>
                  <TextInput
                    value={budgetAmountText}
                    onChangeText={setBudgetAmountText}
                    keyboardType="decimal-pad"
                    placeholder="5000"
                    placeholderTextColor={palette.mutedText}
                    style={[styles.amountInput, { color: palette.primaryText }]}
                  />
                </View>
              </View>
            </View>
          )}

          {/* Step 5: Ready */}
          {step === 5 && (
            <View style={styles.heroCenter}>
              <Animated.View
                entering={ZoomIn.duration(340).springify().damping(14)}
                style={[styles.readyCircle, { backgroundColor: palette.incomeBg }]}
              >
                <AppIcon name="check-circle-2" size={50} color={palette.income} />
              </Animated.View>
              <Text style={[styles.title, { color: palette.primaryText, textAlign: 'center' }]}>
                You’re all set, {userName.trim() || 'Alex'}!
              </Text>
              <Text style={[styles.subtitle, { color: palette.secondaryText, textAlign: 'center' }]}>
                Your default categories are ready and your wallet is set up with no fake demo transactions.
              </Text>

              <FadeSlideIn delay={90} offsetY={14} style={styles.fullWidth}>
                <View style={[styles.summaryCard, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
                  <View style={styles.summaryRow}>
                    <Text style={[styles.summaryKey, { color: palette.secondaryText }]}>Currency</Text>
                    <Text style={[styles.summaryVal, { color: palette.primaryText }]}>
                      {selectedCurrency.symbol} {selectedCurrency.code}
                    </Text>
                  </View>
                  <View style={styles.summaryRow}>
                    <Text style={[styles.summaryKey, { color: palette.secondaryText }]}>First Wallet</Text>
                    <Text style={[styles.summaryVal, { color: palette.primaryText }]}>
                      {walletName.trim() || 'Cash Wallet'}
                    </Text>
                  </View>
                  <View style={styles.summaryRow}>
                    <Text style={[styles.summaryKey, { color: palette.secondaryText }]}>Storage</Text>
                    <Text style={[styles.summaryVal, { color: palette.income }]}>On-Device SQLite</Text>
                  </View>
                </View>
              </FadeSlideIn>
            </View>
          )}
          </Animated.View>
        </ScrollView>

        {/* Bottom CTA */}
        <View style={styles.footer}>
          {step < TOTAL_STEPS - 1 ? (
            <AnimatedPressable
              scaleDown={0.96}
              haptic="light"
              onPress={goNext}
              contentStyle={[
                styles.ctaBtn,
                SHADOW.yellowGlow,
                { backgroundColor: palette.primaryYellow },
              ]}
            >
              <Text style={[styles.ctaText, { color: palette.onYellow }]}>
                {step === 0 ? 'Get Started' : 'Continue'}
              </Text>
              <AppIcon name="arrow-right" size={18} color={palette.onYellow} strokeWidth={2.5} />
            </AnimatedPressable>
          ) : (
            <AnimatedPressable
              scaleDown={0.96}
              haptic="none"
              onPress={() => handleFinish(false, false)}
              disabled={saving}
              contentStyle={[
                styles.ctaBtn,
                SHADOW.yellowGlow,
                {
                  backgroundColor: palette.primaryYellow,
                  opacity: saving ? 0.6 : 1,
                },
              ]}
            >
              <Text style={[styles.ctaText, { color: palette.onYellow }]}>
                {saving ? 'Preparing Penny...' : 'Enter Dashboard'}
              </Text>
              <AppIcon name="arrow-right" size={18} color={palette.onYellow} strokeWidth={2.5} />
            </AnimatedPressable>
          )}
        </View>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fullWidth: { width: '100%' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backPlaceholder: {
    width: 38,
    height: 38,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  skipText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.md,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.lg,
    justifyContent: 'center',
  },
  heroCenter: {
    alignItems: 'center',
    gap: SPACING.md,
  },
  brandCoin: {
    width: 92,
    height: 92,
    borderRadius: 46,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
  },
  brandP: {
    fontFamily: FONT_FAMILY.extraBold,
    fontSize: 48,
  },
  brandTitle: {
    fontFamily: FONT_FAMILY.extraBold,
    fontSize: 38,
    letterSpacing: -1,
  },
  tagline: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.lg,
    textAlign: 'center',
    lineHeight: 26,
    maxWidth: 320,
    marginBottom: SPACING.md,
  },
  nameCard: {
    width: '100%',
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  avatarPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginBottom: 4,
  },
  sectionWrap: {
    gap: SPACING.md,
  },
  featureBadge: {
    width: 72,
    height: 72,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xs,
  },
  title: {
    fontFamily: FONT_FAMILY.extraBold,
    fontSize: 28,
    lineHeight: 35,
  },
  subtitle: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.base,
    lineHeight: 23,
  },
  bulletList: {
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  bulletCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
  },
  bulletIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bulletCopy: {
    flex: 1,
    gap: 2,
  },
  bulletTitle: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.base,
  },
  bulletDesc: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.sm,
    lineHeight: 18,
  },
  currencyGrid: {
    gap: SPACING.xs,
    marginTop: SPACING.xs,
  },
  currencyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    borderRadius: RADIUS.lg,
    borderWidth: 1.2,
  },
  currencySym: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 22,
    width: 34,
    textAlign: 'center',
  },
  currencyCopy: {
    flex: 1,
  },
  currencyCode: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
  },
  currencyName: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
  formBlock: {
    gap: SPACING.xs,
    marginTop: SPACING.sm,
  },
  label: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.sm,
  },
  input: {
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.base,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  typeChipText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.sm,
  },
  amountInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    gap: 8,
  },
  symPrefix: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 24,
  },
  amountInput: {
    flex: 1,
    fontFamily: FONT_FAMILY.bold,
    fontSize: 24,
    fontVariant: ['tabular-nums'],
    paddingVertical: 4,
  },
  readyCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xs,
  },
  summaryCard: {
    width: '100%',
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
    marginTop: SPACING.md,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryKey: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.md,
  },
  summaryVal: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
  footer: {
    paddingHorizontal: SPACING.xl,
    paddingBottom: SPACING.lg,
    paddingTop: SPACING.xs,
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: RADIUS.pill,
  },
  ctaText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
  },
});
