export type AccountType = 'cash' | 'bank' | 'ewallet' | 'savings' | 'other';

export type CategoryType = 'expense' | 'income';

export type TransactionType = 'expense' | 'income';

export type DateFormatOption = 'YYYY-MM-DD' | 'MM/DD/YYYY' | 'DD/MM/YYYY' | 'MMM D, YYYY';

export type ThemeOption = 'navy' | 'oled' | 'light';

export type WeekStartDay = 0 | 1; // 0 = Sunday, 1 = Monday

export type ChartRangeKey = '7D' | '1M' | '3M' | '6M' | '1Y' | 'CUSTOM';

export type ReportGrouping = 'daily' | 'weekly' | 'monthly' | 'annual' | 'custom';

export type SortOption = 'newest' | 'oldest' | 'highest' | 'lowest';

export type HistoryGroupBy = 'date' | 'month';

export interface CustomDateRange {
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
}

export interface Wallet {
  id: string;
  name: string;
  accountType: AccountType;
  openingBalanceMinor: number;
  icon: string;
  color: string;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WalletWithBalance extends Wallet {
  balanceMinor: number;
  transactionCount: number;
}

export interface Category {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  isDefault: boolean;
  isArchived: boolean;
  createdAt: string;
}

export interface Transaction {
  id: string;
  title: string;
  amountMinor: number;
  type: TransactionType;
  categoryId: string;
  walletId: string;
  transactionDate: string; // YYYY-MM-DD
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionWithDetails extends Transaction {
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  walletName: string;
  walletIcon: string;
  walletColor: string;
}

export interface TransactionFilter {
  type?: TransactionType | 'all';
  search?: string;
  categoryId?: string | null;
  walletId?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  sortBy?: SortOption;
  limit?: number;
  offset?: number;
}

export interface Budget {
  id: string;
  categoryId: string;
  amountMinor: number;
  month: number; // 1..12
  year: number;
  alert80Sent: boolean;
  alert100Sent: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetWithUtilization extends Budget {
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  spentMinor: number;
  remainingMinor: number; // negative when overspent
  utilizationPercent: number;
  status: 'safe' | 'warning' | 'exceeded';
}

export interface Settings {
  id: number;
  userName: string;
  avatarUri: string | null;
  currencyCode: string;
  locale: string;
  dateFormat: DateFormatOption;
  theme: ThemeOption;
  weekStartDay: WeekStartDay;
  notificationsEnabled: boolean;
  budgetAlertsEnabled: boolean;
  spendingReminderEnabled: boolean;
  spendingReminderHour: number;
  biometricLockEnabled: boolean;
  onboardingCompleted: boolean;
  updatedAt: string;
}

export interface PeriodSummary {
  totalIncomeMinor: number;
  totalExpenseMinor: number;
  netSavingsMinor: number;
  savingsRatePercent: number | null;
  transactionCount: number;
}

export interface BalanceComparison {
  totalBalanceMinor: number;
  currentMonthIncomeMinor: number;
  currentMonthExpenseMinor: number;
  currentMonthNetMinor: number;
  previousMonthNetMinor: number;
  balanceDeltaMinor: number;
  balanceDeltaPercent: number | null;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  name: string;
  icon: string;
  color: string;
  transactionCount: number;
  totalMinor: number;
  percentage: number;
  previousTotalMinor: number;
  momChangePercent: number | null;
}

export interface TrendBucket {
  index: number;
  key: string;
  label: string;
  fullLabel: string;
  startDate: string;
  endDate: string;
  incomeMinor: number;
  expenseMinor: number;
  netMinor: number;
}

export interface TrendSeriesResult {
  rangeKey: ChartRangeKey;
  buckets: TrendBucket[];
  totalIncomeMinor: number;
  totalExpenseMinor: number;
  averageMonthlyExpenseMinor: number;
  averageMonthlySavingsMinor: number;
  currentMonthExpenseMinor: number;
  previousMonthExpenseMinor: number;
  expenseDeltaMinor: number;
  expenseDeltaPercent: number | null;
  hasAnyData: boolean;
}

export interface FinancialInsight {
  id: string;
  icon: string;
  accentColor: string;
  message: string;
  kind: 'income' | 'expense' | 'category' | 'savings' | 'info';
}

export interface ReportPeriodRow {
  key: string;
  label: string;
  startDate: string;
  endDate: string;
  incomeMinor: number;
  expenseMinor: number;
  netSavingsMinor: number;
  transactionCount: number;
}

export interface FinancialReport {
  startDate: string;
  endDate: string;
  grouping: ReportGrouping;
  summary: PeriodSummary;
  rows: ReportPeriodRow[];
  categoryBreakdown: CategoryBreakdownItem[];
  hasData: boolean;
}

export interface BackupPayloadV1 {
  schemaVersion: 1;
  app: 'penny';
  exportedAt: string;
  data: {
    wallets: Wallet[];
    categories: Category[];
    transactions: Transaction[];
    budgets: Budget[];
    settings: Settings;
  };
}

export interface BackupAnalysis {
  payload: BackupPayloadV1;
  hasExistingData: boolean;
  counts: {
    wallets: { incoming: number; duplicate: number; newCount: number };
    categories: { incoming: number; duplicate: number; newCount: number };
    transactions: { incoming: number; duplicate: number; newCount: number };
    budgets: { incoming: number; duplicate: number; newCount: number };
  };
}

export interface RestoreResult {
  mode: 'merge' | 'replace';
  restored: {
    wallets: number;
    categories: number;
    transactions: number;
    budgets: number;
  };
  skippedDuplicates: {
    wallets: number;
    categories: number;
    transactions: number;
    budgets: number;
  };
}

export interface ToastMessage {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info' | 'warning';
}
