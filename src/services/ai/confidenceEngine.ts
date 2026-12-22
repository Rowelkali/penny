import type {
  AiConfidenceLevel,
  ConfidenceAssessment,
  DuplicateDetectionResult,
  ScanMode,
} from '@/types/models';

export interface ConfidenceInput {
  ocrQualityScore: number; // 0..1
  merchantName: string | null;
  totalMinor: number | null;
  competingTotalsCount: number;
  transactionDate: string | null;
  currencyRecognized: boolean;
  currencySupported: boolean;
  currencyMismatch?: boolean;
  transactionTypeUncertain: boolean;
  scanMode: ScanMode;
  mathCheckPassed: boolean | null; // null when no line items to verify
  warnings: string[];
  duplicates: DuplicateDetectionResult;
  autoSaveEnabled: boolean;
}

/**
 * Evaluates recognition reliability and enforces the strict 6-point safety gate
 * before any transaction may be automatically saved.
 */
export function assessReceiptConfidence(input: ConfidenceInput): ConfidenceAssessment {
  const ocrQuality = Math.round(Math.max(0, Math.min(1, input.ocrQualityScore)) * 20);
  const merchant = input.merchantName && input.merchantName.trim().length >= 2 ? 12 : 2;
  const amount =
    input.totalMinor !== null && input.totalMinor > 0
      ? input.competingTotalsCount > 1
        ? 12
        : 25
      : 0;
  const date = input.transactionDate ? 13 : 0;
  const transactionType =
    input.scanMode !== 'auto'
      ? 12
      : input.transactionTypeUncertain
        ? 2
        : 12;
  const currency = input.currencyRecognized && input.currencySupported ? 8 : input.currencySupported ? 4 : 0;
  const mathConsistency =
    input.mathCheckPassed === true ? 10 : input.mathCheckPassed === null ? 7 : 0;
  const duplicatePenalty = input.duplicates.hasPotentialDuplicate ? -15 : 0;

  const hasDiscrepancyWarning = input.warnings.some((w) =>
    /unverified total|does not match|differs from|estimated from detected|could not identify|card payment amount|subtotal.*does not match|implausibly low/i.test(
      w
    )
  );
  const rawScore =
    ocrQuality + merchant + amount + date + transactionType + currency + mathConsistency + duplicatePenalty;
  const uncappedScore = Math.max(0, Math.min(100, Math.round(rawScore)));
  const score =
    input.mathCheckPassed === false || hasDiscrepancyWarning
      ? Math.min(uncappedScore, 72)
      : uncappedScore;

  let level: AiConfidenceLevel = 'low';
  if (
    score >= 82 &&
    input.totalMinor !== null &&
    input.totalMinor > 0 &&
    !input.duplicates.hasPotentialDuplicate &&
    input.mathCheckPassed !== false &&
    !hasDiscrepancyWarning
  ) {
    level = 'high';
  } else if (score >= 55 && input.totalMinor !== null && input.totalMinor > 0) {
    level = 'medium';
  }

  const blockingReasons: string[] = [];
  if (!input.autoSaveEnabled) {
    blockingReasons.push('Auto-save is disabled in Penny AI settings.');
  }
  if (level !== 'high') {
    blockingReasons.push(`Confidence level is ${level} (${score}%), below the high-confidence threshold (82%).`);
  }
  if (input.totalMinor === null || input.totalMinor <= 0) {
    blockingReasons.push('Final transaction total was not confidently identified.');
  }
  if (input.competingTotalsCount > 1) {
    blockingReasons.push('Multiple competing total amounts were detected.');
  }
  if (!input.currencySupported || !input.currencyRecognized) {
    blockingReasons.push('Currency was not explicitly confirmed on the document.');
  }
  if (input.currencyMismatch) {
    blockingReasons.push(
      'Receipt currency differs from your app currency — confirm conversion rate before saving.'
    );
  }
  if (input.scanMode === 'auto' && input.transactionTypeUncertain) {
    blockingReasons.push('Transaction direction (expense vs income) is ambiguous.');
  }
  if (!input.transactionDate) {
    blockingReasons.push('Transaction date is missing.');
  }
  if (input.duplicates.hasPotentialDuplicate) {
    blockingReasons.push('A potential duplicate receipt or transaction was detected.');
  }
  if (input.mathCheckPassed === false) {
    blockingReasons.push('Line-item totals did not match the printed final total.');
  }
  if (input.warnings.length > 0) {
    blockingReasons.push('Document contains warnings requiring manual review.');
  }

  return {
    score,
    level,
    breakdown: {
      ocrQuality,
      merchant,
      amount,
      date,
      transactionType,
      currency,
      mathConsistency,
      duplicatePenalty,
    },
    blockingReasons,
    canAutoSave: blockingReasons.length === 0,
  };
}
