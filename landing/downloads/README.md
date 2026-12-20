# Penny Mobile Downloads (Android APK & iOS IPA)

## 1. Android APK (Signed)
Built via EAS Build (`preview` profile, `arm64-v8a` & `armeabi-v7a`):
```bash
npm run build:apk
```
Place at `landing/downloads/penny-v1.0.0.apk` or set `APK_EXTERNAL_URL` in `landing/config.js`.

## 2. iPhone Unsigned IPA ($0 Cost — No Paid Apple Developer Account Required)
Compiling an iOS `.ipa` requires macOS + Xcode. Penny includes a **free GitHub Actions workflow** at `.github/workflows/build-ios-ipa.yml` that runs on `macos-latest` (free for public GitHub repositories):

1. Push this repository to a **public GitHub repository**.
2. Open **Actions → Build Unsigned iOS IPA (Free) → Run workflow** (or push a `v1.0.0` tag to auto-create a GitHub Release with the `.ipa`).
3. Download `penny-v1.0.0.ipa` from the workflow artifact (or GitHub Release).
4. Place it at `landing/downloads/penny-v1.0.0.ipa` **OR** paste the GitHub Release URL into `IPA_EXTERNAL_URL` in `landing/config.js`, optionally paste its SHA-256 into `IPA_SHA256`, and redeploy Vercel (`vercel deploy --prod --cwd landing`).

iPhone users can install the unsigned `.ipa` for free using **AltStore**, **SideStore**, or **Sideloadly** with a free Apple ID.
