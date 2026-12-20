const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// CRC32 helper for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}
function writePng(filePath, width, height, pixelFn) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter: None
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixelFn(x, y, width, height);
      const idx = rowStart + 1 + x * 4;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, png);
}

// Penny geometric brand mark: minimalist rounded coin with stylized "P" cut-out
function clamp(v, min = 0, max = 1) {
  return Math.max(min, Math.min(max, v));
}
function sdCircle(px, py, cx, cy, r) {
  return Math.hypot(px - cx, py - cy) - r;
}
function sdRoundBox(px, py, cx, cy, bx, by, r) {
  const dx = Math.abs(px - cx) - bx + r;
  const dy = Math.abs(py - cy) - by + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}
function blend(bg, fg, alpha) {
  const a = clamp(alpha);
  const outA = a + bg[3] / 255 * (1 - a);
  if (outA <= 0) return [0, 0, 0, 0];
  const r = Math.round((fg[0] * a + bg[0] * (bg[3] / 255) * (1 - a)) / outA);
  const g = Math.round((fg[1] * a + bg[1] * (bg[3] / 255) * (1 - a)) / outA);
  const b = Math.round((fg[2] * a + bg[2] * (bg[3] / 255) * (1 - a)) / outA);
  return [r, g, b, Math.round(outA * 255)];
}
function drawPennyMark(nx, ny, aa, opts) {
  // nx, ny in [-1, 1]
  const bg = opts.bg;
  const yellow = opts.markColor;
  const cutout = opts.cutoutColor;

  let color = bg;

  // Outer subtle glow/ring on full icon
  if (opts.withOuterRing) {
    const ringDist = Math.abs(sdCircle(nx, ny, 0, 0, 0.72)) - 0.018;
    const ringA = clamp(0.5 - ringDist / aa) * 0.22;
    color = blend(color, yellow, ringA);
  }

  // Main bright yellow coin circle
  const coinR = opts.coinRadius ?? 0.56;
  const coinDist = sdCircle(nx, ny, 0, 0, coinR);
  const coinA = clamp(0.5 - coinDist / aa);
  color = blend(color, yellow, coinA);

  // Stylized geometric "P" carved inside coin
  const stem = sdRoundBox(nx, ny, -0.11, 0.02, 0.075, 0.30, 0.035);
  const bowlOuter = sdRoundBox(nx, ny, 0.03, -0.10, 0.19, 0.175, 0.14);
  const bowlInner = sdRoundBox(nx, ny, 0.025, -0.10, 0.085, 0.072, 0.055);
  const pSolid = Math.min(stem, bowlOuter);
  const pShape = Math.max(pSolid, -bowlInner);
  const pA = clamp(0.5 - pShape / aa) * coinA;

  // Small accent coin dot bottom-right of P
  const dotDist = sdCircle(nx, ny, 0.16, 0.22, 0.055);
  const dotA = clamp(0.5 - dotDist / aa) * coinA;

  if (cutout[3] === 0) {
    // Monochrome transparent cutout
    const punch = clamp(Math.max(pA, dotA));
    color = [color[0], color[1], color[2], Math.round(color[3] * (1 - punch))];
  } else {
    color = blend(color, cutout, Math.max(pA, dotA));
  }
  return color;
}

const NAVY = [17, 26, 46, 255];      // #111A2E
const NAVY_CARD = [25, 36, 62, 255]; // #19243E
const YELLOW = [255, 246, 92, 255];  // #FFF65C
const TRANSPARENT = [0, 0, 0, 0];
const WHITE = [255, 255, 255, 255];

const outDir = path.join(__dirname, '..', 'assets', 'images');

// App icon (1024x1024)
writePng(path.join(outDir, 'icon.png'), 512, 512, (x, y, w, h) => {
  const nx = (x / (w - 1)) * 2 - 1;
  const ny = (y / (h - 1)) * 2 - 1;
  const grad = clamp(1 - Math.hypot(nx, ny + 0.2) * 0.65);
  const bg = [
    Math.round(NAVY[0] + (NAVY_CARD[0] - NAVY[0]) * grad),
    Math.round(NAVY[1] + (NAVY_CARD[1] - NAVY[1]) * grad),
    Math.round(NAVY[2] + (NAVY_CARD[2] - NAVY[2]) * grad),
    255,
  ];
  return drawPennyMark(nx, ny, 0.008, {
    bg,
    markColor: YELLOW,
    cutoutColor: NAVY,
    withOuterRing: true,
    coinRadius: 0.56,
  });
});

// Android adaptive icon background
writePng(path.join(outDir, 'android-icon-background.png'), 432, 432, (x, y, w, h) => {
  const nx = (x / (w - 1)) * 2 - 1;
  const ny = (y / (h - 1)) * 2 - 1;
  const grad = clamp(1 - Math.hypot(nx, ny + 0.25) * 0.7);
  return [
    Math.round(NAVY[0] + (NAVY_CARD[0] - NAVY[0]) * grad),
    Math.round(NAVY[1] + (NAVY_CARD[1] - NAVY[1]) * grad),
    Math.round(NAVY[2] + (NAVY_CARD[2] - NAVY[2]) * grad),
    255,
  ];
});

// Android adaptive icon foreground
writePng(path.join(outDir, 'android-icon-foreground.png'), 432, 432, (x, y, w, h) => {
  const nx = (x / (w - 1)) * 2 - 1;
  const ny = (y / (h - 1)) * 2 - 1;
  return drawPennyMark(nx, ny, 0.01, {
    bg: TRANSPARENT,
    markColor: YELLOW,
    cutoutColor: NAVY,
    withOuterRing: false,
    coinRadius: 0.44,
  });
});

// Android adaptive monochrome
writePng(path.join(outDir, 'android-icon-monochrome.png'), 432, 432, (x, y, w, h) => {
  const nx = (x / (w - 1)) * 2 - 1;
  const ny = (y / (h - 1)) * 2 - 1;
  return drawPennyMark(nx, ny, 0.01, {
    bg: TRANSPARENT,
    markColor: WHITE,
    cutoutColor: TRANSPARENT,
    withOuterRing: false,
    coinRadius: 0.44,
  });
});

// Splash icon
writePng(path.join(outDir, 'splash-icon.png'), 512, 512, (x, y, w, h) => {
  const nx = (x / (w - 1)) * 2 - 1;
  const ny = (y / (h - 1)) * 2 - 1;
  return drawPennyMark(nx, ny, 0.008, {
    bg: TRANSPARENT,
    markColor: YELLOW,
    cutoutColor: NAVY,
    withOuterRing: true,
    coinRadius: 0.56,
  });
});

// Favicon
writePng(path.join(outDir, 'favicon.png'), 64, 64, (x, y, w, h) => {
  const nx = (x / (w - 1)) * 2 - 1;
  const ny = (y / (h - 1)) * 2 - 1;
  return drawPennyMark(nx, ny, 0.05, {
    bg: NAVY,
    markColor: YELLOW,
    cutoutColor: NAVY,
    withOuterRing: false,
    coinRadius: 0.72,
  });
});

console.log('Generated Penny brand assets in assets/images/');
