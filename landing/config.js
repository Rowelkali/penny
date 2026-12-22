// Central configuration for the Penny landing page and Android APK / iOS IPA downloads.
window.PENNY_CONFIG = {
  APP_NAME: 'Penny',
  APP_VERSION: '1.5.2',
  RELEASE_DATE: 'December 2026',
  MIN_ANDROID: 'Android 8.0+',
  MIN_IOS: 'iOS 17.0+',
  PACKAGE_ID: 'com.pennyfinance.app',
  LICENSE: 'MIT Open Source',

  // Android APK (built via EAS Build preview profile, live on Vercel)
  APK_FILENAME: 'penny-v1.5.2.apk',
  APK_SIZE_LABEL: '76.0 MB',
  APK_LOCAL_PATH: './downloads/penny-v1.5.2.apk',
  APK_EXTERNAL_URL: '',
  APK_SHA256: 'b6f175939f830a60f650ce98c3f295f1abdb9eda7d4b2e7d8b581b4805cfc74f',

  // iPhone Unsigned IPA (built free on GitHub Actions macos-latest; sideload with AltStore/SideStore/Sideloadly)
  IPA_FILENAME: 'penny-v1.5.2.ipa',
  IPA_SIZE_LABEL: '28.2 MB',
  IPA_LOCAL_PATH: './downloads/penny-v1.5.2.ipa',
  IPA_EXTERNAL_URL: 'https://github.com/Rowelkali/penny/releases/download/v1.5.2/penny-v1.5.2.ipa',
  IPA_SHA256: '5959b8be4c306782ba26ffa7a047096fc5f94c90ffe925d8a899f9d18b5e1e36',

  GITHUB_URL: 'https://github.com/Rowelkali/penny',
  BUILD_APK_COMMAND: 'npx eas-cli@latest build --platform android --profile preview',
  IOS_WORKFLOW_FILE: '.github/workflows/build-ios-ipa.yml',
};
