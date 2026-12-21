// Central configuration for the Penny landing page and Android APK / iOS IPA downloads.
window.PENNY_CONFIG = {
  APP_NAME: 'Penny',
  APP_VERSION: '1.3.0',
  RELEASE_DATE: 'December 2026',
  MIN_ANDROID: 'Android 8.0+',
  MIN_IOS: 'iOS 17.0+',
  PACKAGE_ID: 'com.pennyfinance.app',
  LICENSE: 'MIT Open Source',

  // Android APK (built via EAS Build preview profile, live on Vercel)
  APK_FILENAME: 'penny-v1.3.0.apk',
  APK_SIZE_LABEL: '75.8 MB',
  APK_LOCAL_PATH: './downloads/penny-v1.3.0.apk',
  APK_EXTERNAL_URL: '',
  APK_SHA256: 'bff749a04844efb6a48bea88e511c6c59a6a032f25fb2f70f6879d65c1ff5bfd',

  // iPhone Unsigned IPA (built free on GitHub Actions macos-latest; sideload with AltStore/SideStore/Sideloadly)
  IPA_FILENAME: 'penny-v1.3.0.ipa',
  IPA_SIZE_LABEL: '28.1 MB',
  IPA_LOCAL_PATH: './downloads/penny-v1.3.0.ipa',
  IPA_EXTERNAL_URL: 'https://github.com/Rowelkali/penny/releases/download/v1.3.0/penny-v1.3.0.ipa',
  IPA_SHA256: '05555f4691e87a57090a8d1eca8d081ec33ffc014f1b88656dd4476f6adb55af',

  GITHUB_URL: 'https://github.com/Rowelkali/penny',
  BUILD_APK_COMMAND: 'npx eas-cli@latest build --platform android --profile preview',
  IOS_WORKFLOW_FILE: '.github/workflows/build-ios-ipa.yml',
};
