import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const LOCK_ENABLED_KEY = 'penny_biometric_lock_enabled';

/**
 * NOTE ON SECURITY MODEL:
 * Biometric locking acts solely as an app-entry privacy gate using platform
 * authentication APIs (Face ID / Touch ID / Android BiometricPrompt).
 * It does NOT encrypt the local SQLite database file itself.
 */

export async function isBiometricAvailable(): Promise<{
  available: boolean;
  enrolled: boolean;
  label: string;
}> {
  if (Platform.OS === 'web') {
    return { available: false, enrolled: false, label: 'Biometrics' };
  }
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const enrolled = hasHardware ? await LocalAuthentication.isEnrolledAsync() : false;
    const types = hasHardware ? await LocalAuthentication.supportedAuthenticationTypesAsync() : [];

    let label = 'Biometric Lock';
    if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
      label = Platform.OS === 'ios' ? 'Face ID' : 'Face Unlock';
    } else if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
      label = Platform.OS === 'ios' ? 'Touch ID' : 'Fingerprint';
    }

    return { available: hasHardware, enrolled, label };
  } catch {
    return { available: false, enrolled: false, label: 'Biometrics' };
  }
}

export async function authenticateWithBiometrics(promptMessage = 'Unlock Penny'): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      fallbackLabel: 'Use Passcode',
      cancelLabel: 'Cancel',
    });
    return result.success;
  } catch {
    return false;
  }
}

export async function persistBiometricLockFlag(enabled: boolean): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await SecureStore.setItemAsync(LOCK_ENABLED_KEY, enabled ? '1' : '0');
  } catch {
    // SQLite settings remain the primary source of truth
  }
}

export async function readBiometricLockFlag(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    return (await SecureStore.getItemAsync(LOCK_ENABLED_KEY)) === '1';
  } catch {
    return false;
  }
}
