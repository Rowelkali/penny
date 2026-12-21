import type { ThemeOption } from '@/types/models';

export interface ColorPalette {
  isDark: boolean;
  primaryBg: string;
  secondaryBg: string;
  cardBg: string;
  cardBgMuted: string;
  elevatedSurface: string;
  tabBarBg: string;
  tabBarActiveBg: string;
  tabBarActiveIcon: string;
  tabBarInactiveIcon: string;
  cardBorder: string;
  divider: string;
  primaryYellow: string;
  primaryYellowDim: string;
  onYellow: string;
  onYellowMuted: string;
  accentText: string;
  heroBadgeBg: string;
  heroBadgeSubText: string;
  heroBadgeIncome: string;
  heroBadgeExpense: string;
  primaryText: string;
  secondaryText: string;
  mutedText: string;
  income: string;
  incomeBg: string;
  expense: string;
  expenseBg: string;
  warning: string;
  warningBg: string;
  chartBlue: string;
  chartPurple: string;
  chartOrange: string;
  chartGridLine: string;
  chartCrosshair: string;
  chartTooltipBg: string;
  chartTooltipText: string;
  rangeActiveBg: string;
  rangeActiveText: string;
  white: string;
  overlay: string;
  danger: string;
  dangerBg: string;
}

export const NAVY_PALETTE: ColorPalette = {
  isDark: true,
  primaryBg: '#111A2E',
  secondaryBg: '#17223A',
  cardBg: '#232F50',
  cardBgMuted: '#1B2742',
  elevatedSurface: '#293654',
  tabBarBg: '#19233C',
  tabBarActiveBg: '#FFFFFF',
  tabBarActiveIcon: '#111A2E',
  tabBarInactiveIcon: '#F5F7FC',
  cardBorder: 'rgba(255, 255, 255, 0.06)',
  divider: 'rgba(165, 176, 200, 0.14)',
  primaryYellow: '#FFF65C',
  primaryYellowDim: 'rgba(255, 246, 92, 0.16)',
  onYellow: '#111A2E',
  onYellowMuted: '#3E4326',
  accentText: '#FFF65C',
  heroBadgeBg: '#111A2E',
  heroBadgeSubText: '#A5B0C8',
  heroBadgeIncome: '#64D891',
  heroBadgeExpense: '#F16E86',
  primaryText: '#F5F7FC',
  secondaryText: '#A5B0C8',
  mutedText: '#72809E',
  income: '#64D891',
  incomeBg: 'rgba(100, 216, 145, 0.16)',
  expense: '#F16E86',
  expenseBg: 'rgba(241, 110, 134, 0.16)',
  warning: '#FFB74D',
  warningBg: 'rgba(255, 183, 77, 0.16)',
  chartBlue: '#28A7E0',
  chartPurple: '#CE82CD',
  chartOrange: '#FF984B',
  chartGridLine: 'rgba(165, 176, 200, 0.14)',
  chartCrosshair: 'rgba(255, 255, 255, 0.25)',
  chartTooltipBg: '#FFFFFF',
  chartTooltipText: '#111A2E',
  rangeActiveBg: '#FFFFFF',
  rangeActiveText: '#111A2E',
  white: '#FFFFFF',
  overlay: 'rgba(8, 13, 24, 0.72)',
  danger: '#FF5C77',
  dangerBg: 'rgba(255, 92, 119, 0.16)',
};

export const OLED_PALETTE: ColorPalette = {
  ...NAVY_PALETTE,
  primaryBg: '#080D18',
  secondaryBg: '#0E1525',
  cardBg: '#161F36',
  cardBgMuted: '#11192D',
  elevatedSurface: '#1D2945',
  tabBarBg: '#10182B',
  cardBorder: 'rgba(255, 255, 255, 0.08)',
};

export const LIGHT_PALETTE: ColorPalette = {
  isDark: false,
  primaryBg: '#F4F6FB',
  secondaryBg: '#E9EEF7',
  cardBg: '#FFFFFF',
  cardBgMuted: '#EDF1F9',
  elevatedSurface: '#E5ECF6',
  tabBarBg: '#FFFFFF',
  tabBarActiveBg: '#111A2E',
  tabBarActiveIcon: '#FFFFFF',
  tabBarInactiveIcon: '#5B6B8A',
  cardBorder: 'rgba(17, 26, 46, 0.11)',
  divider: 'rgba(17, 26, 46, 0.12)',
  primaryYellow: '#FFF65C',
  primaryYellowDim: 'rgba(255, 246, 92, 0.34)',
  onYellow: '#111A2E',
  onYellowMuted: '#3E4326',
  accentText: '#1D3557',
  heroBadgeBg: '#111A2E',
  heroBadgeSubText: '#A5B0C8',
  heroBadgeIncome: '#64D891',
  heroBadgeExpense: '#F16E86',
  primaryText: '#111A2E',
  secondaryText: '#4E5D7C',
  mutedText: '#7D8BA6',
  income: '#16A34A',
  incomeBg: 'rgba(22, 163, 74, 0.12)',
  expense: '#E11D48',
  expenseBg: 'rgba(225, 29, 72, 0.12)',
  warning: '#D97706',
  warningBg: 'rgba(217, 119, 6, 0.14)',
  chartBlue: '#0284C7',
  chartPurple: '#A855F7',
  chartOrange: '#EA580C',
  chartGridLine: 'rgba(17, 26, 46, 0.10)',
  chartCrosshair: 'rgba(17, 26, 46, 0.28)',
  chartTooltipBg: '#111A2E',
  chartTooltipText: '#F5F7FC',
  rangeActiveBg: '#111A2E',
  rangeActiveText: '#FFFFFF',
  white: '#FFFFFF',
  overlay: 'rgba(17, 26, 46, 0.48)',
  danger: '#DC2626',
  dangerBg: 'rgba(220, 38, 38, 0.12)',
};

export function getPalette(theme: ThemeOption): ColorPalette {
  if (theme === 'oled') return OLED_PALETTE;
  if (theme === 'light') return LIGHT_PALETTE;
  return NAVY_PALETTE; // Deep Navy remains the default theme
}
