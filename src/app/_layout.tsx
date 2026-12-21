import React, { useEffect, useState } from 'react';
import {
  AppState,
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
import { configureNotificationsHandler } from '@/services/notifications/notificationService';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import { AppIcon } from '@/components/common/AppIcon';
import { ErrorBanner, LoadingState } from '@/components/common/FeedbackStates';
import { ToastHost } from '@/components/common/ToastHost';

SplashScreen.preventAutoHideAsync().catch(() => {});

function BiometricLockGate({ onUnlock }: { onUnlock: () => void }) {
  const palette = useThemePalette();
  const [failed, setFailed] = useState(false);

  const triggerAuth = async () => {
    setFailed(false);
    const ok = await authenticateWithBiometrics('Unlock Penny to view your finances');
    if (ok) {
      onUnlock();
    } else {
      setFailed(true);
    }
  };

  useEffect(() => {
    triggerAuth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
  const isUnlocked = usePennyStore((s) => s.isUnlocked);
  const setUnlocked = usePennyStore((s) => s.setUnlocked);

  // Sync native status bar & system UI background whenever theme changes
  useEffect(() => {
    RNStatusBar.setBarStyle(palette.isDark ? 'light-content' : 'dark-content', true);
    SystemUI.setBackgroundColorAsync(palette.primaryBg).catch(() => {});
  }, [palette.isDark, palette.primaryBg]);

  // Re-lock app when returning from background if biometric lock is enabled
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' && usePennyStore.getState().settings.biometricLockEnabled) {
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
          animation: 'slide_from_right',
          statusBarStyle: palette.isDark ? 'light' : 'dark',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
        <Stack.Screen
          name="transaction/new"
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="scan-receipt"
          options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen name="receipts" />
        <Stack.Screen name="ask-ai" />
        <Stack.Screen name="ai-settings" />
        <Stack.Screen name="transaction/[id]" />
        <Stack.Screen name="transactions" />
        <Stack.Screen name="wallets" />
        <Stack.Screen name="budgets" />
        <Stack.Screen name="categories" />
        <Stack.Screen name="reports" />
        <Stack.Screen name="notifications" />
      </Stack>

      {biometricLockEnabled && !isUnlocked && (
        <BiometricLockGate onUnlock={() => setUnlocked(true)} />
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
