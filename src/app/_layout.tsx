import React, { useEffect, useState } from 'react';
import {
  AppState,
  Platform,
  Pressable,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { authenticateWithBiometrics } from '@/services/security/biometricService';
import { verifyPinPasscode } from '@/services/security/pinService';
import { configureNotificationsHandler } from '@/services/notifications/notificationService';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import { AppIcon } from '@/components/common/AppIcon';
import { ErrorBanner, LoadingState } from '@/components/common/FeedbackStates';
import { ToastHost } from '@/components/common/ToastHost';
import { PinPad } from '@/components/security/PinPad';

SplashScreen.preventAutoHideAsync().catch(() => {});

function AppLockGate({
  biometricEnabled,
  pinEnabled,
  onUnlock,
}: {
  biometricEnabled: boolean;
  pinEnabled: boolean;
  onUnlock: () => void;
}) {
  const palette = useThemePalette();
  const [failed, setFailed] = useState(false);
  const [showPin, setShowPin] = useState(!biometricEnabled && pinEnabled);
  const [pinError, setPinError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const triggerAuth = async () => {
    setFailed(false);
    const ok = await authenticateWithBiometrics('Unlock Penny to view your finances');
    if (ok) {
      onUnlock();
    } else {
      setFailed(true);
      if (pinEnabled) setShowPin(true);
    }
  };

  useEffect(() => {
    if (biometricEnabled) {
      void triggerAuth();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (showPin && pinEnabled) {
    return (
      <View style={[styles.lockOverlay, { backgroundColor: palette.primaryBg }]}>
        <PinPad
          title="Enter Passcode"
          subtitle="Enter your 4-digit Penny PIN to unlock"
          errorMessage={pinError}
          shakeKey={shakeKey}
          showBiometricButton={biometricEnabled}
          onBiometricPress={() => {
            setShowPin(false);
            void triggerAuth();
          }}
          onComplete={async (pin) => {
            const ok = await verifyPinPasscode(pin);
            if (ok) {
              setPinError(null);
              onUnlock();
            } else {
              setPinError('Incorrect PIN. Please try again.');
              setShakeKey((k) => k + 1);
            }
          }}
        />
      </View>
    );
  }

  return (
    <View style={[styles.lockOverlay, { backgroundColor: palette.primaryBg }]}>
      <View style={[styles.lockIconWrap, { backgroundColor: palette.cardBg }]}>
        <AppIcon name="lock" size={34} color={palette.accentText} />
      </View>
      <Text style={[styles.lockTitle, { color: palette.primaryText }]}>Penny is Locked</Text>
      <Text style={[styles.lockSubtitle, { color: palette.secondaryText }]}>
        {failed
          ? 'Authentication was not completed. Try again to continue.'
          : 'Confirm your identity to access your local records.'}
      </Text>
      <Pressable
        onPress={triggerAuth}
        style={[styles.unlockBtn, SHADOW.yellowGlow, { backgroundColor: palette.primaryYellow }]}
      >
        <AppIcon name="fingerprint" size={20} color={palette.onYellow} />
        <Text style={[styles.unlockText, { color: palette.onYellow }]}>Unlock Penny</Text>
      </Pressable>
      {pinEnabled && (
        <Pressable onPress={() => setShowPin(true)} style={{ paddingVertical: 10 }}>
          <Text style={{ fontFamily: FONT_FAMILY.semiBold, fontSize: FONT_SIZE.sm, color: palette.accentText }}>
            Use 4-Digit PIN Instead
          </Text>
        </Pressable>
      )}
    </View>
  );
}

function AppNavigator() {
  const palette = useThemePalette();
  const router = useRouter();
  const segments = useSegments();

  const initialized = usePennyStore((s) => s.initialized);
  const error = usePennyStore((s) => s.error);
  const initialize = usePennyStore((s) => s.initialize);
  const onboardingCompleted = usePennyStore((s) => s.settings.onboardingCompleted);
  const biometricLockEnabled = usePennyStore((s) => s.settings.biometricLockEnabled);
  const pinLockEnabled = usePennyStore((s) => s.settings.pinLockEnabled);
  const isUnlocked = usePennyStore((s) => s.isUnlocked);
  const setUnlocked = usePennyStore((s) => s.setUnlocked);

  // Sync native status bar & system UI background whenever theme changes
  useEffect(() => {
    RNStatusBar.setBarStyle(palette.isDark ? 'light-content' : 'dark-content', true);
    SystemUI.setBackgroundColorAsync(palette.primaryBg).catch(() => {});
  }, [palette.isDark, palette.primaryBg]);

  // Re-lock app when returning from background if biometric or PIN lock is enabled
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const s = usePennyStore.getState().settings;
      if (nextState === 'background' && (s.biometricLockEnabled || s.pinLockEnabled)) {
        setUnlocked(false);
      }
    });
    return () => sub.remove();
  }, [setUnlocked]);

  // Redirect first-time users to onboarding
  useEffect(() => {
    if (!initialized) return;
    const inOnboarding = segments[0] === 'onboarding';
    if (!onboardingCompleted && !inOnboarding) {
      router.replace('/onboarding');
    } else if (onboardingCompleted && inOnboarding) {
      router.replace('/(tabs)');
    }
  }, [initialized, onboardingCompleted, segments, router]);

  if (error && !initialized) {
    return (
      <View style={[styles.errorScreen, { backgroundColor: palette.primaryBg }]}>
        <ErrorBanner message={error} onRetry={initialize} />
      </View>
    );
  }

  if (!initialized) {
    return <LoadingState message="Opening local vault..." />;
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.primaryBg }]}>
      <StatusBar style={palette.isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: palette.primaryBg },
          animation: Platform.OS === 'ios' ? 'default' : 'ios_from_right',
          animationDuration: 280,
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
        }}
      >
        <Stack.Screen name="(tabs)" options={{ animation: 'fade', animationDuration: 220 }} />
        <Stack.Screen name="onboarding" options={{ animation: 'fade', animationDuration: 260 }} />
        <Stack.Screen
          name="transaction/new"
          options={{
            presentation: 'modal',
            animation: 'slide_from_bottom',
            gestureEnabled: true,
          }}
        />
        <Stack.Screen
          name="scan-receipt"
          options={{
            presentation: 'fullScreenModal',
            animation: 'slide_from_bottom',
            animationDuration: 280,
          }}
        />
        <Stack.Screen name="receipts" />
        <Stack.Screen
          name="ask-ai"
          options={{ animation: 'fade_from_bottom', animationDuration: 240 }}
        />
        <Stack.Screen name="ai-settings" />
        <Stack.Screen name="transaction/[id]" />
        <Stack.Screen name="transactions" />
        <Stack.Screen name="wallets" />
        <Stack.Screen name="transfers" />
        <Stack.Screen name="goals" />
        <Stack.Screen name="recurring" />
        <Stack.Screen name="budgets" />
        <Stack.Screen name="categories" />
        <Stack.Screen name="reports" />
        <Stack.Screen
          name="notifications"
          options={{ animation: 'fade_from_bottom', animationDuration: 220 }}
        />
      </Stack>

      {(biometricLockEnabled || pinLockEnabled) && !isUnlocked && (
        <AppLockGate
          biometricEnabled={biometricLockEnabled}
          pinEnabled={pinLockEnabled}
          onUnlock={() => setUnlocked(true)}
        />
      )}

      <ToastHost />
    </View>
  );
}

export default function RootLayout() {
  const initialize = usePennyStore((s) => s.initialize);
  const initialized = usePennyStore((s) => s.initialized);
  const error = usePennyStore((s) => s.error);

  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  useEffect(() => {
    configureNotificationsHandler();
    initialize();
  }, [initialize]);

  useEffect(() => {
    if ((fontsLoaded || fontError) && (initialized || error)) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError, initialized, error]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <AppNavigator />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  errorScreen: {
    flex: 1,
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  lockOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 1000,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xxl,
    gap: SPACING.md,
  },
  lockIconWrap: {
    width: 82,
    height: 82,
    borderRadius: 41,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
  },
  lockTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xxl,
  },
  lockSubtitle: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.base,
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 280,
    marginBottom: SPACING.md,
  },
  unlockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 28,
    paddingVertical: 15,
    borderRadius: RADIUS.pill,
  },
  unlockText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
  },
});
