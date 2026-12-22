// Central configuration for the Penny landing page and Android APK / iOS IPA downloads.
window.PENNY_CONFIG = {
  APP_NAME: 'Penny',
  APP_VERSION: '1.5.1',
  RELEASE_DATE: 'December 2026',
  MIN_ANDROID: 'Android 8.0+',
  MIN_IOS: 'iOS 17.0+',
  PACKAGE_ID: 'com.pennyfinance.app',
  LICENSE: 'MIT Open Source',

  // Android APK (built via EAS Build preview profile, live on Vercel)
  APK_FILENAME: 'penny-v1.5.1.apk',
  APK_SIZE_LABEL: '76.0 MB',
  APK_LOCAL_PATH: './downloads/penny-v1.5.1.apk',
  APK_EXTERNAL_URL: '',
  APK_SHA256: 'a3d5e1d1d2d2ce0976aa4a6a93536a469a3397353daa46213a57f8221c9a8653',

  // iPhone Unsigned IPA (built free on GitHub Actions macos-latest; sideload with AltStore/SideStore/Sideloadly)
  IPA_FILENAME: 'penny-v1.5.1.ipa',
  IPA_SIZE_LABEL: '28.2 MB',
  IPA_LOCAL_PATH: './downloads/penny-v1.5.1.ipa',
  IPA_EXTERNAL_URL: 'https://github.com/Rowelkali/penny/releases/download/v1.5.1/penny-v1.5.1.ipa',
  IPA_SHA256: '5458eec376a4e176fa5e53e9960aafd21bfc48d98466a8c9f2d06b7f0f6a3f41',

  GITHUB_URL: 'https://github.com/Rowelkali/penny',
  BUILD_APK_COMMAND: 'npx eas-cli@latest build --platform android --profile preview',
  IOS_WORKFLOW_FILE: '.github/workflows/build-ios-ipa.yml',
};
