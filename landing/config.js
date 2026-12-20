// Central configuration for the Penny landing page and Android APK / iOS IPA downloads.
window.PENNY_CONFIG = {
  APP_NAME: 'Penny',
  APP_VERSION: '1.1.0',
  RELEASE_DATE: 'December 2026',
  MIN_ANDROID: 'Android 8.0+',
  MIN_IOS: 'iOS 15.1+',
  PACKAGE_ID: 'com.pennyfinance.app',
  LICENSE: 'MIT Open Source',

  // Android APK (built via EAS Build preview profile, live on Vercel)
  APK_FILENAME: 'penny-v1.1.0.apk',
  APK_SIZE_LABEL: '91.2 MB',
  APK_LOCAL_PATH: './downloads/penny-v1.1.0.apk',
  APK_EXTERNAL_URL: '',
  APK_SHA256: '403130beb944c045261c5d599978b9f5f2e6c9a05833d2382f38f08133a644f8',

  // iPhone Unsigned IPA (built free on GitHub Actions macos-latest; sideload with AltStore/SideStore/Sideloadly)
  IPA_FILENAME: 'penny-v1.1.0.ipa',
  IPA_SIZE_LABEL: '23.5 MB',
  IPA_LOCAL_PATH: './downloads/penny-v1.1.0.ipa',
  IPA_EXTERNAL_URL: 'https://github.com/Rowelkali/penny/releases/download/v1.1.0/penny-v1.1.0.ipa',
  IPA_SHA256: '0d2431ee84e128b43ba3cb5b912b33f84f327ee833402a4bdc63ed7f8e7e802b',

  GITHUB_URL: 'https://github.com/Rowelkali/penny',
  BUILD_APK_COMMAND: 'npx eas-cli@latest build --platform android --profile preview',
  IOS_WORKFLOW_FILE: '.github/workflows/build-ios-ipa.yml',
};
