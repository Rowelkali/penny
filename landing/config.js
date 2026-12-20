// Central configuration for the Penny landing page and Android APK / iOS IPA downloads.
window.PENNY_CONFIG = {
  APP_NAME: 'Penny',
  APP_VERSION: '1.0.0',
  RELEASE_DATE: 'December 2026',
  MIN_ANDROID: 'Android 8.0+',
  MIN_IOS: 'iOS 15.1+',
  PACKAGE_ID: 'com.pennyfinance.app',
  LICENSE: 'MIT Open Source',

  // Android APK (built via EAS Build preview profile, live on Vercel)
  APK_FILENAME: 'penny-v1.0.0.apk',
  APK_SIZE_LABEL: '81.3 MB',
  APK_LOCAL_PATH: './downloads/penny-v1.0.0.apk',
  APK_EXTERNAL_URL: '',
  APK_SHA256: 'c681dc1be738e175a5778b29f4cf21953a316a23485c3088cda331348947aff7',

  // iPhone Unsigned IPA (built free on GitHub Actions macos-latest; sideload with AltStore/SideStore/Sideloadly)
  IPA_FILENAME: 'penny-v1.0.0.ipa',
  IPA_SIZE_LABEL: '22.2 MB',
  IPA_LOCAL_PATH: './downloads/penny-v1.0.0.ipa',
  IPA_EXTERNAL_URL: 'https://github.com/Rowelkali/penny/releases/download/v1.0.0/penny-v1.0.0.ipa',
  IPA_SHA256: '683cb22e651cbb02f6f9cedf86bf901b5c99ef09620fea6770834979a3b8eda9',

  GITHUB_URL: 'https://github.com/Rowelkali/penny',
  BUILD_APK_COMMAND: 'npx eas-cli@latest build --platform android --profile preview',
  IOS_WORKFLOW_FILE: '.github/workflows/build-ios-ipa.yml',
};
