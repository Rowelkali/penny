import type { OcrResult, OcrTextBlock } from '@/types/models';

interface TextExtractorModule {
  isSupported?: boolean;
  extractTextFromImage?: (uri: string) => Promise<string[]>;
}

function getPlatformOs(): string {
  try {
    // Dynamically read React Native Platform so Jest/Node tests run safely.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native') as { Platform?: { OS?: string } };
    return rn.Platform?.OS ?? 'unknown';
  } catch {
    return 'node';
  }
}

function loadTextExtractor(): TextExtractorModule | null {
  try {
    // Use requireOptionalNativeModule so Expo Go never throws when ExpoTextExtractor isn't linked.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const core = require('expo-modules-core') as {
      requireOptionalNativeModule?: <T>(name: string) => T | null;
    };
    const nativeMod =
      core.requireOptionalNativeModule?.<TextExtractorModule>('ExpoTextExtractor') ?? null;
    if (nativeMod && typeof nativeMod.extractTextFromImage === 'function') {
      return nativeMod;
    }
    return null;
  } catch {
    return null;
  }
}

export interface OcrEngineInfo {
  available: boolean;
  engine: 'mlkit' | 'vision' | 'unavailable';
  engineLabel: string;
  requiresDevBuild: boolean;
  detail: string;
}

/**
 * Inspects whether on-device native OCR (ML Kit on Android, Apple Vision on iOS)
 * is linked and supported in the current runtime.
 */
export function getOcrEngineInfo(): OcrEngineInfo {
  const os = getPlatformOs();
  const mod = loadTextExtractor();

  if (mod && mod.isSupported === true) {
    if (os === 'ios') {
      return {
        available: true,
        engine: 'vision',
        engineLabel: 'Apple Vision (On-Device)',
        requiresDevBuild: false,
        detail: 'Runs offline on-device using Apple Vision text recognition.',
      };
    }
    if (os === 'android') {
      return {
        available: true,
        engine: 'mlkit',
        engineLabel: 'Google ML Kit (On-Device)',
        requiresDevBuild: false,
        detail: 'Runs offline on-device using Google ML Kit text recognition.',
      };
    }
  }

  const target = os === 'ios' ? 'Apple Vision' : os === 'android' ? 'Google ML Kit' : 'ML Kit / Vision';
  return {
    available: false,
    engine: 'unavailable',
    engineLabel: `${target} (Dev Build Required)`,
    requiresDevBuild: true,
    detail:
      'Native OCR requires an Expo Development Build or installed APK/IPA. You can still paste or enter receipt text manually right now.',
  };
}

function normalizeLines(rawLines: string[]): string[] {
  const expanded: string[] = [];
  for (const chunk of rawLines) {
    for (const sub of chunk.split(/\r?\n/)) {
      const cleaned = sub.replace(/\u00A0/g, ' ').replace(/[ \t]+/g, ' ').trim();
      if (cleaned.length > 0) {
        expanded.push(cleaned);
      }
    }
  }
  return expanded;
}

/**
 * Heuristic OCR quality score (0..1) based on readable line density,
 * ratio of alphanumeric/currency characters, and receipt structural signals.
 */
export function evaluateOcrQuality(lines: string[]): { score: number; warnings: string[] } {
  const warnings: string[] = [];
  if (lines.length === 0) {
    return {
      score: 0,
      warnings: ['No readable text was detected. Try better lighting, flatter angle, or paste text manually.'],
    };
  }

  const joined = lines.join('\n');
  const totalChars = joined.replace(/\s+/g, '').length;
  if (totalChars < 12) {
    warnings.push('Very little text was detected. The receipt may be blurry, cropped, or poorly lit.');
  }

  const cleanChars = (joined.match(/[a-zA-Z0-9₱.,:/\-()%*&#@+]/g) ?? []).length;
  const cleanliness = totalChars > 0 ? cleanChars / totalChars : 0;

  const hasAmountToken = /(?:₱|php|total|amount|due|paid|\d{1,3}(?:,\d{3})*\.\d{2})/i.test(joined);
  const hasDateToken =
    /\d{1,4}\s*[\/\-]\s*\d{1,2}\s*[\/\-]\s*\d{1,4}|\d{1,2}\s*[\/\-]\s*\d{1,2}\s+(?:20\s*\d{2}|\d{4})|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}/i.test(
      joined
    );

  if (cleanliness < 0.72) {
    warnings.push('Text recognition contains unusual symbols — the receipt may be blurry or crumpled.');
  }
  if (!hasAmountToken) {
    warnings.push('No clear monetary amount found in recognized text.');
  }
  if (!hasDateToken) {
    warnings.push('No clear transaction date found in recognized text.');
  }

  const lineScore = Math.min(1, lines.length / 8);
  const lengthScore = Math.min(1, totalChars / 80);
  const signalScore = (hasAmountToken ? 0.2 : 0) + (hasDateToken ? 0.1 : 0);

  const score = Math.max(
    0,
    Math.min(1, lineScore * 0.22 + lengthScore * 0.18 + cleanliness * 0.3 + signalScore)
  );

  return { score: Math.round(score * 100) / 100, warnings };
}

/**
 * Converts user-pasted or manually corrected text into a normalized OcrResult.
 */
export function buildManualOcrResult(rawText: string): OcrResult {
  const lines = normalizeLines([rawText]);
  const { score, warnings } = evaluateOcrQuality(lines);
  const blocks: OcrTextBlock[] = lines.map((text, idx) => ({
    text,
    lineIndex: idx,
    confidence: null,
    boundingBox: null,
  }));

  return {
    text: lines.join('\n'),
    lines,
    blocks,
    qualityScore: score,
    engine: 'manual',
    warnings,
  };
}

/**
 * Runs offline on-device OCR via Google ML Kit (Android) or Apple Vision (iOS).
 * Gracefully reports unavailability in Expo Go / web without crashing.
 */
export async function recognizeReceiptImage(uri: string): Promise<OcrResult> {
  const info = getOcrEngineInfo();
  const mod = loadTextExtractor();

  if (!info.available || !mod?.extractTextFromImage) {
    return {
      text: '',
      lines: [],
      blocks: [],
      qualityScore: 0,
      engine: 'unavailable',
      warnings: [info.detail],
    };
  }

  try {
    const processedUri = uri.replace(/^file:\/\//, '');
    const rawBlocks = await mod.extractTextFromImage(processedUri);
    const lines = normalizeLines(Array.isArray(rawBlocks) ? rawBlocks : []);
    const { score, warnings } = evaluateOcrQuality(lines);
    const blocks: OcrTextBlock[] = lines.map((text, idx) => ({
      text,
      lineIndex: idx,
      confidence: null,
      boundingBox: null,
    }));

    return {
      text: lines.join('\n'),
      lines,
      blocks,
      qualityScore: score,
      engine: info.engine,
      warnings,
    };
  } catch (err) {
    return {
      text: '',
      lines: [],
      blocks: [],
      qualityScore: 0,
      engine: info.engine,
      warnings: [
        err instanceof Error
          ? `On-device OCR failed: ${err.message}`
          : 'On-device OCR failed to read this image. Please try retaking the photo or enter text manually.',
      ],
    };
  }
}
