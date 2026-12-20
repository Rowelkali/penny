import type { AccountType } from '@/types/models';

export type PresetRegion = 'PH' | 'Global';

export interface WalletTypeMeta {
  type: AccountType;
  label: string;
  description: string;
  defaultIcon: string;
  defaultColor: string;
}

export interface WalletPreset {
  id: string;
  name: string;
  shortCode: string;
  accountType: AccountType;
  region: PresetRegion;
  icon: string;
  color: string;
  textColor?: string;
}

export const WALLET_TYPES: readonly WalletTypeMeta[] = [
  {
    type: 'cash',
    label: 'Cash Wallet',
    description: 'Physical bills and coins',
    defaultIcon: 'cash-bills',
    defaultColor: '#22C55E',
  },
  {
    type: 'bank',
    label: 'Bank Account',
    description: 'Checking or payroll account',
    defaultIcon: 'landmark',
    defaultColor: '#28A7E0',
  },
  {
    type: 'ewallet',
    label: 'E-Wallet',
    description: 'Digital wallet balance',
    defaultIcon: 'smartphone',
    defaultColor: '#CE82CD',
  },
  {
    type: 'savings',
    label: 'Savings',
    description: 'Dedicated reserve funds',
    defaultIcon: 'piggy-bank',
    defaultColor: '#FFF65C',
  },
  {
    type: 'other',
    label: 'Other',
    description: 'Custom manual account',
    defaultIcon: 'wallet',
    defaultColor: '#FF984B',
  },
] as const;

export const WALLET_ICONS: readonly string[] = [
  'cash-bills',
  'wallet',
  'landmark',
  'smartphone',
  'piggy-bank',
  'credit-card',
  'coins',
  'vault',
  'briefcase',
] as const;

export const CASH_PRESETS: readonly WalletPreset[] = [
  { id: 'cash-wallet', name: 'Cash Wallet', shortCode: 'CASH', accountType: 'cash', region: 'Global', icon: 'cash-bills', color: '#22C55E' },
  { id: 'petty-cash', name: 'Petty Cash', shortCode: 'PC', accountType: 'cash', region: 'Global', icon: 'coins', color: '#FF984B' },
  { id: 'coin-jar', name: 'Coin Jar', shortCode: 'JAR', accountType: 'cash', region: 'Global', icon: 'piggy-bank', color: '#EAB308' },
  { id: 'travel-cash', name: 'Travel Cash', shortCode: 'TRV', accountType: 'cash', region: 'Global', icon: 'wallet', color: '#28A7E0' },
] as const;

export const BANK_PRESETS: readonly WalletPreset[] = [
  // Philippines (19)
  { id: 'bdo', name: 'BDO', shortCode: 'BDO', accountType: 'bank', region: 'PH', icon: 'preset:bdo', color: '#004C97' },
  { id: 'bpi', name: 'BPI', shortCode: 'BPI', accountType: 'bank', region: 'PH', icon: 'preset:bpi', color: '#B11116' },
  { id: 'metrobank', name: 'Metrobank', shortCode: 'MB', accountType: 'bank', region: 'PH', icon: 'preset:metrobank', color: '#0033A0' },
  { id: 'unionbank', name: 'UnionBank', shortCode: 'UB', accountType: 'bank', region: 'PH', icon: 'preset:unionbank', color: '#FF6A00' },
  { id: 'landbank', name: 'LandBank', shortCode: 'LBP', accountType: 'bank', region: 'PH', icon: 'preset:landbank', color: '#007A33' },
  { id: 'securitybank', name: 'Security Bank', shortCode: 'SB', accountType: 'bank', region: 'PH', icon: 'preset:securitybank', color: '#00529B' },
  { id: 'rcbc', name: 'RCBC', shortCode: 'RCBC', accountType: 'bank', region: 'PH', icon: 'preset:rcbc', color: '#005EB8' },
  { id: 'pnb', name: 'PNB', shortCode: 'PNB', accountType: 'bank', region: 'PH', icon: 'preset:pnb', color: '#1B365D' },
  { id: 'chinabank', name: 'China Bank', shortCode: 'CBC', accountType: 'bank', region: 'PH', icon: 'preset:chinabank', color: '#C8102E' },
  { id: 'eastwest', name: 'EastWest Bank', shortCode: 'EW', accountType: 'bank', region: 'PH', icon: 'preset:eastwest', color: '#6D2077' },
  { id: 'psbank', name: 'PSBank', shortCode: 'PSB', accountType: 'bank', region: 'PH', icon: 'preset:psbank', color: '#002F6C' },
  { id: 'seabank', name: 'SeaBank', shortCode: 'SEA', accountType: 'bank', region: 'PH', icon: 'preset:seabank', color: '#F26522' },
  { id: 'gotyme', name: 'GoTyme Bank', shortCode: 'GT', accountType: 'bank', region: 'PH', icon: 'preset:gotyme', color: '#00B8B0' },
  { id: 'cimb', name: 'CIMB Bank', shortCode: 'CIMB', accountType: 'bank', region: 'PH', icon: 'preset:cimb', color: '#EC1C24' },
  { id: 'tonik', name: 'Tonik', shortCode: 'TNK', accountType: 'bank', region: 'PH', icon: 'preset:tonik', color: '#6C2BD9' },
  { id: 'mayabank', name: 'Maya Bank', shortCode: 'MBK', accountType: 'bank', region: 'PH', icon: 'preset:mayabank', color: '#00B26A' },
  { id: 'uno', name: 'UNO Digital Bank', shortCode: 'UNO', accountType: 'bank', region: 'PH', icon: 'preset:uno', color: '#D97706' },
  { id: 'ownbank', name: 'OwnBank', shortCode: 'OWN', accountType: 'bank', region: 'PH', icon: 'preset:ownbank', color: '#0EA5E9' },
  { id: 'komo', name: 'Komo', shortCode: 'KMO', accountType: 'bank', region: 'PH', icon: 'preset:komo', color: '#0D9488' },

  // Global (10)
  { id: 'hsbc', name: 'HSBC', shortCode: 'HSBC', accountType: 'bank', region: 'Global', icon: 'preset:hsbc', color: '#DB0011' },
  { id: 'citibank', name: 'Citibank', shortCode: 'CITI', accountType: 'bank', region: 'Global', icon: 'preset:citibank', color: '#003B70' },
  { id: 'sc', name: 'Standard Chartered', shortCode: 'SC', accountType: 'bank', region: 'Global', icon: 'preset:sc', color: '#0072AA' },
  { id: 'dbs', name: 'DBS', shortCode: 'DBS', accountType: 'bank', region: 'Global', icon: 'preset:dbs', color: '#E31837' },
  { id: 'ocbc', name: 'OCBC', shortCode: 'OCBC', accountType: 'bank', region: 'Global', icon: 'preset:ocbc', color: '#D71920' },
  { id: 'uob', name: 'UOB', shortCode: 'UOB', accountType: 'bank', region: 'Global', icon: 'preset:uob', color: '#0033A0' },
  { id: 'revolut', name: 'Revolut', shortCode: 'REV', accountType: 'bank', region: 'Global', icon: 'preset:revolut', color: '#191C1F' },
  { id: 'wise', name: 'Wise', shortCode: 'WISE', accountType: 'bank', region: 'Global', icon: 'preset:wise', color: '#37517E' },
  { id: 'bofa', name: 'Bank of America', shortCode: 'BOA', accountType: 'bank', region: 'Global', icon: 'preset:bofa', color: '#012169' },
  { id: 'capitalone', name: 'Capital One', shortCode: 'C1', accountType: 'bank', region: 'Global', icon: 'preset:capitalone', color: '#004879' },
] as const;

export const EWALLET_PRESETS: readonly WalletPreset[] = [
  // Philippines (7)
  { id: 'gcash', name: 'GCash', shortCode: 'G', accountType: 'ewallet', region: 'PH', icon: 'preset:gcash', color: '#007DFE' },
  { id: 'maya', name: 'Maya', shortCode: 'M', accountType: 'ewallet', region: 'PH', icon: 'preset:maya', color: '#00B86B' },
  { id: 'shopeepay', name: 'ShopeePay', shortCode: 'SP', accountType: 'ewallet', region: 'PH', icon: 'preset:shopeepay', color: '#EE4D2D' },
  { id: 'grabpay', name: 'GrabPay', shortCode: 'GP', accountType: 'ewallet', region: 'PH', icon: 'preset:grabpay', color: '#00B14F' },
  { id: 'coinsph', name: 'Coins.ph', shortCode: 'C', accountType: 'ewallet', region: 'PH', icon: 'preset:coinsph', color: '#1C5CFF' },
  { id: 'palawanpay', name: 'PalawanPay', shortCode: 'PP', accountType: 'ewallet', region: 'PH', icon: 'preset:palawanpay', color: '#CA8A04' },
  { id: 'starpay', name: 'Starpay', shortCode: 'SP★', accountType: 'ewallet', region: 'PH', icon: 'preset:starpay', color: '#4F46E5' },

  // Global (7)
  { id: 'paypal', name: 'PayPal', shortCode: 'PP', accountType: 'ewallet', region: 'Global', icon: 'preset:paypal', color: '#0070BA' },
  { id: 'googlepay', name: 'Google Pay', shortCode: 'GPay', accountType: 'ewallet', region: 'Global', icon: 'preset:googlepay', color: '#2563EB' },
  { id: 'applepay', name: 'Apple Pay', shortCode: 'Pay', accountType: 'ewallet', region: 'Global', icon: 'preset:applepay', color: '#1E293B' },
  { id: 'alipay', name: 'Alipay', shortCode: 'Ali', accountType: 'ewallet', region: 'Global', icon: 'preset:alipay', color: '#1677FF' },
  { id: 'wechatpay', name: 'WeChat Pay', shortCode: 'WC', accountType: 'ewallet', region: 'Global', icon: 'preset:wechatpay', color: '#07C160' },
  { id: 'venmo', name: 'Venmo', shortCode: 'V', accountType: 'ewallet', region: 'Global', icon: 'preset:venmo', color: '#008CFF' },
  { id: 'payoneer', name: 'Payoneer', shortCode: 'PY', accountType: 'ewallet', region: 'Global', icon: 'preset:payoneer', color: '#FF4800' },
] as const;

export const ALL_WALLET_PRESETS: readonly WalletPreset[] = [
  ...CASH_PRESETS,
  ...BANK_PRESETS,
  ...EWALLET_PRESETS,
];

const PRESET_ICON_MAP = new Map<string, WalletPreset>(
  ALL_WALLET_PRESETS.filter((p) => p.icon.startsWith('preset:')).map((p) => [p.icon, p])
);

export function getWalletPresetByIcon(iconKey: string): WalletPreset | undefined {
  return PRESET_ICON_MAP.get(iconKey);
}

export function getWalletTypeMeta(type: AccountType): WalletTypeMeta {
  return WALLET_TYPES.find((w) => w.type === type) ?? WALLET_TYPES[0]!;
}
