// Central configuration for the Penny landing page and Android APK / iOS IPA downloads.
window.PENNY_CONFIG = {
  APP_NAME: 'Penny',
  APP_VERSION: '1.5.3',
  RELEASE_DATE: 'December 2026',
  MIN_ANDROID: 'Android 8.0+',
  MIN_IOS: 'iOS 17.0+',
  PACKAGE_ID: 'com.pennyfinance.app',
  LICENSE: 'MIT Open Source',

  // Android APK (built via EAS Build preview profile, live on Vercel)
  APK_FILENAME: 'penny-v1.5.3.apk',
  APK_SIZE_LABEL: '76.1 MB',
  APK_LOCAL_PATH: './downloads/penny-v1.5.3.apk',
  APK_EXTERNAL_URL: '',
  APK_SHA256: '9f9141b7974e0cd5fa00f192e0aebd941b0e2b7ee0ba1aacddd818e30de89643',

  // iPhone Unsigned IPA (built free on GitHub Actions macos-latest; sideload with AltStore/SideStore/Sideloadly)
  IPA_FILENAME: 'penny-v1.5.3.ipa',
  IPA_SIZE_LABEL: '28.2 MB',
  IPA_LOCAL_PATH: './downloads/penny-v1.5.3.ipa',
  IPA_EXTERNAL_URL: 'https://github.com/Rowelkali/penny/releases/download/v1.5.3/penny-v1.5.3.ipa',
  IPA_SHA256: 'eaa3ebd32aa7aee4a714058b9fe183c458cdd31215b662992f334297bc9821f1',

  GITHUB_URL: 'https://github.com/Rowelkali/penny',
  BUILD_APK_COMMAND: 'npx eas-cli@latest build --platform android --profile preview',
  IOS_WORKFLOW_FILE: '.github/workflows/build-ios-ipa.yml',
};
