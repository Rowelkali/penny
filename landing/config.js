// Central configuration for the Penny landing page and Android APK / iOS IPA downloads.
window.PENNY_CONFIG = {
  APP_NAME: 'Penny',
  APP_VERSION: '1.4.0',
  RELEASE_DATE: 'December 2026',
  MIN_ANDROID: 'Android 8.0+',
  MIN_IOS: 'iOS 17.0+',
  PACKAGE_ID: 'com.pennyfinance.app',
  LICENSE: 'MIT Open Source',

  // Android APK (built via EAS Build preview profile, live on Vercel)
  APK_FILENAME: 'penny-v1.4.0.apk',
  APK_SIZE_LABEL: '75.8 MB',
  APK_LOCAL_PATH: './downloads/penny-v1.4.0.apk',
  APK_EXTERNAL_URL: '',
  APK_SHA256: '4f5a10c99034cd1e407a07f0dec4881d22a4625d445d5fe92b4579e66c41e41e',

  // iPhone Unsigned IPA (built free on GitHub Actions macos-latest; sideload with AltStore/SideStore/Sideloadly)
  IPA_FILENAME: 'penny-v1.4.0.ipa',
  IPA_SIZE_LABEL: '28.1 MB',
  IPA_LOCAL_PATH: './downloads/penny-v1.4.0.ipa',
  IPA_EXTERNAL_URL: 'https://github.com/Rowelkali/penny/releases/download/v1.4.0/penny-v1.4.0.ipa',
  IPA_SHA256: 'da4b0d63fd464c436e6eb9f4489969c0a188f681b623a1ff38d2d833d3a176e0',

  GITHUB_URL: 'https://github.com/Rowelkali/penny',
  BUILD_APK_COMMAND: 'npx eas-cli@latest build --platform android --profile preview',
  IOS_WORKFLOW_FILE: '.github/workflows/build-ios-ipa.yml',
};
