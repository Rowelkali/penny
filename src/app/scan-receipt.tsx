import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StatusBar as RNStatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { buildManualOcrResult, getOcrEngineInfo, recognizeReceiptImage } from '@/services/ai/ocrEngine';
import { runLocalAiReceiptExtraction } from '@/services/ai/localAiEngine';
import {
  computeReceiptImageHash,
  persistReceiptImage,
  preprocessReceiptImage,
} from '@/services/ai/receiptImageService';
import { validateAndReconcileExtraction } from '@/services/ai/receiptParser';
import {
  mergeMultiPageOcrResults,
  stitchReceiptImagesVertically,
  type ReceiptPageImage,
} from '@/services/ai/longReceiptService';
import {
  RECEIPT_CURRENCY_CODES,
  convertMinorUnits,
  formatExchangeRateLabel,
  getDefaultExchangeRate,
} from '@/services/currency/currencyConverter';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type {
  OcrResult,
  ReceiptAnalysisResult,
  ReceiptDocumentType,
  ReceiptLineItemDraft,
  ScanMode,
  TransactionType,
} from '@/types/models';
import { formatCurrency, minorToMajorInput, parseAmountToMinor } from '@/utils/currency';
import { getTodayString } from '@/utils/dates';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { DatePickerField } from '@/components/common/DatePickerField';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import {
  ThermalPaperReceipt,
  buildReceiptNumber,
  formatPlainTextPaperReceipt,
  type ThermalPaperReceiptProps,
} from '@/components/receipts/ThermalPaperReceipt';

type ScannerStep = 'capture' | 'preview' | 'processing' | 'review' | 'generated';

const SAMPLE_RECEIPT_TEXT = `SM SUPERMARKET MANILA
OFFICIAL RECEIPT
Date: ${getTodayString()}
2 x Fresh Milk 1L    95.00    190.00
Bread Loaf Whole Wheat         85.00
Subtotal                      275.00
VATable Sales                 245.54
12% VAT                        29.46
TOTAL DUE                   ₱ 275.00
Cash Tendered                 500.00
Change                        225.00`;

const SCAN_MODES: { key: ScanMode; label: string }[] = [
  { key: 'auto', label: 'Auto Detect' },
  { key: 'expense', label: 'Expense' },
  { key: 'income', label: 'Income' },
];

const MAX_LONG_PAGES = 6;

const PROCESSING_STEPS = [
  'Optimizing receipt image',
  'Reading text on-device (OCR)',
  'Extracting totals & currency',
  'Checking duplicates & confidence',
] as const;

function classifyAspectLabel(width: number, height: number): string {
  if (width <= 0 || height <= 0) return 'Full Frame';
  const ratio = height / width;
  if (ratio >= 3.0) return 'Ultra-Long Receipt • Full Frame';
  if (ratio >= 1.9) return 'Tall Receipt • Full Frame';
  if (ratio <= 0.85) return 'Wide Receipt • Full Frame';
  if (ratio <= 1.18) return 'Square • Full Frame';
  return 'Standard • Full Frame';
}

function resolveDocumentTypeForTxType(
  rawType: ReceiptDocumentType | undefined,
  txType: TransactionType
): ReceiptDocumentType {
  if (!rawType || rawType === 'unknown') {
    return txType === 'income' ? 'income_receipt' : 'expense_receipt';
  }
  if (txType === 'expense' && rawType === 'income_receipt') {
    return 'expense_receipt';
  }
  if (txType === 'income' && (rawType === 'expense_receipt' || rawType === 'utility_bill')) {
    return 'income_receipt';
  }
  return rawType;
}

function formatRateInput(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) return '1';
  return rate >= 10 ? rate.toFixed(2) : rate.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
}

/**
 * 60fps sweeping bright-yellow laser bar with soft glowing trail.
 */
function LaserScanBeam({ height, active }: { height: number; active: boolean }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!active || height <= 0) return;
    progress.value = 0;
    progress.value = withRepeat(
      withTiming(1, { duration: 1900, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
  }, [active, height, progress]);

  const beamStyle = useAnimatedStyle(() => {
    const travel = Math.max(0, height - 38);
    return {
      transform: [{ translateY: progress.value * travel }],
    };
  }, [height]);

  if (!active || height <= 0) return null;

  return (
    <Animated.View pointerEvents="none" style={[styles.laserWrap, beamStyle]}>
      <Svg width="100%" height={36} viewBox="0 0 100 36" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="pennyLaserGlow" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor="#FFF65C" stopOpacity="0" />
            <Stop offset="48%" stopColor="#FFF65C" stopOpacity="0.28" />
            <Stop offset="50%" stopColor="#FFF65C" stopOpacity="0.95" />
            <Stop offset="52%" stopColor="#FFF65C" stopOpacity="0.28" />
            <Stop offset="100%" stopColor="#FFF65C" stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="36" fill="url(#pennyLaserGlow)" />
      </Svg>
      <View style={styles.laserCoreLine} />
    </Animated.View>
  );
}

/**
 * Gently pulsing corner brackets for the camera receipt frame.
 */
function AnimatedCornerFrame({
  accentColor,
  children,
}: {
  accentColor: string;
  children?: React.ReactNode;
}) {
  const scale = useSharedValue(1);

  useEffect(() => {
    scale.value = withRepeat(
      withSequence(
        withTiming(1.018, { duration: 1200, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
  }, [scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={[styles.frameBox, animatedStyle]}>
      <View style={[styles.corner, styles.cornerTL, { borderColor: accentColor }]} />
      <View style={[styles.corner, styles.cornerTR, { borderColor: accentColor }]} />
      <View style={[styles.corner, styles.cornerBL, { borderColor: accentColor }]} />
      <View style={[styles.corner, styles.cornerBR, { borderColor: accentColor }]} />
      {children}
    </Animated.View>
  );
}

export default function ScanReceiptScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string; rescanReceiptId?: string }>();
  const cameraRef = useRef<CameraView>(null);

  const settings = usePennyStore((s) => s.settings);
  const categories = usePennyStore((s) => s.categories);
  const wallets = usePennyStore((s) => s.wallets);
  const receipts = usePennyStore((s) => s.receipts);
  const transactions = usePennyStore((s) => s.transactions);
  const saveReceiptAndTransaction = usePennyStore((s) => s.saveReceiptAndTransaction);
  const updateSettings = usePennyStore((s) => s.updateSettings);
  const showToast = usePennyStore((s) => s.showToast);

  const initialMode: ScanMode =
    params.mode === 'expense' || params.mode === 'income' || params.mode === 'auto'
      ? params.mode
      : settings.aiDefaultScanMode;

  const [permission, requestPermission] = useCameraPermissions();
  const [step, setStep] = useState<ScannerStep>('capture');
  const [scanMode, setScanMode] = useState<ScanMode>(initialMode);
  const [captureMode, setCaptureMode] = useState<'single' | 'long'>('single');
  const [capturedPages, setCapturedPages] = useState<ReceiptPageImage[]>([]);
  const [torch, setTorch] = useState(false);

  // Measured frame height for smooth laser travel
  const [frameHeight, setFrameHeight] = useState(380);
  const [procImgHeight, setProcImgHeight] = useState(300);

  // Captured/imported image state
  const [originalUri, setOriginalUri] = useState<string | null>(null);
  const [originalWidth, setOriginalWidth] = useState<number>(0);
  const [originalHeight, setOriginalHeight] = useState<number>(0);
  const [workingUri, setWorkingUri] = useState<string | null>(null);
  const [workingWidth, setWorkingWidth] = useState<number>(0);
  const [workingHeight, setWorkingHeight] = useState<number>(0);
  const [imageHash, setImageHash] = useState<string | null>(null);
  const [processingStageIndex, setProcessingStageIndex] = useState(0);
  const [processingLabel, setProcessingLabel] = useState<string>(PROCESSING_STEPS[0]);

  // Manual text fallback modal
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [manualTextDraft, setManualTextDraft] = useState('');

  // Recognition & editable review state
  const [analysis, setAnalysis] = useState<ReceiptAnalysisResult | null>(null);
  const [showRawOcr, setShowRawOcr] = useState(false);
  const [showItems, setShowItems] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reviewTab, setReviewTab] = useState<'edit' | 'paper'>('edit');
  const [generatedReceiptData, setGeneratedReceiptData] =
    useState<ThermalPaperReceiptProps | null>(null);

  // Editable form fields
  const [title, setTitle] = useState('');
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [amountInput, setAmountInput] = useState('');
  const [currencyCode, setCurrencyCode] = useState(settings.currencyCode);
  const [convertCurrency, setConvertCurrency] = useState(false);
  const [exchangeRateInput, setExchangeRateInput] = useState('1');
  const [txDate, setTxDate] = useState(getTodayString());
  const [categoryId, setCategoryId] = useState<string>('');
  const [walletId, setWalletId] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [draftItems, setDraftItems] = useState<ReceiptLineItemDraft[]>([]);
  const [addingItem, setAddingItem] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState('1');
  const [newItemPrice, setNewItemPrice] = useState('');

  const ocrInfo = useMemo(() => getOcrEngineInfo(), []);
  const activeWallets = useMemo(() => wallets.filter((w) => !w.isArchived), [wallets]);
  const typeCategories = useMemo(
    () => categories.filter((c) => c.type === txType && !c.isArchived),
    [categories, txType]
  );

  // Keep native status bar readable on dark camera step vs themed Light/Dark steps
  const activeStatusBarStyle: 'light' | 'dark' =
    step === 'capture' ? 'light' : palette.isDark ? 'light' : 'dark';

  useEffect(() => {
    RNStatusBar.setBarStyle(activeStatusBarStyle === 'light' ? 'light-content' : 'dark-content', true);
    return () => {
      RNStatusBar.setBarStyle(palette.isDark ? 'light-content' : 'dark-content', true);
    };
  }, [activeStatusBarStyle, palette.isDark]);

  const appCurrency = settings.currencyCode.toUpperCase();
  const normalizedReceiptCurrency = (currencyCode || appCurrency).trim().toUpperCase();
  const isForeignCurrency = normalizedReceiptCurrency !== appCurrency;

  const parsedRate = useMemo(() => {
    const cleaned = exchangeRateInput.replace(/,/g, '').trim();
    const num = Number(cleaned);
    return Number.isFinite(num) && num > 0 ? num : null;
  }, [exchangeRateInput]);

  const rawReceiptMinor = useMemo(
    () => parseAmountToMinor(amountInput, { allowZero: false, allowNegative: false }),
    [amountInput]
  );

  const conversionPreview = useMemo(() => {
    if (!isForeignCurrency || !convertCurrency || rawReceiptMinor === null) return null;
    const effectiveRate =
      parsedRate ?? getDefaultExchangeRate(normalizedReceiptCurrency, appCurrency);
    return convertMinorUnits(rawReceiptMinor, normalizedReceiptCurrency, appCurrency, effectiveRate);
  }, [isForeignCurrency, convertCurrency, rawReceiptMinor, parsedRate, normalizedReceiptCurrency, appCurrency]);

  const selectReceiptCurrency = (nextCodeRaw: string) => {
    const nextCode = nextCodeRaw.toUpperCase().slice(0, 5);
    setCurrencyCode(nextCode);
    const foreign = nextCode !== appCurrency;
    setConvertCurrency(foreign);
    setExchangeRateInput(foreign ? formatRateInput(getDefaultExchangeRate(nextCode, appCurrency)) : '1');
  };

  const populateReview = (res: ReceiptAnalysisResult) => {
    const detectedCurr = (res.currencyCode || appCurrency).toUpperCase();
    const foreign = detectedCurr !== appCurrency;

    setAnalysis(res);
    setTitle(res.merchantName ?? '');
    setTxType(res.transactionType);
    setAmountInput(res.totalMinor ? minorToMajorInput(res.totalMinor) : '');
    setCurrencyCode(detectedCurr);
    setConvertCurrency(foreign);
    setExchangeRateInput(
      foreign ? formatRateInput(getDefaultExchangeRate(detectedCurr, appCurrency)) : '1'
    );
    setTxDate(res.transactionDate ?? getTodayString());
    const catPool = categories.filter((c) => c.type === res.transactionType && !c.isArchived);
    const defaultCat =
      settings.aiDefaultCategoryMode === 'always_ask'
        ? ''
        : res.suggestedCategoryId ?? catPool[0]?.id ?? '';
    setCategoryId(defaultCat);
    setWalletId(res.suggestedWalletId ?? activeWallets[0]?.id ?? '');
    setNotes(res.notes ?? '');
    setDraftItems(res.items);
    setAddingItem(false);
    setNewItemName('');
    setNewItemQty('1');
    setNewItemPrice('');
    setShowRawOcr(res.confidence.level === 'low' || res.totalMinor === null);
    setReviewTab('edit');
    setFormError(null);
  };

  const handleAddDraftItem = () => {
    const trimmed = newItemName.trim();
    const priceMinor = parseAmountToMinor(newItemPrice, {
      allowZero: false,
      allowNegative: false,
    });
    const qtyNum = Number(newItemQty.replace(/,/g, '').trim());
    const qty = Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 1;
    if (!trimmed) {
      showToast('Enter an item name.', 'warning');
      return;
    }
    if (priceMinor === null) {
      showToast('Enter a valid positive item price.', 'warning');
      return;
    }
    setDraftItems((prev) => [
      ...prev,
      {
        name: trimmed,
        quantity: qty,
        unitPriceMinor: Math.round(priceMinor / qty),
        totalMinor: priceMinor,
        suggestedCategory: null,
        categoryId: categoryId || null,
      },
    ]);
    setNewItemName('');
    setNewItemQty('1');
    setNewItemPrice('');
    setAddingItem(false);
    setShowItems(true);
  };

  const handleRemoveDraftItem = (idx: number) => {
    setDraftItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const applyAndRunPipeline = async (opts: {
    imageUri?: string | null;
    overrideText?: string | null;
    pageList?: ReceiptPageImage[];
  }) => {
    setStep('processing');
    setFormError(null);
    setProcessingStageIndex(0);
    setProcessingLabel(PROCESSING_STEPS[0]);

    try {
      let finalImageUri = opts.imageUri ?? null;
      let computedHash: string | null = null;
      let ocr: OcrResult;

      if (opts.pageList && opts.pageList.length > 1) {
        const processedPages: ReceiptPageImage[] = [];
        for (let i = 0; i < opts.pageList.length; i += 1) {
          const p = opts.pageList[i]!;
          setProcessingLabel(`Optimizing section ${i + 1} of ${opts.pageList.length}`);
          const processed = await preprocessReceiptImage(p.uri, {
            sourceWidth: p.width > 0 ? p.width : undefined,
            sourceHeight: p.height > 0 ? p.height : undefined,
            maxWidth: 2400,
            maxHeight: 4200,
          });
          processedPages.push(processed);
        }

        setProcessingLabel('Stitching long receipt sections');
        const stitched = await stitchReceiptImagesVertically(processedPages, 0.14);
        finalImageUri = stitched.uri;
        setWorkingUri(stitched.uri);
        setWorkingWidth(stitched.width);
        setWorkingHeight(stitched.height);
        computedHash = await computeReceiptImageHash(stitched.uri);
        setImageHash(computedHash);

        setProcessingStageIndex(1);
        const pageOcrs: OcrResult[] = [];
        for (let i = 0; i < processedPages.length; i += 1) {
          setProcessingLabel(`Reading section ${i + 1} of ${processedPages.length} (OCR)`);
          pageOcrs.push(await recognizeReceiptImage(processedPages[i]!.uri));
        }
        ocr = mergeMultiPageOcrResults(pageOcrs);
      } else {
        if (finalImageUri) {
          const processed = await preprocessReceiptImage(finalImageUri, {
            sourceWidth: workingWidth > 0 ? workingWidth : undefined,
            sourceHeight: workingHeight > 0 ? workingHeight : undefined,
            maxWidth: 2400,
            maxHeight: 6400,
          });
          finalImageUri = processed.uri;
          setWorkingUri(processed.uri);
          setWorkingWidth(processed.width);
          setWorkingHeight(processed.height);
          computedHash = await computeReceiptImageHash(processed.uri);
          setImageHash(computedHash);
        }

        setProcessingStageIndex(1);
        setProcessingLabel(PROCESSING_STEPS[1]);
        ocr =
          opts.overrideText !== undefined && opts.overrideText !== null
            ? buildManualOcrResult(opts.overrideText)
            : finalImageUri
              ? await recognizeReceiptImage(finalImageUri)
              : buildManualOcrResult('');
      }

      setProcessingStageIndex(2);
      setProcessingLabel(PROCESSING_STEPS[2]);
      const {
        aiOutput,
        warning: aiWarning,
        deactivatedModelId,
      } = await runLocalAiReceiptExtraction({
        ocrText: ocr.text,
        scanMode,
        categories,
        preferredCurrency: settings.currencyCode,
        activeModelId: settings.aiActiveModelId,
        aiEnabled: settings.aiEnabled,
      });

      if (deactivatedModelId) {
        void updateSettings({ aiActiveModelId: null });
        showToast(
          'Heavy local AI model was safely paused to prevent crashing — used Smart Parser instead.',
          'warning'
        );
      }

      setProcessingStageIndex(3);
      setProcessingLabel(PROCESSING_STEPS[3]);
      const res = validateAndReconcileExtraction({
        aiOutput,
        ocr: aiWarning ? { ...ocr, warnings: [...ocr.warnings, aiWarning] } : ocr,
        scanMode,
        categories,
        wallets,
        defaultCurrency: settings.currencyCode,
        autoSaveEnabled: settings.aiAutoSaveEnabled,
        existingReceipts: receipts,
        existingTransactions: transactions,
        imageHash: computedHash,
        excludeReceiptId: params.rescanReceiptId ?? null,
      });

      populateReview(res);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

      // Strict Auto-Save gate (automatically blocked for foreign-currency receipts so users confirm rate)
      if (
        res.confidence.canAutoSave &&
        res.totalMinor !== null &&
        res.totalMinor > 0 &&
        res.transactionDate &&
        res.suggestedWalletId &&
        res.suggestedCategoryId
      ) {
        setProcessingLabel('Auto-saving verified transaction...');
        const persistedPath =
          finalImageUri && settings.aiRetainReceiptImages
            ? await persistReceiptImage(finalImageUri)
            : null;
        const savedRes = await saveReceiptAndTransaction({
          existingReceiptId: params.rescanReceiptId ?? null,
          isAutoSaved: true,
          transaction: {
            title: res.merchantName ?? 'Scanned Receipt',
            amountMinor: res.totalMinor,
            type: res.transactionType,
            categoryId: res.suggestedCategoryId,
            walletId: res.suggestedWalletId,
            transactionDate: res.transactionDate,
            notes: res.notes,
            recognitionConfidence: res.confidence.score,
          },
          receipt: {
            imagePath: persistedPath,
            imageHash: computedHash,
            merchantName: res.merchantName,
            documentType: res.documentType,
            transactionDate: res.transactionDate,
            amountMinor: res.totalMinor,
            currencyCode: res.currencyCode,
            ocrText: res.ocr.text,
            confidenceScore: res.confidence.score,
            processingStatus: 'saved',
            items: res.items.map((it) => ({
              name: it.name,
              quantity: it.quantity,
              unitPriceMinor: it.unitPriceMinor,
              totalMinor: it.totalMinor,
              categoryId: it.categoryId,
            })),
          },
        });
        const catName =
          categories.find((c) => c.id === res.suggestedCategoryId)?.name ?? null;
        const walName =
          wallets.find((w) => w.id === res.suggestedWalletId)?.name ?? null;
        setGeneratedReceiptData({
          receiptNumber: buildReceiptNumber(savedRes.receipt.id, res.transactionDate),
          merchantName: res.merchantName ?? 'Scanned Receipt',
          documentType: res.documentType,
          transactionDate: res.transactionDate,
          dateFormat: settings.dateFormat,
          currencyCode: res.currencyCode,
          locale: settings.locale,
          categoryName: catName,
          walletName: walName,
          paymentMethod: res.paymentMethod,
          items: res.items.map((it) => ({
            name: it.name,
            quantity: it.quantity,
            unitPriceMinor: it.unitPriceMinor,
            totalMinor: it.totalMinor,
          })),
          subtotalMinor: res.subtotalMinor,
          discountMinor: res.discountMinor,
          serviceChargeMinor: res.serviceChargeMinor,
          taxMinor: res.taxMinor,
          totalMinor: res.totalMinor,
          tenderedMinor: res.tenderedMinor,
          changeMinor: res.changeMinor,
          notes: res.notes,
        });
        setStep('generated');
        return;
      }

      setStep('review');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Receipt recognition failed', 'error');
      setStep(opts.imageUri ? 'preview' : 'capture');
    }
  };

  const handleCapturePhoto = async () => {
    if (!cameraRef.current) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.95 });
      if (photo?.uri) {
        const newPage: ReceiptPageImage = {
          uri: photo.uri,
          width: photo.width,
          height: photo.height,
        };
        if (captureMode === 'long') {
          setCapturedPages((prev) => {
            const next = [...prev, newPage].slice(0, MAX_LONG_PAGES);
            setOriginalUri(next[0]!.uri);
            setOriginalWidth(next[0]!.width);
            setOriginalHeight(next[0]!.height);
            setWorkingUri(next[0]!.uri);
            setWorkingWidth(next[0]!.width);
            setWorkingHeight(next[0]!.height);
            if (next.length >= MAX_LONG_PAGES) {
              setStep('preview');
            } else {
              showToast(`Part ${next.length} captured — align top with ghost strip`, 'info');
            }
            return next;
          });
        } else {
          setCapturedPages([newPage]);
          setOriginalUri(photo.uri);
          setOriginalWidth(photo.width);
          setOriginalHeight(photo.height);
          setWorkingUri(photo.uri);
          setWorkingWidth(photo.width);
          setWorkingHeight(photo.height);
          setStep('preview');
        }
      }
    } catch {
      showToast('Failed to capture photo. Try again.', 'error');
    }
  };

  const handlePickGallery = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted && perm.accessPrivileges !== 'limited') {
        showToast('Photo library permission is required to import receipts.', 'warning');
        return;
      }
      // allowsEditing: false + Compatible mode ensures ANY receipt size, format, or aspect ratio
      // (ultra-long supermarket receipts, wide invoices, tiny screenshots, 48MP HEIC) imports cleanly uncropped.
      const isLongPick = captureMode === 'long';
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        allowsMultipleSelection: isLongPick,
        selectionLimit: isLongPick ? MAX_LONG_PAGES : 1,
        orderedSelection: isLongPick,
        quality: 1,
        exif: false,
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
        shouldDownloadFromNetwork: true,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        if (isLongPick && result.assets.length > 1) {
          const picked: ReceiptPageImage[] = result.assets
            .slice(0, MAX_LONG_PAGES)
            .map((a) => ({
              uri: a.uri,
              width: a.width > 0 ? a.width : 0,
              height: a.height > 0 ? a.height : 0,
            }));
          setCapturedPages(picked);
          setOriginalUri(picked[0]!.uri);
          setOriginalWidth(picked[0]!.width);
          setOriginalHeight(picked[0]!.height);
          setWorkingUri(picked[0]!.uri);
          setWorkingWidth(picked[0]!.width);
          setWorkingHeight(picked[0]!.height);
          setStep('preview');
          return;
        }
        const asset = result.assets[0]!;
        const w = asset.width > 0 ? asset.width : 0;
        const h = asset.height > 0 ? asset.height : 0;
        const singlePage: ReceiptPageImage = { uri: asset.uri, width: w, height: h };
        if (isLongPick) {
          setCapturedPages((prev) => {
            const next = [...prev, singlePage].slice(0, MAX_LONG_PAGES);
            setOriginalUri(next[0]!.uri);
            setOriginalWidth(next[0]!.width);
            setOriginalHeight(next[0]!.height);
            setWorkingUri(next[0]!.uri);
            setWorkingWidth(next[0]!.width);
            setWorkingHeight(next[0]!.height);
            return next;
          });
        } else {
          setCapturedPages([singlePage]);
          setOriginalUri(asset.uri);
          setOriginalWidth(w);
          setOriginalHeight(h);
          setWorkingUri(asset.uri);
          setWorkingWidth(w);
          setWorkingHeight(h);
        }
        setStep('preview');

        if (w <= 0 || h <= 0) {
          Image.getSize(
            asset.uri,
            (resolvedW, resolvedH) => {
              if (resolvedW > 0 && resolvedH > 0) {
                setOriginalWidth(resolvedW);
                setOriginalHeight(resolvedH);
                setWorkingWidth(resolvedW);
                setWorkingHeight(resolvedH);
              }
            },
            () => {}
          );
        }
      }
    } catch {
      showToast('Could not open photo library. Try again.', 'error');
    }
  };

  const handleRotate = async () => {
    if (!workingUri) return;
    try {
      const res = await preprocessReceiptImage(workingUri, {
        rotateDegrees: 90,
        sourceWidth: workingWidth > 0 ? workingWidth : undefined,
        sourceHeight: workingHeight > 0 ? workingHeight : undefined,
        maxWidth: 2400,
        maxHeight: 6400,
      });
      setWorkingUri(res.uri);
      setWorkingWidth(res.width);
      setWorkingHeight(res.height);
    } catch {
      showToast('Could not rotate image.', 'error');
    }
  };

  const handleTrimMargins = async () => {
    if (!workingUri) return;
    try {
      // First normalize EXIF orientation so crop coordinates match baked-in pixel dimensions
      let baseUri = workingUri;
      let baseW = workingWidth;
      let baseH = workingHeight;
      if (workingUri === originalUri || baseW <= 0 || baseH <= 0) {
        const norm = await preprocessReceiptImage(workingUri, {
          sourceWidth: baseW > 0 ? baseW : undefined,
          sourceHeight: baseH > 0 ? baseH : undefined,
          maxWidth: 2400,
          maxHeight: 6400,
        });
        baseUri = norm.uri;
        baseW = norm.width;
        baseH = norm.height;
      }
      if (baseW < 120 || baseH < 120) {
        setWorkingUri(baseUri);
        setWorkingWidth(baseW);
        setWorkingHeight(baseH);
        showToast('Image is already compact — full receipt kept', 'info');
        return;
      }
      // Gentle trim to keep headers and totals safe on tall receipts
      const insetX = Math.round(baseW * 0.06);
      const insetY = Math.round(baseH * 0.04);
      const res = await preprocessReceiptImage(baseUri, {
        crop: {
          originX: insetX,
          originY: insetY,
          width: Math.max(100, baseW - insetX * 2),
          height: Math.max(100, baseH - insetY * 2),
        },
        sourceWidth: baseW,
        sourceHeight: baseH,
        maxWidth: 2400,
        maxHeight: 6400,
      });
      setWorkingUri(res.uri);
      setWorkingWidth(res.width);
      setWorkingHeight(res.height);
      showToast('Trimmed outer edges — full receipt preserved', 'info');
    } catch {
      showToast('Could not trim image.', 'error');
    }
  };

  const handleResetOriginal = () => {
    if (!originalUri) return;
    setWorkingUri(originalUri);
    setWorkingWidth(originalWidth);
    setWorkingHeight(originalHeight);
  };

  const handleSave = async () => {
    const trimmedTitle = title.trim();
    const receiptAmtMinor = parseAmountToMinor(amountInput, {
      allowZero: false,
      allowNegative: false,
    });

    if (!trimmedTitle) {
      setFormError('Enter a merchant or transaction title.');
      return;
    }
    if (receiptAmtMinor === null) {
      setFormError('Enter a valid positive transaction amount.');
      return;
    }
    if (!categoryId) {
      setFormError('Select a category.');
      return;
    }
    if (!walletId) {
      setFormError('Select a wallet/account.');
      return;
    }

    let finalTxAmountMinor = receiptAmtMinor;
    let finalNotes = notes.trim();

    if (isForeignCurrency && convertCurrency) {
      const cleanedRate = exchangeRateInput.replace(/,/g, '').trim();
      const rate = Number(cleanedRate);
      if (!Number.isFinite(rate) || rate <= 0) {
        setFormError(`Enter a valid positive ${normalizedReceiptCurrency} → ${appCurrency} exchange rate.`);
        return;
      }
      const converted = convertMinorUnits(
        receiptAmtMinor,
        normalizedReceiptCurrency,
        appCurrency,
        rate
      );
      finalTxAmountMinor = converted.convertedMinor;
      const originalFormatted = formatCurrency(
        receiptAmtMinor,
        normalizedReceiptCurrency,
        settings.locale
      );
      const auditLine = `Original: ${originalFormatted} ${normalizedReceiptCurrency} @ ${formatExchangeRateLabel(normalizedReceiptCurrency, appCurrency, converted.rateUsed)}`;
      if (!finalNotes.includes(`Original: ${originalFormatted}`)) {
        finalNotes = finalNotes ? `${finalNotes}\n${auditLine}` : auditLine;
      }
    }

    setSaving(true);
    setFormError(null);
    try {
      const persistedPath =
        workingUri && settings.aiRetainReceiptImages
          ? await persistReceiptImage(workingUri)
          : null;

      const resolvedDocType = resolveDocumentTypeForTxType(analysis?.documentType, txType);
      const savedRes = await saveReceiptAndTransaction({
        existingReceiptId: params.rescanReceiptId ?? null,
        isAutoSaved: false,
        transaction: {
          title: trimmedTitle,
          amountMinor: finalTxAmountMinor,
          type: txType,
          categoryId,
          walletId,
          transactionDate: txDate,
          notes: finalNotes || null,
          recognitionConfidence: analysis?.confidence.score ?? null,
        },
        receipt: {
          imagePath: persistedPath,
          imageHash,
          merchantName: trimmedTitle,
          documentType: resolvedDocType,
          transactionDate: txDate,
          amountMinor: receiptAmtMinor,
          currencyCode: normalizedReceiptCurrency,
          ocrText: analysis?.ocr.text ?? null,
          confidenceScore: analysis?.confidence.score ?? null,
          processingStatus: 'saved',
          items: draftItems.map((it) => ({
            name: it.name,
            quantity: it.quantity,
            unitPriceMinor: it.unitPriceMinor,
            totalMinor: it.totalMinor,
            categoryId: it.categoryId,
          })),
        },
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      const catName = categories.find((c) => c.id === categoryId)?.name ?? null;
      const walName = wallets.find((w) => w.id === walletId)?.name ?? null;
      const rateLabel =
        isForeignCurrency && convertCurrency && parsedRate
          ? formatExchangeRateLabel(normalizedReceiptCurrency, appCurrency, parsedRate)
          : null;
      setGeneratedReceiptData({
        receiptNumber: buildReceiptNumber(savedRes.receipt.id, txDate),
        merchantName: trimmedTitle,
        documentType: resolvedDocType,
        transactionDate: txDate,
        dateFormat: settings.dateFormat,
        currencyCode: normalizedReceiptCurrency,
        locale: settings.locale,
        convertedAmountMinor:
          isForeignCurrency && convertCurrency && conversionPreview
            ? conversionPreview.convertedMinor
            : null,
        convertedCurrencyCode:
          isForeignCurrency && convertCurrency && conversionPreview ? appCurrency : null,
        exchangeRateLabel: rateLabel,
        categoryName: catName,
        walletName: walName,
        paymentMethod: analysis?.paymentMethod ?? null,
        items: draftItems.map((it) => ({
          name: it.name,
          quantity: it.quantity,
          unitPriceMinor: it.unitPriceMinor,
          totalMinor: it.totalMinor,
        })),
        subtotalMinor: analysis?.subtotalMinor ?? null,
        discountMinor: analysis?.discountMinor ?? null,
        serviceChargeMinor: analysis?.serviceChargeMinor ?? null,
        taxMinor: analysis?.taxMinor ?? null,
        totalMinor: receiptAmtMinor,
        tenderedMinor: analysis?.tenderedMinor ?? null,
        changeMinor: analysis?.changeMinor ?? null,
        notes: finalNotes || null,
      });
      setStep('generated');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save transaction.');
    } finally {
      setSaving(false);
    }
  };

  const renderModeBar = () => (
    <View style={styles.modeBar}>
      {SCAN_MODES.map((m) => {
        const active = scanMode === m.key;
        return (
          <Pressable
            key={m.key}
            onPress={() => setScanMode(m.key)}
            style={[
              styles.modeChip,
              {
                backgroundColor: active ? palette.primaryYellow : 'rgba(17,26,46,0.72)',
                borderColor: active ? palette.primaryYellow : 'rgba(255,255,255,0.2)',
              },
            ]}
          >
            <Text
              style={[
                styles.modeChipText,
                { color: active ? palette.onYellow : '#FFFFFF' },
              ]}
            >
              {m.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  // STEP 1: Camera Capture
  if (step === 'capture') {
    const canUseCamera = Boolean(permission?.granted);
    return (
      <ScreenContainer edges={['top', 'bottom']} style={{ backgroundColor: '#0A0F1D' }}>
        <ExpoStatusBar style="light" />
        <View style={styles.captureHeader}>
          <CircleIconButton
            icon="x"
            iconColor="#FFFFFF"
            accessibilityLabel="Cancel scanner"
            onPress={() => router.back()}
          />
          <Text style={styles.captureTitle}>Scan Receipt</Text>
          <CircleIconButton
            icon={torch ? 'flashlight' : 'flashlight-off'}
            iconColor={torch ? palette.primaryYellow : '#FFFFFF'}
            accessibilityLabel="Toggle flashlight"
            onPress={() => setTorch((v) => !v)}
          />
        </View>

        {renderModeBar()}

        {/* Single Shot vs Long Grocery Receipt Mode Toggle */}
        <View style={styles.captureModeToggle}>
          {(
            [
              { key: 'single', label: 'Single Shot' },
              { key: 'long', label: 'Long Receipt' },
            ] as const
          ).map((cm) => {
            const active = captureMode === cm.key;
            return (
              <Pressable
                key={cm.key}
                onPress={() => {
                  setCaptureMode(cm.key);
                  if (cm.key === 'single') setCapturedPages([]);
                }}
                style={[
                  styles.captureModeBtn,
                  active && { backgroundColor: 'rgba(255,246,92,0.22)', borderColor: palette.primaryYellow },
                ]}
              >
                <Text
                  style={[
                    styles.captureModeText,
                    { color: active ? palette.primaryYellow : 'rgba(255,255,255,0.72)' },
                  ]}
                >
                  {cm.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.cameraStage}>
          {canUseCamera ? (
            <>
              <CameraView
                ref={cameraRef}
                style={StyleSheet.absoluteFill}
                facing="back"
                enableTorch={torch}
              />
              {/* Subtle outer scrim + spacious receipt frame with live sweeping laser */}
              <View pointerEvents="none" style={styles.frameOverlay}>
                <View
                  style={styles.frameOuter}
                  onLayout={(e) => {
                    const h = Math.round(e.nativeEvent.layout.height);
                    if (h > 40 && h !== frameHeight) setFrameHeight(h);
                  }}
                >
                  <AnimatedCornerFrame accentColor={palette.primaryYellow}>
                    {/* Ghost Alignment Strip showing bottom edge of previous capture in Long Receipt mode */}
                    {captureMode === 'long' && capturedPages.length > 0 && (
                      <View style={styles.ghostStrip}>
                        <Image
                          source={{ uri: capturedPages[capturedPages.length - 1]!.uri }}
                          resizeMode="cover"
                          style={styles.ghostStripImg}
                        />
                        <View style={styles.ghostGuideLine} />
                      </View>
                    )}
                    <LaserScanBeam height={frameHeight} active />
                  </AnimatedCornerFrame>
                </View>
                <View style={styles.frameHintPill}>
                  <AppIcon name="maximize-2" size={12} color={palette.primaryYellow} />
                  <Text style={styles.frameHintText}>
                    {captureMode === 'long'
                      ? capturedPages.length === 0
                        ? 'Snap top of grocery receipt (Part 1)'
                        : `Align top with ghost strip • Part ${capturedPages.length + 1}`
                      : 'Supports short, long & wide receipts'}
                  </Text>
                </View>
              </View>
            </>
          ) : (
            <View
              style={[
                styles.permissionCard,
                { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
              ]}
            >
              <AppIcon name="camera" size={34} color={palette.accentText} />
              <Text style={[styles.permTitle, { color: palette.primaryText }]}>
                Camera Access Needed
              </Text>
              <Text style={[styles.permDesc, { color: palette.secondaryText }]}>
                Allow camera access to scan receipts locally on your device. No photos ever leave your phone.
              </Text>
              <Pressable
                onPress={() => {
                  void requestPermission();
                }}
                style={[styles.permBtn, { backgroundColor: palette.primaryYellow }]}
              >
                <Text style={[styles.permBtnText, { color: palette.onYellow }]}>
                  Enable Camera
                </Text>
              </Pressable>
            </View>
          )}
        </View>

        {!ocrInfo.available && (
          <View style={styles.ocrNotice}>
            <AppIcon name="info" size={14} color={palette.primaryYellow} />
            <Text style={styles.ocrNoticeText}>
              Native OCR runs in installed APK/IPA builds. In Expo Go, tap Paste Text below to test Penny AI right away.
            </Text>
          </View>
        )}

        {/* Multi-Shot Long Receipt Filmstrip */}
        {captureMode === 'long' && capturedPages.length > 0 && (
          <View style={styles.filmstripRow}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filmstripScroll}
            >
              {capturedPages.map((pg, idx) => (
                <View key={`${pg.uri}-${idx}`} style={styles.filmThumbWrap}>
                  <Image source={{ uri: pg.uri }} style={styles.filmThumb} />
                  <View style={styles.filmBadge}>
                    <Text style={styles.filmBadgeText}>{idx + 1}</Text>
                  </View>
                  <Pressable
                    onPress={() =>
                      setCapturedPages((prev) => prev.filter((_, i) => i !== idx))
                    }
                    style={styles.filmRemove}
                  >
                    <AppIcon name="x" size={10} color="#FFFFFF" strokeWidth={3} />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
            <Pressable
              onPress={() => setStep('preview')}
              style={[styles.filmDoneBtn, { backgroundColor: palette.primaryYellow }]}
            >
              <Text style={[styles.filmDoneText, { color: palette.onYellow }]}>
                Done ({capturedPages.length})
              </Text>
            </Pressable>
          </View>
        )}

        <View style={styles.captureControls}>
          <Pressable
            onPress={() => {
              void handlePickGallery();
            }}
            style={styles.sideActionBtn}
          >
            <View style={styles.sideActionCircle}>
              <AppIcon name="image" size={22} color="#FFFFFF" />
            </View>
            <Text style={styles.sideActionLabel}>Any Size</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              if (canUseCamera) void handleCapturePhoto();
              else void handlePickGallery();
            }}
            style={({ pressed }) => [
              styles.shutterOuter,
              { borderColor: palette.primaryYellow, transform: [{ scale: pressed ? 0.92 : 1 }] },
            ]}
          >
            <View style={[styles.shutterInner, { backgroundColor: palette.primaryYellow }]} />
          </Pressable>

          <Pressable
            onPress={() => {
              setManualTextDraft('');
              setPasteModalOpen(true);
            }}
            style={styles.sideActionBtn}
          >
            <View style={styles.sideActionCircle}>
              <AppIcon name="file-text" size={22} color="#FFFFFF" />
            </View>
            <Text style={styles.sideActionLabel}>Paste Text</Text>
          </Pressable>
        </View>

        {/* Manual / Sample Receipt Text Modal */}
        <Modal
          visible={pasteModalOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setPasteModalOpen(false)}
        >
          <View style={[styles.modalBackdrop, { backgroundColor: palette.overlay }]}>
            <View
              style={[
                styles.modalCard,
                { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder },
              ]}
            >
              <View style={styles.modalHeader}>
                <Text style={[styles.modalTitle, { color: palette.primaryText }]}>
                  Paste Receipt Text
                </Text>
                <Pressable onPress={() => setPasteModalOpen(false)}>
                  <AppIcon name="x" size={20} color={palette.secondaryText} />
                </Pressable>
              </View>
              <TextInput
                value={manualTextDraft}
                onChangeText={setManualTextDraft}
                multiline
                placeholder="Paste raw receipt, invoice, or payment confirmation text..."
                placeholderTextColor={palette.mutedText}
                style={[
                  styles.pasteInput,
                  {
                    backgroundColor: palette.cardBg,
                    color: palette.primaryText,
                    borderColor: palette.cardBorder,
                  },
                ]}
              />
              <View style={styles.modalActions}>
                <Pressable
                  onPress={() => setManualTextDraft(SAMPLE_RECEIPT_TEXT)}
                  style={[styles.sampleBtn, { backgroundColor: palette.elevatedSurface }]}
                >
                  <Text style={[styles.sampleBtnText, { color: palette.primaryText }]}>
                    Load PH Sample
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    if (!manualTextDraft.trim()) return;
                    setPasteModalOpen(false);
                    void applyAndRunPipeline({ overrideText: manualTextDraft });
                  }}
                  style={[styles.analyzeBtn, { backgroundColor: palette.primaryYellow }]}
                >
                  <Text style={[styles.analyzeBtnText, { color: palette.onYellow }]}>
                    Analyze
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      </ScreenContainer>
    );
  }

  // STEP 2: Review Captured / Imported Photo(s) (Any Size + Long Multi-Part Preserved)
  if (step === 'preview') {
    const isMultiPage = capturedPages.length > 1;
    const isModified = Boolean(originalUri && workingUri && workingUri !== originalUri);
    const dimsText = isMultiPage
      ? `${capturedPages.length} Parts Stitched Top-to-Bottom • Any Length`
      : workingWidth > 0 && workingHeight > 0
        ? `${workingWidth} × ${workingHeight} px • ${classifyAspectLabel(workingWidth, workingHeight)}`
        : 'Full Receipt • Any Size Supported';

    return (
      <ScreenContainer edges={['top', 'bottom']}>
        <ExpoStatusBar style={activeStatusBarStyle} />
        <View style={styles.header}>
          <CircleIconButton
            icon="chevron-left"
            accessibilityLabel="Retake"
            onPress={() => setStep('capture')}
          />
          <Text style={[styles.title, { color: palette.primaryText }]}>
            {isMultiPage ? `Long Receipt (${capturedPages.length})` : 'Review Photo'}
          </Text>
          <View style={styles.spacer} />
        </View>

        <View style={styles.previewMetaWrap}>
          <View
            style={[
              styles.previewMetaPill,
              { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
            ]}
          >
            <AppIcon name="check-circle" size={13} color={palette.income} />
            <Text style={[styles.previewMetaText, { color: palette.secondaryText }]}>
              {dimsText}
            </Text>
          </View>
        </View>

        {isMultiPage ? (
          <ScrollView
            style={styles.previewStage}
            contentContainerStyle={styles.multiPreviewContent}
            showsVerticalScrollIndicator={false}
          >
            {capturedPages.map((pg, idx) => (
              <View key={`mp-${pg.uri}-${idx}`} style={styles.multiPartCard}>
                <Image
                  source={{ uri: pg.uri }}
                  resizeMode="contain"
                  style={styles.multiPartImg}
                />
                <View style={styles.multiPartHeader}>
                  <View style={styles.multiPartBadge}>
                    <Text style={styles.multiPartBadgeText}>Part {idx + 1}</Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      setCapturedPages((prev) => {
                        const next = prev.filter((_, i) => i !== idx);
                        if (next.length === 1) {
                          setWorkingUri(next[0]!.uri);
                          setWorkingWidth(next[0]!.width);
                          setWorkingHeight(next[0]!.height);
                        } else if (next.length === 0) {
                          setStep('capture');
                        }
                        return next;
                      });
                    }}
                    style={styles.multiPartDel}
                  >
                    <AppIcon name="x" size={13} color="#FFFFFF" strokeWidth={2.6} />
                  </Pressable>
                </View>
              </View>
            ))}
          </ScrollView>
        ) : (
          <View style={styles.previewStage}>
            {workingUri && (
              <Image source={{ uri: workingUri }} resizeMode="contain" style={styles.previewImg} />
            )}
          </View>
        )}

        <View style={styles.editToolsRow}>
          {isMultiPage ? (
            capturedPages.length < MAX_LONG_PAGES && (
              <Pressable
                onPress={() => {
                  setCaptureMode('long');
                  setStep('capture');
                }}
                style={[styles.toolPill, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
              >
                <AppIcon name="plus" size={15} color={palette.primaryText} />
                <Text style={[styles.toolPillText, { color: palette.primaryText }]}>Add Part</Text>
              </Pressable>
            )
          ) : (
            <>
              <Pressable
                onPress={() => {
                  void handleRotate();
                }}
                style={[styles.toolPill, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
              >
                <AppIcon name="rotate-cw" size={15} color={palette.primaryText} />
                <Text style={[styles.toolPillText, { color: palette.primaryText }]}>Rotate 90°</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  void handleTrimMargins();
                }}
                style={[styles.toolPill, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
              >
                <AppIcon name="crop" size={15} color={palette.primaryText} />
                <Text style={[styles.toolPillText, { color: palette.primaryText }]}>Trim Margins</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  void handlePickGallery();
                }}
                style={[styles.toolPill, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
              >
                <AppIcon name="image" size={15} color={palette.primaryText} />
                <Text style={[styles.toolPillText, { color: palette.primaryText }]}>Change Photo</Text>
              </Pressable>
              {isModified && (
                <Pressable
                  onPress={handleResetOriginal}
                  style={[styles.toolPill, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
                >
                  <AppIcon name="rotate-ccw" size={15} color={palette.primaryText} />
                  <Text style={[styles.toolPillText, { color: palette.primaryText }]}>Reset</Text>
                </Pressable>
              )}
            </>
          )}
        </View>

        <View style={styles.previewFooter}>
          <Pressable
            onPress={() => {
              setCapturedPages([]);
              setStep('capture');
            }}
            style={[styles.cancelBtn, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
          >
            <Text style={[styles.cancelText, { color: palette.primaryText }]}>Retake</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              if (isMultiPage) {
                void applyAndRunPipeline({ pageList: capturedPages });
              } else {
                void applyAndRunPipeline({ imageUri: workingUri });
              }
            }}
            style={[styles.primaryBtn, SHADOW.yellowGlow, { backgroundColor: palette.primaryYellow }]}
          >
            <AppIcon name="sparkles" size={18} color={palette.onYellow} />
            <Text style={[styles.primaryBtnText, { color: palette.onYellow }]}>
              {isMultiPage ? `Scan All ${capturedPages.length} Parts` : 'Scan Receipt'}
            </Text>
          </Pressable>
        </View>
      </ScreenContainer>
    );
  }

  // STEP 3: Animated Offline Processing
  if (step === 'processing') {
    return (
      <ScreenContainer edges={['top', 'bottom']}>
        <ExpoStatusBar style={activeStatusBarStyle} />
        <View style={styles.processingWrap}>
          <View
            style={[
              styles.processingFrame,
              {
                borderColor: palette.isDark ? 'rgba(255,246,92,0.55)' : palette.cardBorder,
                backgroundColor: '#0A0F1D',
              },
            ]}
            onLayout={(e) => {
              const h = Math.round(e.nativeEvent.layout.height);
              if (h > 40 && h !== procImgHeight) setProcImgHeight(h);
            }}
          >
            {workingUri ? (
              <Image
                source={{ uri: workingUri }}
                resizeMode="contain"
                style={StyleSheet.absoluteFill}
              />
            ) : (
              <View style={styles.processingPlaceholder}>
                <AppIcon name="receipt" size={48} color={palette.primaryYellow} />
              </View>
            )}
            <View pointerEvents="none" style={styles.processingTint} />
            <LaserScanBeam height={procImgHeight} active />
          </View>

          <Text style={[styles.processingTitle, { color: palette.primaryText }]}>
            Penny AI is scanning...
          </Text>
          <Text style={[styles.processingSub, { color: palette.secondaryText }]}>
            {processingLabel}
          </Text>

          {/* 4-Step Live Checklist */}
          <View
            style={[
              styles.stepsCard,
              { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
            ]}
          >
            {PROCESSING_STEPS.map((label, idx) => {
              const done = idx < processingStageIndex;
              const current = idx === processingStageIndex;
              return (
                <View key={label} style={styles.stepRow}>
                  <View
                    style={[
                      styles.stepDot,
                      {
                        backgroundColor: done
                          ? palette.income
                          : current
                            ? palette.primaryYellow
                            : palette.elevatedSurface,
                      },
                    ]}
                  >
                    {done ? (
                      <AppIcon name="check" size={11} color="#FFFFFF" strokeWidth={3} />
                    ) : current ? (
                      <View style={styles.stepDotInner} />
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.stepLabel,
                      {
                        color: done || current ? palette.primaryText : palette.mutedText,
                        fontFamily: current ? FONT_FAMILY.semiBold : FONT_FAMILY.regular,
                      },
                    ]}
                  >
                    {label}
                  </Text>
                </View>
              );
            })}
          </View>

          <View style={[styles.localPill, { backgroundColor: palette.incomeBg }]}>
            <AppIcon name="shield-check" size={14} color={palette.income} />
            <Text style={[styles.localPillText, { color: palette.income }]}>
              100% On-Device • Zero Cloud Uploads
            </Text>
          </View>
        </View>
      </ScreenContainer>
    );
  }

  // STEP 5: Printed Digital Paper Receipt Confirmation
  if (step === 'generated' && generatedReceiptData) {
    return (
      <ScreenContainer edges={['top', 'bottom']}>
        <ExpoStatusBar style={palette.isDark ? 'light' : 'dark'} />
        <View style={styles.header}>
          <View style={styles.spacer} />
          <Text style={[styles.title, { color: palette.primaryText }]}>Digital Receipt</Text>
          <CircleIconButton
            icon="x"
            accessibilityLabel="Close"
            onPress={() => router.back()}
          />
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.generatedScroll}
        >
          <View style={[styles.savedBadge, { backgroundColor: palette.incomeBg }]}>
            <AppIcon name="check-circle-2" size={16} color={palette.income} />
            <Text style={[styles.savedBadgeText, { color: palette.income }]}>
              Saved to Wallet &amp; Receipt Library
            </Text>
          </View>

          <Animated.View
            entering={FadeInDown.duration(440).springify().damping(20)}
            style={styles.printedPaperWrap}
          >
            <ThermalPaperReceipt {...generatedReceiptData} />
          </Animated.View>

          <View style={styles.generatedActions}>
            <Pressable
              onPress={() => {
                void Share.share({
                  message: formatPlainTextPaperReceipt(generatedReceiptData),
                  title: `${generatedReceiptData.merchantName} Receipt`,
                }).catch(() => {});
              }}
              style={[
                styles.genSecondaryBtn,
                { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
              ]}
            >
              <AppIcon name="share-2" size={16} color={palette.primaryText} />
              <Text style={[styles.genSecondaryText, { color: palette.primaryText }]}>
                Share Receipt
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setGeneratedReceiptData(null);
                setAnalysis(null);
                setWorkingUri(null);
                setOriginalUri(null);
                setImageHash(null);
                setCapturedPages([]);
                setDraftItems([]);
                setStep('capture');
              }}
              style={[
                styles.genSecondaryBtn,
                { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
              ]}
            >
              <AppIcon name="scan-line" size={16} color={palette.primaryText} />
              <Text style={[styles.genSecondaryText, { color: palette.primaryText }]}>
                Scan Another
              </Text>
            </Pressable>
          </View>

          <Pressable
            onPress={() => router.back()}
            style={[
              styles.genDoneBtn,
              SHADOW.yellowGlow,
              { backgroundColor: palette.primaryYellow },
            ]}
          >
            <AppIcon name="check" size={18} color={palette.onYellow} strokeWidth={2.6} />
            <Text style={[styles.primaryBtnText, { color: palette.onYellow }]}>Done</Text>
          </Pressable>
        </ScrollView>
      </ScreenContainer>
    );
  }

  // STEP 4: AI Review & Confirm (with Currency Conversion + Live Paper Receipt Preview)
  const conf = analysis?.confidence;
  const confColor =
    conf?.level === 'high'
      ? palette.income
      : conf?.level === 'medium'
        ? palette.warning
        : palette.expense;

  const saveButtonLabel = saving
    ? 'Saving...'
    : conversionPreview
      ? `Save ${formatCurrency(conversionPreview.convertedMinor, appCurrency, settings.locale)}`
      : analysis?.duplicates.hasPotentialDuplicate
        ? 'Save Separately'
        : 'Confirm & Save';

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <ExpoStatusBar style={activeStatusBarStyle} />
      <View style={styles.header}>
        <CircleIconButton icon="x" accessibilityLabel="Cancel" onPress={() => router.back()} />
        <Text style={[styles.title, { color: palette.primaryText }]}>Review Recognition</Text>
        <CircleIconButton
          icon="refresh-cw"
          accessibilityLabel="Rescan receipt"
          onPress={() => setStep('capture')}
        />
      </View>

      <ScrollView contentContainerStyle={styles.reviewScroll} showsVerticalScrollIndicator={false}>
        {/* Edit Fields / Live Paper Preview Switch */}
        <View
          style={[
            styles.reviewTabBar,
            { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder },
          ]}
        >
          {(
            [
              { key: 'edit', label: 'Edit Fields', icon: 'pencil' },
              { key: 'paper', label: 'Paper Preview', icon: 'printer' },
            ] as const
          ).map((tab) => {
            const active = reviewTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setReviewTab(tab.key)}
                style={[
                  styles.reviewTabBtn,
                  active && { backgroundColor: palette.primaryYellow },
                ]}
              >
                <AppIcon
                  name={tab.icon}
                  size={14}
                  color={active ? palette.onYellow : palette.secondaryText}
                />
                <Text
                  style={[
                    styles.reviewTabText,
                    { color: active ? palette.onYellow : palette.secondaryText },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {reviewTab === 'paper' && (
          <View style={styles.printedPaperWrap}>
            <ThermalPaperReceipt
              receiptNumber={buildReceiptNumber(null, txDate)}
              merchantName={title.trim() || analysis?.merchantName || 'Untitled Receipt'}
              documentType={resolveDocumentTypeForTxType(analysis?.documentType, txType)}
              transactionDate={txDate}
              dateFormat={settings.dateFormat}
              currencyCode={normalizedReceiptCurrency}
              locale={settings.locale}
              convertedAmountMinor={
                isForeignCurrency && convertCurrency && conversionPreview
                  ? conversionPreview.convertedMinor
                  : null
              }
              convertedCurrencyCode={
                isForeignCurrency && convertCurrency && conversionPreview ? appCurrency : null
              }
              exchangeRateLabel={
                isForeignCurrency && convertCurrency && parsedRate
                  ? formatExchangeRateLabel(normalizedReceiptCurrency, appCurrency, parsedRate)
                  : null
              }
              categoryName={categories.find((c) => c.id === categoryId)?.name ?? null}
              walletName={wallets.find((w) => w.id === walletId)?.name ?? null}
              paymentMethod={analysis?.paymentMethod ?? null}
              items={draftItems.map((it) => ({
                name: it.name,
                quantity: it.quantity,
                unitPriceMinor: it.unitPriceMinor,
                totalMinor: it.totalMinor,
              }))}
              subtotalMinor={analysis?.subtotalMinor ?? null}
              discountMinor={analysis?.discountMinor ?? null}
              serviceChargeMinor={analysis?.serviceChargeMinor ?? null}
              taxMinor={analysis?.taxMinor ?? null}
              totalMinor={rawReceiptMinor ?? analysis?.totalMinor ?? 0}
              tenderedMinor={analysis?.tenderedMinor ?? null}
              changeMinor={analysis?.changeMinor ?? null}
              notes={notes.trim() || null}
            />
          </View>
        )}

        {reviewTab === 'edit' && (
          <>
        {/* Top Summary Card with Thumbnail + Confidence */}
        <View
          style={[
            styles.summaryBanner,
            { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
          ]}
        >
          {workingUri ? (
            <Image source={{ uri: workingUri }} resizeMode="cover" style={styles.reviewThumb} />
          ) : (
            <View style={[styles.reviewThumbFallback, { backgroundColor: palette.elevatedSurface }]}>
              <AppIcon name="receipt" size={24} color={palette.accentText} />
            </View>
          )}
          <View style={styles.summaryCopy}>
            <View style={styles.badgeLine}>
              {conf && (
                <View style={[styles.confPill, { backgroundColor: `${confColor}22` }]}>
                  <Text style={[styles.confText, { color: confColor }]}>
                    {conf.level.toUpperCase()} • {conf.score}%
                  </Text>
                </View>
              )}
              <View style={[styles.confPill, { backgroundColor: palette.elevatedSurface }]}>
                <Text style={[styles.confText, { color: palette.secondaryText }]}>
                  {analysis?.extractionEngine === 'executorch_llm' ? 'Local LLM' : 'Smart Parser'}
                </Text>
              </View>
            </View>
            <Text style={[styles.summarySub, { color: palette.secondaryText }]}>
              {conf?.level === 'high'
                ? 'Ready to save. Review the fields below or tap Confirm.'
                : conf?.level === 'medium'
                  ? 'Please review highlighted fields before saving.'
                  : 'Low confidence — verify details manually using the original text.'}
            </Text>
          </View>
        </View>

        {/* Duplicate Receipt Warning */}
        {analysis?.duplicates.hasPotentialDuplicate && analysis.duplicates.matches[0] && (
          <View
            style={[
              styles.dupBox,
              { backgroundColor: palette.warningBg, borderColor: `${palette.warning}60` },
            ]}
          >
            <View style={styles.dupTop}>
              <AppIcon name="alert-triangle" size={18} color={palette.warning} />
              <Text style={[styles.dupTitle, { color: palette.primaryText }]}>
                This receipt may already exist.
              </Text>
            </View>
            <Text style={[styles.dupDesc, { color: palette.secondaryText }]}>
              Matches “{analysis.duplicates.matches[0].title}” (
              {formatCurrency(
                analysis.duplicates.matches[0].amountMinor,
                appCurrency,
                settings.locale
              )}{' '}
              on {analysis.duplicates.matches[0].transactionDate}) —{' '}
              {analysis.duplicates.matches[0].reasons[0]}
            </Text>
            <View style={styles.dupActions}>
              {analysis.duplicates.matches[0].transactionId && (
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/transaction/[id]',
                      params: { id: analysis.duplicates.matches[0]!.transactionId! },
                    })
                  }
                  style={[styles.dupBtn, { backgroundColor: palette.cardBg }]}
                >
                  <Text style={[styles.dupBtnText, { color: palette.primaryText }]}>
                    View Existing
                  </Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => router.back()}
                style={[styles.dupBtn, { backgroundColor: palette.dangerBg }]}
              >
                <Text style={[styles.dupBtnText, { color: palette.expense }]}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* Warnings */}
        {analysis && analysis.warnings.length > 0 && (
          <View
            style={[
              styles.warnBox,
              { backgroundColor: palette.cardBgMuted, borderColor: `${palette.warning}40` },
            ]}
          >
            <Text style={[styles.warnTitle, { color: palette.warning }]}>
              Recognition Warnings ({analysis.warnings.length})
            </Text>
            {analysis.warnings.map((w, i) => (
              <Text key={`w-${i}`} style={[styles.warnItem, { color: palette.secondaryText }]}>
                • {w}
              </Text>
            ))}
          </View>
        )}

        {/* Editable Form */}
        <View
          style={[
            styles.formCard,
            { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
          ]}
        >
          {/* Transaction Type */}
          <View style={styles.typeRow}>
            {(['expense', 'income'] as const).map((t) => {
              const active = txType === t;
              return (
                <Pressable
                  key={t}
                  onPress={() => {
                    setTxType(t);
                    const firstCat = categories.find((c) => c.type === t && !c.isArchived);
                    setCategoryId(firstCat?.id ?? '');
                  }}
                  style={[
                    styles.typeBtn,
                    {
                      backgroundColor: active
                        ? t === 'expense'
                          ? palette.expenseBg
                          : palette.incomeBg
                        : palette.elevatedSurface,
                      borderColor: active
                        ? t === 'expense'
                          ? palette.expense
                          : palette.income
                        : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.typeBtnText,
                      {
                        color: active
                          ? t === 'expense'
                            ? palette.expense
                            : palette.income
                          : palette.secondaryText,
                      },
                    ]}
                  >
                    {t === 'expense' ? 'Expense' : 'Income'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.fieldLabel, { color: palette.secondaryText }]}>Merchant / Title</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. SM Supermarket"
            placeholderTextColor={palette.mutedText}
            style={[
              styles.input,
              {
                backgroundColor: palette.cardBgMuted,
                color: palette.primaryText,
                borderColor: palette.cardBorder,
              },
            ]}
          />

          <View style={styles.rowTwo}>
            <View style={{ flex: 1.6 }}>
              <Text style={[styles.fieldLabel, { color: palette.secondaryText }]}>
                Receipt Total ({normalizedReceiptCurrency})
              </Text>
              <TextInput
                value={amountInput}
                onChangeText={setAmountInput}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor={palette.mutedText}
                style={[
                  styles.input,
                  styles.amountInput,
                  {
                    backgroundColor: palette.cardBgMuted,
                    color: palette.primaryText,
                    borderColor: palette.cardBorder,
                  },
                ]}
              />
            </View>
            <View style={{ flex: 0.9 }}>
              <Text style={[styles.fieldLabel, { color: palette.secondaryText }]}>Currency</Text>
              <TextInput
                value={currencyCode}
                onChangeText={selectReceiptCurrency}
                autoCapitalize="characters"
                style={[
                  styles.input,
                  styles.amountInput,
                  {
                    backgroundColor: palette.cardBgMuted,
                    color: palette.primaryText,
                    borderColor: palette.cardBorder,
                  },
                ]}
              />
            </View>
          </View>

          {/* Quick Currency Selector Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.pickerRow}
          >
            {RECEIPT_CURRENCY_CODES.map((code) => {
              const active = normalizedReceiptCurrency === code;
              return (
                <Pressable
                  key={`curr-${code}`}
                  onPress={() => selectReceiptCurrency(code)}
                  style={[
                    styles.selectChip,
                    {
                      backgroundColor: active ? palette.primaryYellow : palette.cardBgMuted,
                      borderColor: active ? palette.primaryYellow : palette.cardBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.selectChipText,
                      { color: active ? palette.onYellow : palette.primaryText },
                    ]}
                  >
                    {code}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Smart Total Verification / Calculation Breakdown Pill */}
          {analysis?.totalCalculationSummary && (
            <View
              style={[
                styles.calcSummaryPill,
                {
                  backgroundColor: palette.incomeBg,
                  borderColor: `${palette.income}40`,
                },
              ]}
            >
              <AppIcon name="calculator" size={14} color={palette.income} />
              <Text style={[styles.calcSummaryText, { color: palette.primaryText }]}>
                {analysis.totalCalculationSummary}
              </Text>
            </View>
          )}

          {/* Foreign-Currency Offline Conversion Card */}
          {isForeignCurrency && (
            <View
              style={[
                styles.convCard,
                {
                  backgroundColor: palette.isDark
                    ? 'rgba(255, 246, 92, 0.08)'
                    : 'rgba(29, 53, 87, 0.05)',
                  borderColor: palette.isDark
                    ? 'rgba(255, 246, 92, 0.45)'
                    : 'rgba(29, 53, 87, 0.25)',
                },
              ]}
            >
              <View style={styles.convHeader}>
                <View style={styles.convTitleWrap}>
                  <AppIcon
                    name="arrow-left-right"
                    size={16}
                    color={palette.accentText}
                  />
                  <Text style={[styles.convTitle, { color: palette.primaryText }]}>
                    Convert {normalizedReceiptCurrency} → {appCurrency}
                  </Text>
                </View>
                <Switch
                  value={convertCurrency}
                  onValueChange={setConvertCurrency}
                  trackColor={{ false: palette.elevatedSurface, true: palette.primaryYellow }}
                  thumbColor={convertCurrency ? palette.onYellow : palette.secondaryText}
                />
              </View>

              {convertCurrency ? (
                <>
                  <View style={styles.convRateRow}>
                    <Text style={[styles.convRateLabel, { color: palette.secondaryText }]}>
                      1 {normalizedReceiptCurrency} =
                    </Text>
                    <TextInput
                      value={exchangeRateInput}
                      onChangeText={setExchangeRateInput}
                      keyboardType="decimal-pad"
                      style={[
                        styles.convRateInput,
                        {
                          backgroundColor: palette.cardBg,
                          color: palette.primaryText,
                          borderColor: palette.cardBorder,
                        },
                      ]}
                    />
                    <Text style={[styles.convRateLabel, { color: palette.secondaryText }]}>
                      {appCurrency}
                    </Text>
                    <Pressable
                      onPress={() =>
                        setExchangeRateInput(
                          formatRateInput(
                            getDefaultExchangeRate(normalizedReceiptCurrency, appCurrency)
                          )
                        )
                      }
                      style={[styles.resetRateChip, { backgroundColor: palette.elevatedSurface }]}
                    >
                      <Text style={[styles.resetRateText, { color: palette.primaryText }]}>
                        Reset
                      </Text>
                    </Pressable>
                  </View>

                  <Text style={[styles.convHint, { color: palette.mutedText }]}>
                    Offline reference rate • Tap to adjust if needed
                  </Text>

                  {rawReceiptMinor !== null && conversionPreview && (
                    <View
                      style={[
                        styles.convPreviewBar,
                        { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
                      ]}
                    >
                      <Text style={[styles.convFromText, { color: palette.secondaryText }]}>
                        {formatCurrency(rawReceiptMinor, normalizedReceiptCurrency, settings.locale)}{' '}
                        {normalizedReceiptCurrency}
                      </Text>
                      <AppIcon name="arrow-right" size={14} color={palette.accentText} />
                      <Text style={[styles.convToText, { color: palette.primaryText }]}>
                        {formatCurrency(conversionPreview.convertedMinor, appCurrency, settings.locale)}{' '}
                        {appCurrency}
                      </Text>
                    </View>
                  )}
                </>
              ) : (
                <Text style={[styles.convOffText, { color: palette.warning }]}>
                  Conversion off — raw value will be recorded directly in {appCurrency}.
                </Text>
              )}
            </View>
          )}

          {analysis &&
            (analysis.competingTotalsMinor.length > 1 ||
              (analysis.calculatedItemsTotalMinor !== null &&
                analysis.calculatedItemsTotalMinor !== undefined &&
                analysis.calculatedItemsTotalMinor > 0 &&
                minorToMajorInput(analysis.calculatedItemsTotalMinor) !== amountInput.trim()) ||
              (analysis.detectedAmountsMinor &&
                analysis.detectedAmountsMinor.length > 0 &&
                (analysis.confidence.level !== 'high' || analysis.totalMinor === null))) && (
              <View style={{ gap: 4 }}>
                <Text style={[styles.fieldLabel, { color: palette.secondaryText }]}>
                  Detected amounts (tap to apply)
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.pickerRow}
                >
                  {analysis.calculatedItemsTotalMinor !== null &&
                    analysis.calculatedItemsTotalMinor !== undefined &&
                    analysis.calculatedItemsTotalMinor > 0 && (
                      <Pressable
                        onPress={() =>
                          setAmountInput(minorToMajorInput(analysis.calculatedItemsTotalMinor!))
                        }
                        style={[
                          styles.selectChip,
                          {
                            backgroundColor:
                              amountInput.trim() ===
                              minorToMajorInput(analysis.calculatedItemsTotalMinor)
                                ? palette.primaryYellow
                                : palette.incomeBg,
                            borderColor:
                              amountInput.trim() ===
                              minorToMajorInput(analysis.calculatedItemsTotalMinor)
                                ? palette.primaryYellow
                                : `${palette.income}60`,
                          },
                        ]}
                      >
                        <AppIcon
                          name="calculator"
                          size={12}
                          color={
                            amountInput.trim() ===
                            minorToMajorInput(analysis.calculatedItemsTotalMinor)
                              ? palette.onYellow
                              : palette.income
                          }
                        />
                        <Text
                          style={[
                            styles.selectChipText,
                            {
                              color:
                                amountInput.trim() ===
                                minorToMajorInput(analysis.calculatedItemsTotalMinor)
                                  ? palette.onYellow
                                  : palette.primaryText,
                              fontVariant: ['tabular-nums'],
                            },
                          ]}
                        >
                          Item sum:{' '}
                          {formatCurrency(
                            analysis.calculatedItemsTotalMinor,
                            normalizedReceiptCurrency,
                            settings.locale
                          )}
                        </Text>
                      </Pressable>
                    )}
                  {Array.from(
                    new Set([
                      ...analysis.competingTotalsMinor,
                      ...(analysis.detectedAmountsMinor ?? []),
                    ])
                  )
                    .slice(0, 8)
                    .map((amtMinor) => {
                      const valStr = minorToMajorInput(amtMinor);
                      const isPicked = amountInput.trim() === valStr;
                      return (
                        <Pressable
                          key={`amt-${amtMinor}`}
                          onPress={() => setAmountInput(valStr)}
                          style={[
                            styles.selectChip,
                            {
                              backgroundColor: isPicked
                                ? palette.primaryYellow
                                : palette.cardBgMuted,
                              borderColor: isPicked
                                ? palette.primaryYellow
                                : palette.cardBorder,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.selectChipText,
                              {
                                color: isPicked
                                  ? palette.onYellow
                                  : palette.primaryText,
                                fontVariant: ['tabular-nums'],
                              },
                            ]}
                          >
                            {formatCurrency(amtMinor, normalizedReceiptCurrency, settings.locale)}
                          </Text>
                        </Pressable>
                      );
                    })}
                </ScrollView>
              </View>
            )}

          <DatePickerField label="Transaction Date" value={txDate} onChange={setTxDate} />

          <Text style={[styles.fieldLabel, { color: palette.secondaryText }]}>Category</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickerRow}>
            {typeCategories.map((c) => {
              const active = categoryId === c.id;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => setCategoryId(c.id)}
                  style={[
                    styles.selectChip,
                    {
                      backgroundColor: active ? palette.primaryYellow : palette.cardBgMuted,
                      borderColor: active ? palette.primaryYellow : palette.cardBorder,
                    },
                  ]}
                >
                  <AppIcon
                    name={c.icon}
                    size={13}
                    color={active ? palette.onYellow : c.color}
                  />
                  <Text
                    style={[
                      styles.selectChipText,
                      { color: active ? palette.onYellow : palette.primaryText },
                    ]}
                  >
                    {c.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={[styles.fieldLabel, { color: palette.secondaryText }]}>Wallet / Account</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickerRow}>
            {activeWallets.map((w) => {
              const active = walletId === w.id;
              return (
                <Pressable
                  key={w.id}
                  onPress={() => setWalletId(w.id)}
                  style={[
                    styles.selectChip,
                    {
                      backgroundColor: active ? palette.primaryYellow : palette.cardBgMuted,
                      borderColor: active ? palette.primaryYellow : palette.cardBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.selectChipText,
                      { color: active ? palette.onYellow : palette.primaryText },
                    ]}
                  >
                    {w.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={[styles.fieldLabel, { color: palette.secondaryText }]}>Notes</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            multiline
            placeholder="Payment method, tax, discount details..."
            placeholderTextColor={palette.mutedText}
            style={[
              styles.input,
              styles.notesInput,
              {
                backgroundColor: palette.cardBgMuted,
                color: palette.primaryText,
                borderColor: palette.cardBorder,
              },
            ]}
          />

          {formError && (
            <Text style={[styles.errorText, { color: palette.expense }]}>{formError}</Text>
          )}
        </View>

        {/* Editable Receipt Items (Always Visible so Digital Receipt shows every item) */}
        <View
          style={[
            styles.formCard,
            { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
          ]}
        >
          <View style={styles.collapseHeader}>
            <Pressable
              onPress={() => setShowItems((v) => !v)}
              style={styles.itemsTitleTap}
            >
              <Text style={[styles.subTitle, { color: palette.primaryText }]}>
                Receipt Items ({draftItems.length})
              </Text>
              <AppIcon
                name={showItems ? 'chevron-down' : 'chevron-right'}
                size={15}
                color={palette.secondaryText}
              />
            </Pressable>
            <Pressable
              onPress={() => {
                setAddingItem((v) => !v);
                setShowItems(true);
              }}
              style={[styles.addItemPillBtn, { backgroundColor: palette.elevatedSurface }]}
            >
              <AppIcon
                name={addingItem ? 'x' : 'plus'}
                size={12}
                color={palette.primaryText}
              />
              <Text style={[styles.addItemPillText, { color: palette.primaryText }]}>
                {addingItem ? 'Cancel' : 'Add Item'}
              </Text>
            </Pressable>
          </View>

          {showItems && (
            <>
              {draftItems.length === 0 ? (
                <Text style={[styles.itemsEmptyHint, { color: palette.secondaryText }]}>
                  No items auto-detected — tap Add Item to list them on your digital receipt.
                </Text>
              ) : (
                <>
                  {draftItems.map((it, idx) => (
                    <View key={`li-${idx}`} style={styles.itemRow}>
                      <Text numberOfLines={1} style={[styles.itemName, { color: palette.primaryText }]}>
                        {it.quantity}× {it.name}
                      </Text>
                      <Text style={[styles.itemAmt, { color: palette.secondaryText }]}>
                        {formatCurrency(it.totalMinor, normalizedReceiptCurrency, settings.locale)}
                      </Text>
                      <Pressable
                        onPress={() => handleRemoveDraftItem(idx)}
                        hitSlop={8}
                        style={styles.itemDelBtn}
                      >
                        <AppIcon name="trash-2" size={14} color={palette.expense} />
                      </Pressable>
                    </View>
                  ))}
                  {(() => {
                    const draftSum = draftItems.reduce((s, it) => s + it.totalMinor, 0);
                    return (
                      <View style={[styles.itemsSumRow, { borderTopColor: palette.divider }]}>
                        <Text style={[styles.itemsSumLabel, { color: palette.secondaryText }]}>
                          Items total:{' '}
                          <Text style={{ color: palette.primaryText, fontFamily: FONT_FAMILY.bold }}>
                            {formatCurrency(draftSum, normalizedReceiptCurrency, settings.locale)}
                          </Text>
                        </Text>
                        {draftSum > 0 && draftSum !== rawReceiptMinor && (
                          <Pressable
                            onPress={() => setAmountInput(minorToMajorInput(draftSum))}
                            style={[styles.applySumChip, { backgroundColor: palette.primaryYellow }]}
                          >
                            <Text style={[styles.applySumText, { color: palette.onYellow }]}>
                              Use as Total
                            </Text>
                          </Pressable>
                        )}
                      </View>
                    );
                  })()}
                </>
              )}

              {addingItem && (
                <View style={[styles.addItemForm, { borderTopColor: palette.divider }]}>
                  <TextInput
                    value={newItemName}
                    onChangeText={setNewItemName}
                    placeholder="Item name (e.g. Fresh Milk 1L)"
                    placeholderTextColor={palette.mutedText}
                    style={[
                      styles.addItemInput,
                      {
                        backgroundColor: palette.cardBgMuted,
                        color: palette.primaryText,
                        borderColor: palette.cardBorder,
                      },
                    ]}
                  />
                  <View style={styles.addItemRow}>
                    <TextInput
                      value={newItemQty}
                      onChangeText={setNewItemQty}
                      keyboardType="decimal-pad"
                      placeholder="Qty"
                      placeholderTextColor={palette.mutedText}
                      style={[
                        styles.addItemInput,
                        styles.addItemQtyInput,
                        {
                          backgroundColor: palette.cardBgMuted,
                          color: palette.primaryText,
                          borderColor: palette.cardBorder,
                        },
                      ]}
                    />
                    <TextInput
                      value={newItemPrice}
                      onChangeText={setNewItemPrice}
                      keyboardType="decimal-pad"
                      placeholder="Total price"
                      placeholderTextColor={palette.mutedText}
                      style={[
                        styles.addItemInput,
                        {
                          flex: 1,
                          backgroundColor: palette.cardBgMuted,
                          color: palette.primaryText,
                          borderColor: palette.cardBorder,
                        },
                      ]}
                    />
                    <Pressable
                      onPress={handleAddDraftItem}
                      style={[styles.addItemSaveBtn, { backgroundColor: palette.primaryYellow }]}
                    >
                      <Text style={[styles.addItemSaveText, { color: palette.onYellow }]}>Add</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </>
          )}
        </View>

        {/* Raw OCR Text */}
        {analysis && analysis.ocr.text.length > 0 && (
          <View
            style={[
              styles.formCard,
              { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
            ]}
          >
            <Pressable onPress={() => setShowRawOcr((v) => !v)} style={styles.collapseHeader}>
              <Text style={[styles.subTitle, { color: palette.primaryText }]}>
                Original Recognized Text
              </Text>
              <AppIcon
                name={showRawOcr ? 'chevron-down' : 'chevron-right'}
                size={16}
                color={palette.secondaryText}
              />
            </Pressable>
            {showRawOcr && (
              <Text style={[styles.rawOcrText, { color: palette.secondaryText }]}>
                {analysis.ocr.text}
              </Text>
            )}
          </View>
        )}
          </>
        )}

        {/* Confirm / Cancel Buttons */}
        <View style={styles.reviewFooter}>
          <Pressable
            onPress={() => router.back()}
            style={[styles.cancelBtn, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
          >
            <Text style={[styles.cancelText, { color: palette.primaryText }]}>Cancel</Text>
          </Pressable>
          <Pressable
            disabled={saving}
            onPress={() => {
              void handleSave();
            }}
            style={[styles.primaryBtn, SHADOW.yellowGlow, { backgroundColor: palette.primaryYellow }]}
          >
            <AppIcon name="check" size={18} color={palette.onYellow} strokeWidth={2.6} />
            <Text numberOfLines={1} style={[styles.primaryBtnText, { color: palette.onYellow }]}>
              {saveButtonLabel}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  reviewTabBar: {
    flexDirection: 'row',
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  reviewTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
  },
  reviewTabText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xs,
  },
  generatedScroll: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.md,
  },
  savedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  savedBadgeText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xs,
  },
  printedPaperWrap: {
    paddingVertical: 4,
  },
  generatedActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  genSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  genSecondaryText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.sm,
  },
  genDoneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: RADIUS.pill,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.sm,
  },
  title: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.lg,
  },
  spacer: { width: 42 },
  captureHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xs,
  },
  captureTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.lg,
    color: '#FFFFFF',
  },
  modeBar: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.sm,
  },
  modeChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  modeChipText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
  },
  cameraStage: {
    flex: 1,
    marginHorizontal: SPACING.md,
    borderRadius: RADIUS.xxl,
    overflow: 'hidden',
    backgroundColor: '#111A2E',
    justifyContent: 'center',
    alignItems: 'center',
  },
  frameOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.lg,
    backgroundColor: 'rgba(6, 10, 20, 0.22)',
  },
  frameOuter: {
    width: '90%',
    height: '78%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  frameBox: {
    width: '100%',
    height: '100%',
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 16,
  },
  corner: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderWidth: 3.5,
  },
  cornerTL: { top: 0, left: 0, borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: 14 },
  cornerTR: { top: 0, right: 0, borderLeftWidth: 0, borderBottomWidth: 0, borderTopRightRadius: 14 },
  cornerBL: { bottom: 0, left: 0, borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: 14 },
  cornerBR: { bottom: 0, right: 0, borderLeftWidth: 0, borderTopWidth: 0, borderBottomRightRadius: 14 },
  laserWrap: {
    position: 'absolute',
    top: 0,
    left: 6,
    right: 6,
    height: 36,
    justifyContent: 'center',
  },
  laserCoreLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: '#FFF65C',
    shadowColor: '#FFF65C',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.95,
    shadowRadius: 8,
  },
  frameHintPill: {
    marginTop: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(17,26,46,0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 99,
  },
  frameHintText: {
    color: '#FFFFFF',
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
  },
  permissionCard: {
    width: '86%',
    borderRadius: RADIUS.xxl,
    borderWidth: 1,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  permTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.lg,
  },
  permDesc: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.sm,
    textAlign: 'center',
    lineHeight: 20,
  },
  permBtn: {
    marginTop: SPACING.xs,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: RADIUS.pill,
  },
  permBtnText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
  ocrNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.sm,
    backgroundColor: 'rgba(255,246,92,0.12)',
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 8,
  },
  ocrNoticeText: {
    flex: 1,
    color: '#E6EAF4',
    fontFamily: FONT_FAMILY.regular,
    fontSize: 11,
    lineHeight: 15,
  },
  captureControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingVertical: SPACING.lg,
  },
  shutterOuter: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
  },
  sideActionBtn: {
    alignItems: 'center',
    gap: 5,
  },
  sideActionCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideActionLabel: {
    color: '#FFFFFF',
    fontFamily: FONT_FAMILY.medium,
    fontSize: 11,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  modalCard: {
    borderRadius: RADIUS.xxl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.lg,
  },
  pasteInput: {
    minHeight: 180,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: SPACING.sm,
    textAlignVertical: 'top',
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
  modalActions: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  sampleBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
  },
  sampleBtnText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.sm,
  },
  analyzeBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
  },
  analyzeBtnText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
  },
  previewMetaWrap: {
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    marginBottom: 4,
  },
  previewMetaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  previewMetaText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: 11,
  },
  previewStage: {
    flex: 1,
    marginHorizontal: SPACING.lg,
    marginVertical: SPACING.sm,
    borderRadius: RADIUS.xxl,
    overflow: 'hidden',
    backgroundColor: '#0A0F1D',
    padding: 6,
  },
  previewImg: {
    width: '100%',
    height: '100%',
  },
  editToolsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
  },
  toolPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  toolPillText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
  },
  previewFooter: {
    flexDirection: 'row',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.lg,
  },
  processingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    padding: SPACING.lg,
  },
  processingFrame: {
    width: '72%',
    height: '42%',
    borderRadius: RADIUS.xxl,
    borderWidth: 1.5,
    overflow: 'hidden',
    position: 'relative',
    marginBottom: SPACING.xs,
  },
  processingPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  processingTint: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(10, 15, 29, 0.24)',
  },
  processingTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xl,
    marginTop: 4,
  },
  processingSub: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.sm,
    marginBottom: 4,
  },
  stepsCard: {
    width: '100%',
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    gap: 10,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotInner: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#111A2E',
  },
  stepLabel: {
    fontSize: FONT_SIZE.xs,
  },
  localPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    marginTop: 4,
  },
  localPillText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
  },
  reviewScroll: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.sm,
  },
  summaryBanner: {
    flexDirection: 'row',
    gap: SPACING.sm,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.sm,
    alignItems: 'center',
  },
  reviewThumb: {
    width: 56,
    height: 74,
    borderRadius: RADIUS.md,
    backgroundColor: '#0A0F1D',
  },
  reviewThumbFallback: {
    width: 56,
    height: 74,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryCopy: { flex: 1, gap: 4 },
  badgeLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  confPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  confText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 10,
  },
  summarySub: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
    lineHeight: 16,
  },
  dupBox: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 6,
  },
  dupTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dupTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
  dupDesc: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
    lineHeight: 17,
  },
  dupActions: {
    flexDirection: 'row',
    gap: SPACING.xs,
    marginTop: 4,
  },
  dupBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
  },
  dupBtnText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xs,
  },
  warnBox: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.sm + 2,
    gap: 4,
  },
  warnTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xs,
  },
  warnItem: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 11,
    lineHeight: 16,
  },
  formCard: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  typeRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
    marginBottom: 4,
  },
  typeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: 'center',
  },
  typeBtnText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
  },
  fieldLabel: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
    marginTop: 4,
  },
  input: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 11,
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.md,
  },
  amountInput: {
    fontFamily: FONT_FAMILY.bold,
    fontVariant: ['tabular-nums'],
  },
  notesInput: {
    minHeight: 64,
    textAlignVertical: 'top',
  },
  rowTwo: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  convCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1.2,
    padding: SPACING.sm + 2,
    gap: 8,
    marginTop: 4,
  },
  calcSummaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 2,
  },
  calcSummaryText: {
    flex: 1,
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 11,
  },
  convHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  convTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  convTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
  },
  convRateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  convRateLabel: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
  },
  convRateInput: {
    minWidth: 74,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  resetRateChip: {
    marginLeft: 'auto',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  resetRateText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 11,
  },
  convHint: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 11,
  },
  convPreviewBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  convFromText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
    fontVariant: ['tabular-nums'],
  },
  convToText: {
    fontFamily: FONT_FAMILY.extraBold,
    fontSize: FONT_SIZE.base,
    fontVariant: ['tabular-nums'],
  },
  convOffText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: 11,
  },
  pickerRow: {
    gap: 6,
    paddingVertical: 2,
  },
  selectChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  selectChipText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
  },
  errorText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
    marginTop: 4,
  },
  collapseHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  subTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.xs,
    paddingVertical: 2,
  },
  itemName: {
    flex: 1,
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
  itemAmt: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
    fontVariant: ['tabular-nums'],
  },
  rawOcrText: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },
  reviewFooter: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  cancelBtn: {
    flex: 0.9,
    paddingVertical: 15,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
  primaryBtn: {
    flex: 1.6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    paddingHorizontal: 12,
    borderRadius: RADIUS.pill,
  },
  primaryBtnText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
  captureModeToggle: {
    flexDirection: 'row',
    alignSelf: 'center',
    gap: 8,
    marginBottom: SPACING.xs,
  },
  captureModeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    backgroundColor: 'rgba(17,26,46,0.65)',
  },
  captureModeText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 11,
  },
  ghostStrip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '16%',
    overflow: 'hidden',
    opacity: 0.38,
    zIndex: 4,
  },
  ghostStripImg: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '580%',
  },
  ghostGuideLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderBottomWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#FFF65C',
  },
  filmstripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xs,
  },
  filmstripScroll: {
    gap: 8,
    paddingVertical: 4,
    alignItems: 'center',
  },
  filmThumbWrap: {
    width: 48,
    height: 62,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#FFF65C',
    position: 'relative',
  },
  filmThumb: {
    width: '100%',
    height: '100%',
  },
  filmBadge: {
    position: 'absolute',
    left: 3,
    bottom: 3,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FFF65C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filmBadgeText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 9,
    color: '#111A2E',
  },
  filmRemove: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: 'rgba(17,26,46,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filmDoneBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
  },
  filmDoneText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xs,
  },
  multiPreviewContent: {
    gap: 10,
    paddingBottom: 10,
  },
  multiPartCard: {
    width: '100%',
    height: 240,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    backgroundColor: '#111A2E',
    position: 'relative',
  },
  multiPartImg: {
    width: '100%',
    height: '100%',
  },
  multiPartHeader: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  multiPartBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(17,26,46,0.82)',
  },
  multiPartBadgeText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 11,
    color: '#FFF65C',
  },
  multiPartDel: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(241,110,134,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemsTitleTap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  addItemPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  addItemPillText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 11,
  },
  itemsEmptyHint: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
    lineHeight: 17,
  },
  itemDelBtn: {
    paddingLeft: 6,
    paddingVertical: 2,
  },
  itemsSumRow: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  itemsSumLabel: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
  applySumChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  applySumText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 11,
  },
  addItemForm: {
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  addItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addItemInput: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
  addItemQtyInput: {
    width: 62,
    textAlign: 'center',
  },
  addItemSaveBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
  },
  addItemSaveText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xs,
  },
});
