const fs = require('fs');
const path = require('path');

const TARGETS = [
  // Philippines Banks (18 unique; mayabank reuses maya)
  { id: 'bdo', query: 'BDO Online', country: 'ph' },
  { id: 'bpi', query: 'BPI', country: 'ph' },
  { id: 'metrobank', query: 'Metrobank', country: 'ph' },
  { id: 'unionbank', query: 'UnionBank Online', country: 'ph' },
  { id: 'landbank', query: 'LANDBANK Mobile Banking', country: 'ph' },
  { id: 'securitybank', query: 'Security Bank', country: 'ph' },
  { id: 'rcbc', query: 'RCBC Pulz', country: 'ph' },
  { id: 'pnb', query: 'PNB Digital', country: 'ph' },
  { id: 'chinabank', query: 'My CBC', country: 'ph' },
  { id: 'eastwest', query: 'EasyWay EastWest', country: 'ph' },
  { id: 'psbank', query: 'PSBank Mobile', country: 'ph' },
  { id: 'seabank', query: 'SeaBank PH', country: 'ph' },
  { id: 'gotyme', query: 'GoTyme Bank', country: 'ph' },
  { id: 'cimb', query: 'CIMB Bank PH', country: 'ph' },
  { id: 'tonik', query: 'Tonik Digital Bank', country: 'ph' },
  { id: 'uno', query: 'UNO Digital Bank', country: 'ph' },
  { id: 'ownbank', query: 'OwnBank', country: 'ph' },
  { id: 'komo', query: 'Komo by EastWest', country: 'ph' },

  // Philippines E-Wallets (7)
  { id: 'gcash', query: 'GCash', country: 'ph' },
  { id: 'maya', query: 'Maya', country: 'ph' },
  { id: 'shopeepay', query: 'ShopeePay', country: 'ph' },
  { id: 'grabpay', query: 'Grab Superapp', country: 'ph' },
  { id: 'coinsph', query: 'Coins.ph', country: 'ph' },
  { id: 'palawanpay', query: 'PalawanPay', country: 'ph' },
  { id: 'starpay', query: 'Starpay', country: 'ph' },

  // Global Banks (10)
  { id: 'hsbc', query: 'HSBC Philippines', country: 'ph' },
  { id: 'citibank', query: 'Citi Mobile', country: 'us' },
  { id: 'sc', query: 'SC Mobile', country: 'sg' },
  { id: 'dbs', query: 'DBS digibank', country: 'sg' },
  { id: 'ocbc', query: 'OCBC Digital', country: 'sg' },
  { id: 'uob', query: 'UOB TMRW', country: 'sg' },
  { id: 'revolut', query: 'Revolut', country: 'gb' },
  { id: 'wise', query: 'Wise', country: 'gb' },
  { id: 'bofa', query: 'Bank of America Mobile Banking', country: 'us' },
  { id: 'capitalone', query: 'Capital One Mobile', country: 'us' },

  // Global E-Wallets (7)
  { id: 'paypal', query: 'PayPal', country: 'us' },
  { id: 'googlepay', query: 'Google Wallet', country: 'us' },
  { id: 'applepay', query: 'Apple Wallet', country: 'us' },
  { id: 'alipay', query: 'Alipay', country: 'us' },
  { id: 'wechatpay', query: 'WeChat', country: 'us' },
  { id: 'venmo', query: 'Venmo', country: 'us' },
  { id: 'payoneer', query: 'Payoneer', country: 'us' },
];

const OUT_DIR = path.join(__dirname, '..', 'assets', 'logos');

function isValidImage(buf) {
  if (!buf || buf.length < 2048) return false;
  // PNG: 89 50 4E 47
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  // JPEG: FF D8 FF
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  return isPng || isJpg;
}

function getFormat(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'PNG';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'JPG';
  return 'UNKNOWN';
}

async function fetchWithRetry(url, attempts = 3) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw lastErr;
}

async function processTarget(t) {
  const searchUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(t.query)}&country=${t.country}&entity=software&limit=2`;
  const res = await fetchWithRetry(searchUrl);
  const json = await res.json();
  const top = json.results && json.results[0];
  if (!top || !top.artworkUrl100) {
    throw new Error(`No App Store result for ${t.id} (${t.query})`);
  }

  const pngUrl = top.artworkUrl100.replace(/\/\d+x\d+bb\.(jpg|png)$/i, '/256x256bb.png');
  const jpgUrl = top.artworkUrl100.replace(/\/\d+x\d+bb\.(jpg|png)$/i, '/256x256bb.jpg');

  let buf;
  try {
    const imgRes = await fetchWithRetry(pngUrl, 2);
    buf = Buffer.from(await imgRes.arrayBuffer());
  } catch {
    const imgRes = await fetchWithRetry(jpgUrl, 2);
    buf = Buffer.from(await imgRes.arrayBuffer());
  }

  if (!isValidImage(buf)) {
    throw new Error(`Invalid image bytes for ${t.id} (${buf.length} bytes)`);
  }

  fs.writeFileSync(path.join(OUT_DIR, `${t.id}.png`), buf);
  return `${t.id}.png (${getFormat(buf)}, ${Math.round(buf.length / 1024)}KB) <- ${top.trackName}`;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const results = [];
  const failures = [];

  for (const t of TARGETS) {
    const outPath = path.join(OUT_DIR, `${t.id}.png`);
    if (fs.existsSync(outPath) && isValidImage(fs.readFileSync(outPath))) {
      results.push(`${t.id}.png (cached)`);
      continue;
    }
    try {
      const msg = await processTarget(t);
      results.push(msg);
      console.log('OK  ', msg);
    } catch (err) {
      failures.push({ id: t.id, reason: err?.message || String(err) });
      console.error('FAIL', t.id, err?.message || err);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }

  console.log(`\nDone: ${results.length}/${TARGETS.length} logos ready in assets/logos/`);
  if (failures.length > 0) {
    console.error('Failures:', failures);
    process.exitCode = 1;
  }
}

main();
