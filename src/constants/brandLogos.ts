import type { ImageSourcePropType } from 'react-native';

/**
 * Static offline require() map for bundled third-party bank & e-wallet logos.
 * Kept separate from wallets.ts so Node/Jest unit tests can import presets
 * without trying to resolve PNG assets.
 *
 * See docs/TRADEMARKS.md for trademark attribution.
 */
export const BRAND_LOGOS: Readonly<Record<string, ImageSourcePropType>> = {
  // Philippines Banks
  bdo: require('../../assets/logos/bdo.png'),
  bpi: require('../../assets/logos/bpi.png'),
  metrobank: require('../../assets/logos/metrobank.png'),
  unionbank: require('../../assets/logos/unionbank.png'),
  landbank: require('../../assets/logos/landbank.png'),
  securitybank: require('../../assets/logos/securitybank.png'),
  rcbc: require('../../assets/logos/rcbc.png'),
  pnb: require('../../assets/logos/pnb.png'),
  chinabank: require('../../assets/logos/chinabank.png'),
  eastwest: require('../../assets/logos/eastwest.png'),
  psbank: require('../../assets/logos/psbank.png'),
  seabank: require('../../assets/logos/seabank.png'),
  gotyme: require('../../assets/logos/gotyme.png'),
  cimb: require('../../assets/logos/cimb.png'),
  tonik: require('../../assets/logos/tonik.png'),
  mayabank: require('../../assets/logos/maya.png'),
  uno: require('../../assets/logos/uno.png'),
  ownbank: require('../../assets/logos/ownbank.png'),
  komo: require('../../assets/logos/komo.png'),

  // Philippines E-Wallets
  gcash: require('../../assets/logos/gcash.png'),
  maya: require('../../assets/logos/maya.png'),
  shopeepay: require('../../assets/logos/shopeepay.png'),
  grabpay: require('../../assets/logos/grabpay.png'),
  coinsph: require('../../assets/logos/coinsph.png'),
  palawanpay: require('../../assets/logos/palawanpay.png'),
  starpay: require('../../assets/logos/starpay.png'),

  // Global Banks
  hsbc: require('../../assets/logos/hsbc.png'),
  citibank: require('../../assets/logos/citibank.png'),
  sc: require('../../assets/logos/sc.png'),
  dbs: require('../../assets/logos/dbs.png'),
  ocbc: require('../../assets/logos/ocbc.png'),
  uob: require('../../assets/logos/uob.png'),
  revolut: require('../../assets/logos/revolut.png'),
  wise: require('../../assets/logos/wise.png'),
  bofa: require('../../assets/logos/bofa.png'),
  capitalone: require('../../assets/logos/capitalone.png'),

  // Global E-Wallets
  paypal: require('../../assets/logos/paypal.png'),
  googlepay: require('../../assets/logos/googlepay.png'),
  applepay: require('../../assets/logos/applepay.png'),
  alipay: require('../../assets/logos/alipay.png'),
  wechatpay: require('../../assets/logos/wechatpay.png'),
  venmo: require('../../assets/logos/venmo.png'),
  payoneer: require('../../assets/logos/payoneer.png'),
};

export function getBrandLogoSource(presetId: string): ImageSourcePropType | undefined {
  return BRAND_LOGOS[presetId];
}
