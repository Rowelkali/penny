import type { CategoryType } from '@/types/models';

export interface SeedCategory {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
}

export const DEFAULT_EXPENSE_CATEGORIES: readonly SeedCategory[] = [
  { id: 'cat_rent', name: 'Rent', type: 'expense', icon: 'home', color: '#28A7E0' },
  { id: 'cat_education', name: 'Education', type: 'expense', icon: 'graduation-cap', color: '#CE82CD' },
  { id: 'cat_transport', name: 'Transport', type: 'expense', icon: 'car', color: '#FF984B' },
  { id: 'cat_shopping', name: 'Shopping', type: 'expense', icon: 'shopping-bag', color: '#FFF65C' },
  { id: 'cat_food', name: 'Food', type: 'expense', icon: 'utensils', color: '#64D891' },
  { id: 'cat_bills', name: 'Bills', type: 'expense', icon: 'receipt', color: '#58A6FF' },
  { id: 'cat_health', name: 'Health', type: 'expense', icon: 'heart-pulse', color: '#F16E86' },
  { id: 'cat_entertainment', name: 'Entertainment', type: 'expense', icon: 'clapperboard', color: '#B388FF' },
  { id: 'cat_other_expense', name: 'Other', type: 'expense', icon: 'layout-grid', color: '#A5B0C8' },
] as const;

export const DEFAULT_INCOME_CATEGORIES: readonly SeedCategory[] = [
  { id: 'cat_salary', name: 'Salary', type: 'income', icon: 'briefcase', color: '#64D891' },
  { id: 'cat_freelance', name: 'Freelance', type: 'income', icon: 'laptop', color: '#28A7E0' },
  { id: 'cat_business', name: 'Business', type: 'income', icon: 'store', color: '#FFF65C' },
  { id: 'cat_investments', name: 'Investments', type: 'income', icon: 'trending-up', color: '#CE82CD' },
  { id: 'cat_gifts', name: 'Gifts', type: 'income', icon: 'gift', color: '#FF984B' },
  { id: 'cat_other_income', name: 'Other Income', type: 'income', icon: 'plus-circle', color: '#A5B0C8' },
] as const;

export const DEFAULT_CATEGORIES: readonly SeedCategory[] = [
  ...DEFAULT_EXPENSE_CATEGORIES,
  ...DEFAULT_INCOME_CATEGORIES,
];

export const SELECTABLE_CATEGORY_COLORS: readonly string[] = [
  '#28A7E0',
  '#CE82CD',
  '#FF984B',
  '#FFF65C',
  '#64D891',
  '#F16E86',
  '#58A6FF',
  '#B388FF',
  '#4DD0E1',
  '#FFD166',
  '#EF476F',
  '#A5B0C8',
] as const;

export const SELECTABLE_CATEGORY_ICONS: readonly string[] = [
  'home',
  'graduation-cap',
  'car',
  'shopping-bag',
  'utensils',
  'receipt',
  'heart-pulse',
  'clapperboard',
  'coffee',
  'plane',
  'gamepad-2',
  'smartphone',
  'wifi',
  'zap',
  'gift',
  'music',
  'dumbbell',
  'book-open',
  'paw-print',
  'briefcase',
  'laptop',
  'store',
  'trending-up',
  'coins',
  'wallet',
  'piggy-bank',
  'shield',
  'wrench',
  'layout-grid',
  'plus-circle',
] as const;
