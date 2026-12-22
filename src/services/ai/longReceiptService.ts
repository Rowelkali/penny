import type { OcrResult, OcrTextBlock } from '@/types/models';

export interface ReceiptPageImage {
  uri: string;
  width: number;
  height: number;
}

const MAX_STITCH_WIDTH = 1200;
const MAX_STITCH_HEIGHT = 6400;
const MAX_STITCH_PIXELS = 10_000_000;

function normalizeForSimilarity(line: string): string {
  return line
    .toLowerCase()
    .replace(/[\u00A0\s]+/g, ' ')
    .replace(/[^\w₱$€£¥.,]/g, ' ')
    .replace(/\b([0-9]+)[oO]\b/g, '$10')
    .replace(/\b[lI]([0-9]+)\b/g, '1$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function bigramDiceSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;

  const bigramsA = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i += 1) {
    const bg = a.slice(i, i + 2);
    bigramsA.set(bg, (bigramsA.get(bg) ?? 0) + 1);
  }

  let matches = 0;
  for (let i = 0; i < b.length - 1; i += 1) {
    const bg = b.slice(i, i + 2);
    const count = bigramsA.get(bg) ?? 0;
    if (count > 0) {
      matches += 1;
      bigramsA.set(bg, count - 1);
    }
  }

  return (2 * matches) / (a.length - 1 + (b.length - 1));
}

function linesAreSimilar(a: string, b: string): boolean {
  const na = normalizeForSimilarity(a);
  const nb = normalizeForSimilarity(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length < 4 || nb.length < 4) return false;
  return bigramDiceSimilarity(na, nb) >= 0.82;
}

/**
 * Merges multiple sequential OCR page results captured top-to-bottom from a
 * long grocery receipt, deduplicating overlapping boundary lines between
 * consecutive sections so items are never double-counted.
 */
export function mergeMultiPageOcrResults(pages: OcrResult[]): OcrResult {
  if (pages.length === 0) {
    return {
      text: '',
      lines: [],
      blocks: [],
      qualityScore: 0,
      engine: 'unavailable',
      warnings: ['No receipt sections were captured.'],
    };
  }
  if (pages.length === 1) {
    return pages[0]!;
  }

  const mergedLines: string[] = [...(pages[0]?.lines ?? [])];
  let totalCharsWeight = Math.max(1, (pages[0]?.text ?? '').length);
  let weightedQualitySum = (pages[0]?.qualityScore ?? 0) * totalCharsWeight;
  let engine: OcrResult['engine'] = pages[0]?.engine ?? 'unavailable';
  const warningSet = new Set<string>(pages[0]?.warnings ?? []);

  for (let p = 1; p < pages.length; p += 1) {
    const page = pages[p]!;
    if (engine === 'manual' || engine === 'unavailable') {
      if (page.engine !== 'manual' && page.engine !== 'unavailable') {
        engine = page.engine;
      }
    }
    for (const w of page.warnings) {
      warningSet.add(w);
    }
    const wLen = Math.max(1, page.text.length);
    totalCharsWeight += wLen;
    weightedQualitySum += page.qualityScore * wLen;

    const head = page.lines;
    if (head.length === 0) continue;

    const maxK = Math.min(10, mergedLines.length, head.length);
    let overlapCount = 0;

    for (let k = maxK; k >= 1; k -= 1) {
      const tailSlice = mergedLines.slice(mergedLines.length - k);
      const headSlice = head.slice(0, k);

      if (k === 1) {
        const a = normalizeForSimilarity(tailSlice[0] ?? '');
        const b = normalizeForSimilarity(headSlice[0] ?? '');
        if (a.length >= 5 && b.length >= 5 && linesAreSimilar(tailSlice[0] ?? '', headSlice[0] ?? '')) {
          overlapCount = 1;
          break;
        }
        continue;
      }

      let matched = 0;
      for (let i = 0; i < k; i += 1) {
        if (linesAreSimilar(tailSlice[i] ?? '', headSlice[i] ?? '')) {
          matched += 1;
        }
      }
      if (matched >= Math.ceil(k * 0.75)) {
        overlapCount = k;
        break;
      }
    }

    const appended = head.slice(overlapCount);
    for (const line of appended) {
      mergedLines.push(line);
    }
  }

  const blocks: OcrTextBlock[] = mergedLines.map((text, idx) => ({
    text,
    lineIndex: idx,
    confidence: null,
    boundingBox: null,
  }));

  const qualityScore = Math.round((weightedQualitySum / totalCharsWeight) * 100) / 100;

  return {
    text: mergedLines.join('\n'),
    lines: mergedLines,
    blocks,
    qualityScore: Math.max(0, Math.min(1, qualityScore)),
    engine,
    warnings: Array.from(warningSet),
  };
}

/**
 * Stitches sequential long-receipt photos vertically into one tall JPEG image
 * completely on-device using @shopify/react-native-skia offscreen rendering.
 * Falls back gracefully to the first page if Skia or file I/O is unavailable.
 */
export async function stitchReceiptImagesVertically(
  pages: ReceiptPageImage[],
  overlapRatio = 0.14
): Promise<ReceiptPageImage> {
  if (pages.length === 0) {
    throw new Error('No receipt pages provided for stitching.');
  }
  if (pages.length === 1) {
    return pages[0]!;
  }

  const decodedImages: {
    dispose?: () => void;
    width: () => number;
    height: () => number;
  }[] = [];

  try {
    if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID) {
      return pages[0]!;
    }

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const skiaMod = require('@shopify/react-native-skia') as {
      Skia?: {
        Data?: { fromBase64: (b64: string) => unknown };
        Image?: { MakeImageFromEncoded: (data: unknown) => {
          dispose?: () => void;
          width: () => number;
          height: () => number;
        } | null };
        Surface?: { MakeOffscreen: (w: number, h: number) => {
          dispose?: () => void;
          getCanvas: () => {
            drawImageRect: (
              img: unknown,
              src: unknown,
              dest: unknown,
              paint: unknown,
              fastSample?: boolean
            ) => void;
          };
          makeImageSnapshot: () => {
            dispose?: () => void;
            encodeToBytes: (fmt?: number, quality?: number) => Uint8Array;
          };
        } | null };
        Paint?: () => { dispose?: () => void };
        XYWHRect?: (x: number, y: number, w: number, h: number) => unknown;
      };
      ImageFormat?: { JPEG?: number };
    };

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expoFs = require('expo-file-system') as {
      File?: new (...args: unknown[]) => {
        exists: boolean;
        base64: () => Promise<string>;
        write: (content: Uint8Array | string) => void;
        uri: string;
      };
      Paths?: { cache?: unknown };
    };

    const Skia = skiaMod.Skia;
    const FileCtor = expoFs.File;
    const cacheDir = expoFs.Paths?.cache;
    if (
      !Skia?.Data ||
      !Skia.Image ||
      !Skia.Surface ||
      !Skia.Paint ||
      !Skia.XYWHRect ||
      !FileCtor ||
      !cacheDir
    ) {
      return pages[0]!;
    }

    for (const p of pages) {
      const f = new FileCtor(p.uri);
      if (!f.exists) continue;
      const b64 = await f.base64();
      if (!b64) continue;
      const data = Skia.Data.fromBase64(b64);
      const img = Skia.Image.MakeImageFromEncoded(data);
      if (img && img.width() > 0 && img.height() > 0) {
        decodedImages.push(img);
      }
    }

    if (decodedImages.length === 0) return pages[0]!;
    if (decodedImages.length === 1) return pages[0]!;

    const safeOverlap = Math.max(0, Math.min(0.4, overlapRatio));
    const maxW = Math.max(...decodedImages.map((img) => img.width()));
    const targetW = Math.min(MAX_STITCH_WIDTH, Math.max(1, Math.round(maxW)));

    const slices = decodedImages.map((img, idx) => {
      const iw = img.width();
      const ih = img.height();
      const srcY = idx === 0 ? 0 : Math.round(ih * safeOverlap);
      const srcH = Math.max(1, ih - srcY);
      const dstH = Math.max(1, Math.round((srcH * targetW) / iw));
      return { img, srcX: 0, srcY, srcW: iw, srcH, dstH };
    });

    let rawTotalH = slices.reduce((sum, s) => sum + s.dstH, 0);
    let outW = targetW;
    let outH = rawTotalH;

    const hScale = outH > MAX_STITCH_HEIGHT ? MAX_STITCH_HEIGHT / outH : 1;
    const areaScale =
      outW * outH > MAX_STITCH_PIXELS
        ? Math.sqrt(MAX_STITCH_PIXELS / (outW * outH))
        : 1;
    const finalScale = Math.min(hScale, areaScale);

    if (finalScale < 1) {
      outW = Math.max(1, Math.round(outW * finalScale));
      outH = Math.max(1, Math.round(outH * finalScale));
    }

    const surface = Skia.Surface.MakeOffscreen(outW, outH);
    if (!surface) return pages[0]!;

    const canvas = surface.getCanvas();
    const paint = Skia.Paint();
    let cursorY = 0;

    for (let i = 0; i < slices.length; i += 1) {
      const s = slices[i]!;
      const scaledH =
        i === slices.length - 1
          ? Math.max(1, outH - cursorY)
          : Math.max(1, Math.round((s.dstH * outH) / rawTotalH));
      const srcRect = Skia.XYWHRect(s.srcX, s.srcY, s.srcW, s.srcH);
      const dstRect = Skia.XYWHRect(0, cursorY, outW, scaledH);
      canvas.drawImageRect(s.img, srcRect, dstRect, paint, false);
      cursorY += scaledH;
    }

    const snapshot = surface.makeImageSnapshot();
    const jpegFmt = skiaMod.ImageFormat?.JPEG ?? 3;
    const bytes = snapshot.encodeToBytes(jpegFmt, 88);

    const outFile = new FileCtor(
      cacheDir,
      `penny-long-receipt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`
    );
    outFile.write(bytes);

    paint.dispose?.();
    snapshot.dispose?.();
    surface.dispose?.();
    for (const img of decodedImages) {
      img.dispose?.();
    }

    return { uri: outFile.uri, width: outW, height: outH };
  } catch {
    for (const img of decodedImages) {
      try {
        img.dispose?.();
      } catch {
        // ignore dispose errors
      }
    }
    return pages[0]!;
  }
}
