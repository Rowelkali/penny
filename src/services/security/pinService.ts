import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const PIN_HASH_KEY = 'penny_app_lock_pin_hash_v1';
const PIN_SALT_KEY = 'penny_app_lock_pin_salt_v1';

/**
 * NOTE ON SECURITY MODEL:
 * The 4-digit PIN passcode works alongside platform biometrics as an app-entry
 * privacy gate stored as a salted SHA-256 hash inside SecureStore.
 * It does NOT encrypt the local SQLite database file itself.
 */

export function isValidPin(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPin(pin: string, salt: string): Promise<string> {
  return Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `penny:${salt}:${pin}:v1`
  );
}

export async function hasPinPasscode(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const hash = await SecureStore.getItemAsync(PIN_HASH_KEY);
    return Boolean(hash && hash.length > 0);
  } catch {
    return false;
  }
}

export async function setPinPasscode(pin: string): Promise<void> {
  if (!isValidPin(pin)) {
    throw new Error('PIN must be exactly 4 digits.');
  }
  if (Platform.OS === 'web') return;
  const saltBytes = await Crypto.getRandomBytesAsync(16);
  const salt = bytesToHex(saltBytes);
  const hash = await hashPin(pin, salt);
  await SecureStore.setItemAsync(PIN_SALT_KEY, salt);
  await SecureStore.setItemAsync(PIN_HASH_KEY, hash);
}

export async function verifyPinPasscode(pin: string): Promise<boolean> {
  if (!isValidPin(pin) || Platform.OS === 'web') return false;
  try {
    const [salt, storedHash] = await Promise.all([
      SecureStore.getItemAsync(PIN_SALT_KEY),
      SecureStore.getItemAsync(PIN_HASH_KEY),
    ]);
    if (!salt || !storedHash) return false;
    const candidateHash = await hashPin(pin, salt);
    return candidateHash === storedHash;
  } catch {
    return false;
  }
}

export async function clearPinPasscode(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await Promise.all([
      SecureStore.deleteItemAsync(PIN_HASH_KEY),
      SecureStore.deleteItemAsync(PIN_SALT_KEY),
    ]);
  } catch {
    // Ignore if keys do not exist
  }
}
