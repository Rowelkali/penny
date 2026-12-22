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

export type TransactionSource = 'manual' | 'receipt_scan' | 'receipt_auto';

export type ScanMode = 'auto' | 'expense' | 'income';

export type ReceiptDocumentType =
  | 'expense_receipt'
  | 'income_receipt'
  | 'invoice'
  | 'payment_confirmation'
  | 'utility_bill'
  | 'unknown';

export type ReceiptProcessingStatus = 'pending' | 'processed' | 'needs_review' | 'saved' | 'failed';

export type AiCategoryMode = 'auto_suggest' | 'always_ask';

export type AiConfidenceLevel = 'high' | 'medium' | 'low';

export type RecurringFrequency = 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';

export interface WalletTransfer {
  id: string;
  fromWalletId: string;
  toWalletId: string;
  amountMinor: number;
  feeMinor: number;
  transferDate: string; // YYYY-MM-DD
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WalletTransferWithDetails extends WalletTransfer {
  fromWalletName: string;
  fromWalletIcon: string;
  fromWalletColor: string;
  toWalletName: string;
  toWalletIcon: string;
  toWalletColor: string;
}

export interface RecurringRule {
  id: string;
  title: string;
  amountMinor: number;
  type: TransactionType;
  categoryId: string;
  walletId: string;
  frequency: RecurringFrequency;
  nextDueDate: string; // YYYY-MM-DD
  lastLoggedDate: string | null;
  reminderEnabled: boolean;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RecurringRuleWithDetails extends RecurringRule {
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  walletName: string;
  walletIcon: string;
  walletColor: string;
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmountMinor: number;
  currentAmountMinor: number;
  targetDate: string | null; // YYYY-MM-DD
  walletId: string | null;
  icon: string;
  color: string;
  notes: string | null;
  isCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SavingsGoalWithProgress extends SavingsGoal {
  remainingMinor: number;
  percent: number;
  daysRemaining: number | null;
  recommendedDailyMinor: number | null;
  recommendedMonthlyMinor: number | null;
}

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
  source: TransactionSource;
  receiptId: string | null;
  isAutoCreated: boolean;
  recognitionConfidence: number | null;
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
  rolloverEnabled: boolean;
  alert80Sent: boolean;
  alert100Sent: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetWithUtilization extends Budget {
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  rolloverMinor: number;
  effectiveBudgetMinor: number;
  spentMinor: number;
  remainingMinor: number; // negative when overspent
  utilizationPercent: number;
  daysRemainingInMonth: number;
  safeToSpendPerDayMinor: number;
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
  pinLockEnabled: boolean;
  onboardingCompleted: boolean;
  guideCompleted: boolean;
  aiEnabled: boolean;
  receiptScannerEnabled: boolean;
  aiAutoSaveEnabled: boolean;
  aiDefaultScanMode: ScanMode;
  aiDefaultCategoryMode: AiCategoryMode;
  aiRetainReceiptImages: boolean;
  aiWifiOnlyDownload: boolean;
  aiActiveModelId: string | null;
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
    transfers?: WalletTransfer[];
    recurringRules?: RecurringRule[];
    savingsGoals?: SavingsGoal[];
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
    transfers?: { incoming: number; duplicate: number; newCount: number };
    recurringRules?: { incoming: number; duplicate: number; newCount: number };
    savingsGoals?: { incoming: number; duplicate: number; newCount: number };
  };
}

export interface RestoreResult {
  mode: 'merge' | 'replace';
  restored: {
    wallets: number;
    categories: number;
    transactions: number;
    budgets: number;
    transfers?: number;
    recurringRules?: number;
    savingsGoals?: number;
  };
  skippedDuplicates: {
    wallets: number;
    categories: number;
    transactions: number;
    budgets: number;
    transfers?: number;
    recurringRules?: number;
    savingsGoals?: number;
  };
}

export interface ToastMessage {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info' | 'warning';
}

export interface ReceiptRecord {
  id: string;
  imagePath: string | null;
  imageHash: string | null;
  merchantName: string | null;
  documentType: ReceiptDocumentType;
  transactionDate: string | null; // YYYY-MM-DD
  amountMinor: number | null;
  currencyCode: string;
  ocrText: string | null;
  confidenceScore: number | null; // 0..100
  processingStatus: ReceiptProcessingStatus;
  transactionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptItemRecord {
  id: string;
  receiptId: string;
  name: string;
  quantity: number;
  unitPriceMinor: number | null;
  totalMinor: number;
  categoryId: string | null;
}

export interface ReceiptWithItems extends ReceiptRecord {
  items: ReceiptItemRecord[];
}

export interface ReceiptLineItemDraft {
  name: string;
  quantity: number;
  unitPriceMinor: number | null;
  totalMinor: number;
  suggestedCategory: string | null;
  categoryId: string | null;
}

export interface ReceiptAiOutput {
  document_type: ReceiptDocumentType;
  merchant: string | null;
  transaction_type: 'expense' | 'income' | 'unknown';
  transaction_date: string | null;
  currency: string | null;
  subtotal_minor: number | null;
  discount_minor: number | null;
  tax_minor: number | null;
  total_minor: number | null;
  payment_method: string | null;
  items: {
    name: string;
    quantity: number;
    unit_price_minor: number | null;
    total_minor: number;
    suggested_category: string | null;
  }[];
  suggested_category: string | null;
  notes: string | null;
  missing_fields: string[];
  warnings: string[];
}

export interface OcrBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OcrTextBlock {
  text: string;
  lineIndex: number;
  confidence: number | null;
  boundingBox: OcrBoundingBox | null;
}

export interface OcrResult {
  text: string;
  lines: string[];
  blocks: OcrTextBlock[];
  qualityScore: number; // 0..1
  engine: 'mlkit' | 'vision' | 'manual' | 'unavailable';
  warnings: string[];
}

export interface ConfidenceBreakdown {
  ocrQuality: number;
  merchant: number;
  amount: number;
  date: number;
  transactionType: number;
  currency: number;
  mathConsistency: number;
  duplicatePenalty: number;
}

export interface ConfidenceAssessment {
  score: number; // 0..100
  level: AiConfidenceLevel;
  breakdown: ConfidenceBreakdown;
  blockingReasons: string[];
  canAutoSave: boolean;
}

export interface DuplicateMatch {
  transactionId: string | null;
  receiptId: string | null;
  score: number; // 0..1
  matchType: 'image_hash' | 'exact' | 'fuzzy';
  reasons: string[];
  title: string;
  amountMinor: number;
  transactionDate: string;
  type: TransactionType;
}

export interface DuplicateDetectionResult {
  hasPotentialDuplicate: boolean;
  matches: DuplicateMatch[];
}

export interface ReceiptAnalysisResult {
  ocr: OcrResult;
  extractionEngine: 'executorch_llm' | 'deterministic_parser';
  documentType: ReceiptDocumentType;
  merchantName: string | null;
  transactionType: TransactionType;
  transactionTypeUncertain: boolean;
  transactionDate: string | null;
  currencyCode: string;
  currencyRecognized: boolean;
  subtotalMinor: number | null;
  discountMinor: number | null;
  serviceChargeMinor: number | null;
  taxMinor: number | null;
  totalMinor: number | null;
  tenderedMinor: number | null;
  changeMinor: number | null;
  paymentMethod: string | null;
  items: ReceiptLineItemDraft[];
  suggestedCategoryId: string | null;
  suggestedCategoryName: string | null;
  suggestedWalletId: string | null;
  notes: string | null;
  missingFields: string[];
  warnings: string[];
  mathCheckPassed: boolean | null;
  competingTotalsMinor: number[];
  detectedAmountsMinor?: number[];
  totalCalculationSummary?: string | null;
  calculatedItemsTotalMinor?: number | null;
  confidence: ConfidenceAssessment;
  duplicates: DuplicateDetectionResult;
}

export interface LocalAiModelInfo {
  id: string;
  name: string;
  provider: string;
  sizeLabel: string;
  sizeBytes: number;
  minRamGb: number;
  description: string;
  recommended?: boolean;
  isDownloaded: boolean;
  isActive: boolean;
  downloadProgress: number; // 0..1
  downloadStatus: 'not_installed' | 'downloading' | 'installed' | 'unsupported';
  isCompatibleWithDevice?: boolean;
  compatibilityNote?: string | null;
}

export interface LocalAiRuntimeStatus {
  executorchLinked: boolean;
  ocrAvailable: boolean;
  ocrEngineLabel: string;
  activeModelId: string | null;
  activeModelName: string | null;
  fallbackActive: boolean;
  statusMessage: string;
  deviceRamGb?: number | null;
}

export interface AssistantEvidence {
  periodLabel: string;
  recordCount: number;
  engine: 'local_query_engine' | 'executorch_llm';
  isFactBased: boolean;
  caveat?: string;
}

export interface AssistantMetricCard {
  label: string;
  value: string;
  tone?: 'neutral' | 'income' | 'expense' | 'accent';
}

export interface AssistantTransactionPreview {
  id: string;
  title: string;
  categoryName: string;
  date: string;
  amountFormatted: string;
  type: TransactionType;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  observation?: string;
  metrics?: AssistantMetricCard[];
  transactions?: AssistantTransactionPreview[];
  evidence?: AssistantEvidence;
  createdAt: string;
}
