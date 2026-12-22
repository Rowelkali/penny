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

const DEFAULT_MAX_WIDTH = 2400;
const DEFAULT_MAX_HEIGHT = 6400;
const DEFAULT_MAX_PIXELS = 10_000_000;
const MAX_HASH_FILE_BYTES = 12_000_000;

export interface SafeResizeOptions {
  maxWidth?: number;
  maxHeight?: number;
  maxPixels?: number;
}

/**
 * Computes proportional downscale dimensions for ANY image size/aspect ratio
 * (tiny thumbnails, square, ultra-tall stitched receipts, ultra-wide invoices,
 * and 48MP–108MP phone photos) while NEVER upscaling small images.
 * Returns null if the image already fits safely within bounds or has unknown dimensions.
 */
export function computeSafeResizeDimensions(
  width: number,
  height: number,
  opts: SafeResizeOptions = {}
): { width: number; height: number } | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  const maxWidth = opts.maxWidth ?? DEFAULT_MAX_WIDTH;
  const maxHeight = opts.maxHeight ?? DEFAULT_MAX_HEIGHT;
  const maxPixels = opts.maxPixels ?? DEFAULT_MAX_PIXELS;

  const wScale = maxWidth > 0 && width > maxWidth ? maxWidth / width : 1;
  const hScale = maxHeight > 0 && height > maxHeight ? maxHeight / height : 1;
  const area = width * height;
  const pxScale = maxPixels > 0 && area > maxPixels ? Math.sqrt(maxPixels / area) : 1;
  const scale = Math.min(wScale, hScale, pxScale);

  if (scale >= 1) return null;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function clampCropRect(crop: CropRect, sourceWidth: number, sourceHeight: number): CropRect | null {
  if (sourceWidth <= 1 || sourceHeight <= 1) return null;
  const originX = Math.max(0, Math.min(sourceWidth - 1, Math.round(crop.originX)));
  const originY = Math.max(0, Math.min(sourceHeight - 1, Math.round(crop.originY)));
  const maxW = sourceWidth - originX;
  const maxH = sourceHeight - originY;
  const width = Math.max(1, Math.min(maxW, Math.round(crop.width)));
  const height = Math.max(1, Math.min(maxH, Math.round(crop.height)));
  return { originX, originY, width, height };
}

/**
 * Optimizes a captured/imported receipt image locally for OCR:
 * - Accepts ANY image size, aspect ratio, or format (HEIC/ProRAW/PNG/WebP/JPEG)
 * - Optional rotation (e.g. 90°, 180°, 270°)
 * - Optional safely-clamped crop rectangle to strip distracting background
 * - Downscales ONLY oversized photos proportionally (never upscales small screenshots
 *   and preserves ultra-tall receipt aspect ratios up to maxHeight)
 * - Falls back gracefully if an unusual format/EXIF causes batch manipulation to fail
 */
export async function preprocessReceiptImage(
  uri: string,
  options: PreprocessOptions = {}
): Promise<{ uri: string; width: number; height: number }> {
  const actions: ImageManipulator.Action[] = [];
  const maxWidth = options.maxWidth ?? DEFAULT_MAX_WIDTH;
  const maxHeight = options.maxHeight ?? DEFAULT_MAX_HEIGHT;
  const compress = options.compress ?? 0.92;

  const isRightAngleSwap =
    options.rotateDegrees !== undefined &&
    Math.abs(options.rotateDegrees % 180) === 90;

  if (options.rotateDegrees && options.rotateDegrees % 360 !== 0) {
    actions.push({ rotate: options.rotateDegrees });
  }

  const hasSourceDims =
    typeof options.sourceWidth === 'number' &&
    options.sourceWidth > 0 &&
    typeof options.sourceHeight === 'number' &&
    options.sourceHeight > 0;

  let effectiveCrop: CropRect | null = null;
  if (options.crop) {
    effectiveCrop = hasSourceDims
      ? clampCropRect(options.crop, options.sourceWidth!, options.sourceHeight!)
      : options.crop;
    if (effectiveCrop) {
      actions.push({ crop: effectiveCrop });
    }
  }

  if (hasSourceDims) {
    const rawW = effectiveCrop ? effectiveCrop.width : options.sourceWidth!;
    const rawH = effectiveCrop ? effectiveCrop.height : options.sourceHeight!;
    const effW = isRightAngleSwap ? rawH : rawW;
    const effH = isRightAngleSwap ? rawW : rawH;
    const target = computeSafeResizeDimensions(effW, effH, { maxWidth, maxHeight });
    if (target) {
      actions.push({ resize: target });
    }
  }

  try {
    const result = await ImageManipulator.manipulateAsync(uri, actions, {
      compress,
      format: ImageManipulator.SaveFormat.JPEG,
    });

    // If caller didn't supply dimensions, check output and downscale proportionally only if oversized
    if (!hasSourceDims) {
      const target = computeSafeResizeDimensions(result.width, result.height, {
        maxWidth,
        maxHeight,
      });
      if (target) {
        const resized = await ImageManipulator.manipulateAsync(
          result.uri,
          [{ resize: target }],
          {
            compress,
            format: ImageManipulator.SaveFormat.JPEG,
          }
        );
        return { uri: resized.uri, width: resized.width, height: resized.height };
      }
    }

    return { uri: result.uri, width: result.width, height: result.height };
  } catch {
    // Resilient fallback for unusual formats or EXIF orientation mismatches
    try {
      const normalized = await ImageManipulator.manipulateAsync(uri, [], {
        compress,
        format: ImageManipulator.SaveFormat.JPEG,
      });
      const target = computeSafeResizeDimensions(normalized.width, normalized.height, {
        maxWidth,
        maxHeight,
      });
      if (target) {
        const resized = await ImageManipulator.manipulateAsync(
          normalized.uri,
          [{ resize: target }],
          {
            compress,
            format: ImageManipulator.SaveFormat.JPEG,
          }
        );
        return { uri: resized.uri, width: resized.width, height: resized.height };
      }
      return { uri: normalized.uri, width: normalized.width, height: normalized.height };
    } catch {
      return {
        uri,
        width: options.sourceWidth ?? 0,
        height: options.sourceHeight ?? 0,
      };
    }
  }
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
    if ((file.size ?? 0) > MAX_HASH_FILE_BYTES) return null;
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
  try {
    const source = new File(sourceUri);
    await source.copy(destination);
    return destination.uri;
  } catch {
    try {
      const normalized = await ImageManipulator.manipulateAsync(sourceUri, [], {
        compress: 0.9,
        format: ImageManipulator.SaveFormat.JPEG,
      });
      if (destination.exists) {
        destination.delete();
      }
      const fallbackSource = new File(normalized.uri);
      await fallbackSource.copy(destination);
      return destination.uri;
    } catch {
      return sourceUri;
    }
  }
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
