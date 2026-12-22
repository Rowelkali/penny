// Central configuration for the Penny landing page and Android APK / iOS IPA downloads.
window.PENNY_CONFIG = {
  APP_NAME: 'Penny',
  APP_VERSION: '1.5.0',
  RELEASE_DATE: 'December 2026',
  MIN_ANDROID: 'Android 8.0+',
  MIN_IOS: 'iOS 17.0+',
  PACKAGE_ID: 'com.pennyfinance.app',
  LICENSE: 'MIT Open Source',

  // Android APK (built via EAS Build preview profile, live on Vercel)
  APK_FILENAME: 'penny-v1.5.0.apk',
  APK_SIZE_LABEL: '76.0 MB',
  APK_LOCAL_PATH: './downloads/penny-v1.5.0.apk',
  APK_EXTERNAL_URL: '',
  APK_SHA256: '3822cea4895c4be5f1643e746ac43beb4e982f0432c95d8ce95633446b1f499c',

  // iPhone Unsigned IPA (built free on GitHub Actions macos-latest; sideload with AltStore/SideStore/Sideloadly)
  IPA_FILENAME: 'penny-v1.5.0.ipa',
  IPA_SIZE_LABEL: '28.2 MB',
  IPA_LOCAL_PATH: './downloads/penny-v1.5.0.ipa',
  IPA_EXTERNAL_URL: 'https://github.com/Rowelkali/penny/releases/download/v1.5.0/penny-v1.5.0.ipa',
  IPA_SHA256: 'b0d97fa3fa9a1237a356b1d67ce8fd3e707b3fbd755de59d5b492d7717c4bdf3',

  GITHUB_URL: 'https://github.com/Rowelkali/penny',
  BUILD_APK_COMMAND: 'npx eas-cli@latest build --platform android --profile preview',
  IOS_WORKFLOW_FILE: '.github/workflows/build-ios-ipa.yml',
};
