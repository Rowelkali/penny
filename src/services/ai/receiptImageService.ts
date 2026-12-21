import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Crypto from 'expo-crypto';
import * as ImageManipulator from 'expo-image-manipulator';

const RECEIPTS_DIR_NAME = 'penny-receipts';

export interface CropRect {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

export interface PreprocessOptions {
  rotateDegrees?: number;
  crop?: CropRect;
  sourceWidth?: number;
  sourceHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
  compress?: number;
}

function ensureReceiptsDir(): Directory {
  const dir = new Directory(Paths.document, RECEIPTS_DIR_NAME);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

/**
 * Optimizes a captured/imported receipt image locally for OCR:
 * - Optional rotation (e.g. 90°, 180°, 270°)
 * - Optional crop rectangle to strip distracting background
 * - Downscales ONLY oversized photos proportionally (never upscales small screenshots
 *   and preserves tall receipt aspect ratios up to maxHeight)
 */
export async function preprocessReceiptImage(
  uri: string,
  options: PreprocessOptions = {}
): Promise<{ uri: string; width: number; height: number }> {
  const actions: ImageManipulator.Action[] = [];
  const maxWidth = options.maxWidth ?? 2048;
  const maxHeight = options.maxHeight ?? 4200;
  const compress = options.compress ?? 0.92;

  const isRightAngleSwap =
    options.rotateDegrees !== undefined &&
    Math.abs(options.rotateDegrees % 180) === 90;

  if (options.rotateDegrees && options.rotateDegrees % 360 !== 0) {
    actions.push({ rotate: options.rotateDegrees });
  }

  if (options.crop) {
    actions.push({ crop: options.crop });
  }

  // Compute effective dimensions when caller provides sourceWidth/sourceHeight
  const hasSourceDims =
    typeof options.sourceWidth === 'number' &&
    options.sourceWidth > 0 &&
    typeof options.sourceHeight === 'number' &&
    options.sourceHeight > 0;

  if (hasSourceDims) {
    const rawW = options.crop ? options.crop.width : options.sourceWidth!;
    const rawH = options.crop ? options.crop.height : options.sourceHeight!;
    const effW = isRightAngleSwap ? rawH : rawW;
    const effH = isRightAngleSwap ? rawW : rawH;
    const scale = Math.min(
      maxWidth > 0 && effW > maxWidth ? maxWidth / effW : 1,
      maxHeight > 0 && effH > maxHeight ? maxHeight / effH : 1
    );
    if (scale < 1) {
      actions.push({
        resize: {
          width: Math.max(1, Math.round(effW * scale)),
          height: Math.max(1, Math.round(effH * scale)),
        },
      });
    }
  }

  const result = await ImageManipulator.manipulateAsync(uri, actions, {
    compress,
    format: ImageManipulator.SaveFormat.JPEG,
  });

  // If caller didn't supply dimensions, check output and downscale proportionally only if oversized
  if (
    !hasSourceDims &&
    ((maxWidth > 0 && result.width > maxWidth) ||
      (maxHeight > 0 && result.height > maxHeight))
  ) {
    const scale = Math.min(
      maxWidth > 0 && result.width > maxWidth ? maxWidth / result.width : 1,
      maxHeight > 0 && result.height > maxHeight ? maxHeight / result.height : 1
    );
    const resized = await ImageManipulator.manipulateAsync(
      result.uri,
      [
        {
          resize: {
            width: Math.max(1, Math.round(result.width * scale)),
            height: Math.max(1, Math.round(result.height * scale)),
          },
        },
      ],
      {
        compress,
        format: ImageManipulator.SaveFormat.JPEG,
      }
    );
    return { uri: resized.uri, width: resized.width, height: resized.height };
  }

  return { uri: result.uri, width: result.width, height: result.height };
}

/**
 * Computes a deterministic SHA-256 hash of a local receipt image file
 * for exact duplicate receipt detection.
 */
export async function computeReceiptImageHash(uri: string): Promise<string | null> {
  if (!uri || Platform.OS === 'web') return null;
  try {
    const file = new File(uri);
    if (!file.exists) return null;
    const base64 = await file.base64();
    if (!base64 || base64.length === 0) return null;
    return await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, base64);
  } catch {
    return null;
  }
}

/**
 * Copies a receipt photo into Penny's persistent local document storage.
 * Never uploads or syncs outside the device.
 */
export async function persistReceiptImage(sourceUri: string): Promise<string> {
  if (Platform.OS === 'web') {
    return sourceUri;
  }
  const dir = ensureReceiptsDir();
  const filename = `receipt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const destination = new File(dir, filename);
  if (destination.exists) {
    destination.delete();
  }
  const source = new File(sourceUri);
  await source.copy(destination);
  return destination.uri;
}

/**
 * Safely deletes a single local receipt image file owned by Penny.
 */
export function deleteReceiptImageFile(imagePath?: string | null): void {
  if (!imagePath || Platform.OS === 'web') return;
  try {
    if (!imagePath.includes(RECEIPTS_DIR_NAME)) return;
    const file = new File(imagePath);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Non-fatal cleanup error
  }
}

/**
 * Removes all locally stored receipt images (used when user clears all data).
 */
export function deleteAllReceiptImages(): void {
  if (Platform.OS === 'web') return;
  try {
    const dir = new Directory(Paths.document, RECEIPTS_DIR_NAME);
    if (dir.exists) {
      dir.delete();
    }
  } catch {
    // Non-fatal cleanup error
  }
}

/**
 * Returns total disk usage in bytes for locally stored receipt images.
 */
export function getReceiptStorageStats(): { fileCount: number; totalBytes: number } {
  if (Platform.OS === 'web') return { fileCount: 0, totalBytes: 0 };
  try {
    const dir = new Directory(Paths.document, RECEIPTS_DIR_NAME);
    if (!dir.exists) return { fileCount: 0, totalBytes: 0 };
    const entries = dir.list();
    let fileCount = 0;
    let totalBytes = 0;
    for (const entry of entries) {
      if (entry instanceof File && entry.exists) {
        fileCount += 1;
        totalBytes += entry.size ?? 0;
      }
    }
    return { fileCount, totalBytes };
  } catch {
    return { fileCount: 0, totalBytes: 0 };
  }
}
