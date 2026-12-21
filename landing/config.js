// Central configuration for the Penny landing page and Android APK / iOS IPA downloads.
window.PENNY_CONFIG = {
  APP_NAME: 'Penny',
  APP_VERSION: '1.2.0',
  RELEASE_DATE: 'December 2026',
  MIN_ANDROID: 'Android 8.0+',
  MIN_IOS: 'iOS 17.0+',
  PACKAGE_ID: 'com.pennyfinance.app',
  LICENSE: 'MIT Open Source',

  // Android APK (built via EAS Build preview profile, live on Vercel)
  APK_FILENAME: 'penny-v1.2.0.apk',
  APK_SIZE_LABEL: '87.1 MB',
  APK_LOCAL_PATH: './downloads/penny-v1.2.0.apk',
  APK_EXTERNAL_URL: '',
  APK_SHA256: '93ca1839b988779354d782904edff2a4a6e4fa7ebbe4e3f90a01425b408e06ff',

  // iPhone Unsigned IPA (built free on GitHub Actions macos-latest; sideload with AltStore/SideStore/Sideloadly)
  IPA_FILENAME: 'penny-v1.2.0.ipa',
  IPA_SIZE_LABEL: '29.4 MB',
  IPA_LOCAL_PATH: './downloads/penny-v1.2.0.ipa',
  IPA_EXTERNAL_URL: 'https://github.com/Rowelkali/penny/releases/download/v1.2.0/penny-v1.2.0.ipa',
  IPA_SHA256: 'c63b6d1bbea7dac669ddfb038c13863dcf8cc8b71850248147a7c52bb3b47803',

  GITHUB_URL: 'https://github.com/Rowelkali/penny',
  BUILD_APK_COMMAND: 'npx eas-cli@latest build --platform android --profile preview',
  IOS_WORKFLOW_FILE: '.github/workflows/build-ios-ipa.yml',
};
