import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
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
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type {
  ReceiptAnalysisResult,
  ScanMode,
  TransactionType,
} from '@/types/models';
import { formatCurrency, minorToMajorInput, parseAmountToMinor } from '@/utils/currency';
import { getTodayString } from '@/utils/dates';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { DatePickerField } from '@/components/common/DatePickerField';
import { ScreenContainer } from '@/components/common/ScreenContainer';

type ScannerStep = 'capture' | 'preview' | 'processing' | 'review';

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
  const showToast = usePennyStore((s) => s.showToast);

  const initialMode: ScanMode =
    params.mode === 'expense' || params.mode === 'income' || params.mode === 'auto'
      ? params.mode
      : settings.aiDefaultScanMode;

  const [permission, requestPermission] = useCameraPermissions();
  const [step, setStep] = useState<ScannerStep>('capture');
  const [scanMode, setScanMode] = useState<ScanMode>(initialMode);
  const [torch, setTorch] = useState(false);

  // Captured/imported image state
  const [originalUri, setOriginalUri] = useState<string | null>(null);
  const [workingUri, setWorkingUri] = useState<string | null>(null);
  const [workingWidth, setWorkingWidth] = useState<number>(0);
  const [workingHeight, setWorkingHeight] = useState<number>(0);
  const [imageHash, setImageHash] = useState<string | null>(null);
  const [processingStage, setProcessingStage] = useState('Optimizing receipt image...');

  // Manual text fallback modal
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [manualTextDraft, setManualTextDraft] = useState('');

  // Recognition & editable review state
  const [analysis, setAnalysis] = useState<ReceiptAnalysisResult | null>(null);
  const [showRawOcr, setShowRawOcr] = useState(false);
  const [showItems, setShowItems] = useState(true);
  const [saving, setSaving] = useState(false);

  // Editable form fields
  const [title, setTitle] = useState('');
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [amountInput, setAmountInput] = useState('');
  const [currencyCode, setCurrencyCode] = useState(settings.currencyCode);
  const [txDate, setTxDate] = useState(getTodayString());
  const [categoryId, setCategoryId] = useState<string>('');
  const [walletId, setWalletId] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const ocrInfo = useMemo(() => getOcrEngineInfo(), []);
  const activeWallets = useMemo(() => wallets.filter((w) => !w.isArchived), [wallets]);
  const typeCategories = useMemo(
    () => categories.filter((c) => c.type === txType && !c.isArchived),
    [categories, txType]
  );

  const populateReview = (res: ReceiptAnalysisResult) => {
    setAnalysis(res);
    setTitle(res.merchantName ?? '');
    setTxType(res.transactionType);
    setAmountInput(res.totalMinor ? minorToMajorInput(res.totalMinor) : '');
    setCurrencyCode(res.currencyCode || settings.currencyCode);
    setTxDate(res.transactionDate ?? getTodayString());
    const catPool = categories.filter((c) => c.type === res.transactionType && !c.isArchived);
    const defaultCat =
      settings.aiDefaultCategoryMode === 'always_ask'
        ? ''
        : res.suggestedCategoryId ?? catPool[0]?.id ?? '';
    setCategoryId(defaultCat);
    setWalletId(res.suggestedWalletId ?? activeWallets[0]?.id ?? '');
    setNotes(res.notes ?? '');
    setShowRawOcr(res.confidence.level === 'low' || res.totalMinor === null);
    setFormError(null);
  };

  const applyAndRunPipeline = async (opts: {
    imageUri?: string | null;
    overrideText?: string | null;
  }) => {
    setStep('processing');
    setFormError(null);

    try {
      let finalImageUri = opts.imageUri ?? null;
      let computedHash: string | null = null;

      if (finalImageUri) {
        setProcessingStage('Optimizing receipt image...');
        const processed = await preprocessReceiptImage(finalImageUri, { maxWidth: 1800 });
        finalImageUri = processed.uri;
        setWorkingUri(processed.uri);
        computedHash = await computeReceiptImageHash(processed.uri);
        setImageHash(computedHash);
      }

      setProcessingStage('Running on-device text recognition...');
      const ocr =
        opts.overrideText !== undefined && opts.overrideText !== null
          ? buildManualOcrResult(opts.overrideText)
          : finalImageUri
            ? await recognizeReceiptImage(finalImageUri)
            : buildManualOcrResult('');

      setProcessingStage('Extracting & validating financial fields...');
      const { aiOutput, warning: aiWarning } = await runLocalAiReceiptExtraction({
        ocrText: ocr.text,
        scanMode,
        categories,
        preferredCurrency: settings.currencyCode,
        activeModelId: settings.aiActiveModelId,
        aiEnabled: settings.aiEnabled,
      });

      setProcessingStage('Checking for duplicate receipts...');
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

      // Strict 6-point Auto-Save gate: only saves automatically when ALL checks pass!
      if (
        res.confidence.canAutoSave &&
        res.totalMinor !== null &&
        res.totalMinor > 0 &&
        res.transactionDate &&
        res.suggestedWalletId &&
        res.suggestedCategoryId
      ) {
        setProcessingStage('Auto-saving verified transaction...');
        const persistedPath =
          finalImageUri && settings.aiRetainReceiptImages
            ? await persistReceiptImage(finalImageUri)
            : null;
        await saveReceiptAndTransaction({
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
        router.back();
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
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.9 });
      if (photo?.uri) {
        setOriginalUri(photo.uri);
        setWorkingUri(photo.uri);
        setWorkingWidth(photo.width);
        setWorkingHeight(photo.height);
        setStep('preview');
      }
    } catch {
      showToast('Failed to capture photo. Try again.', 'error');
    }
  };

  const handlePickGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showToast('Photo library permission is required to import receipts.', 'warning');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.9,
    });
    if (!result.canceled && result.assets && result.assets[0]) {
      const asset = result.assets[0];
      setOriginalUri(asset.uri);
      setWorkingUri(asset.uri);
      setWorkingWidth(asset.width);
      setWorkingHeight(asset.height);
      setStep('preview');
    }
  };

  const handleRotate = async () => {
    if (!workingUri) return;
    try {
      const res = await preprocessReceiptImage(workingUri, { rotateDegrees: 90, maxWidth: 1800 });
      setWorkingUri(res.uri);
      setWorkingWidth(res.width);
      setWorkingHeight(res.height);
    } catch {
      showToast('Could not rotate image.', 'error');
    }
  };

  const handleSmartCrop = async () => {
    if (!workingUri || workingWidth < 100 || workingHeight < 100) return;
    try {
      const insetX = Math.round(workingWidth * 0.08);
      const insetY = Math.round(workingHeight * 0.08);
      const res = await preprocessReceiptImage(workingUri, {
        crop: {
          originX: insetX,
          originY: insetY,
          width: Math.max(100, workingWidth - insetX * 2),
          height: Math.max(100, workingHeight - insetY * 2),
        },
        maxWidth: 1800,
      });
      setWorkingUri(res.uri);
      setWorkingWidth(res.width);
      setWorkingHeight(res.height);
      showToast('Cropped closer to receipt frame', 'info');
    } catch {
      showToast('Could not crop image.', 'error');
    }
  };

  const handleSave = async () => {
    const trimmedTitle = title.trim();
    const amountMinor = parseAmountToMinor(amountInput, {
      allowZero: false,
      allowNegative: false,
    });

    if (!trimmedTitle) {
      setFormError('Enter a merchant or transaction title.');
      return;
    }
    if (amountMinor === null) {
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

    setSaving(true);
    setFormError(null);
    try {
      const persistedPath =
        workingUri && settings.aiRetainReceiptImages
          ? await persistReceiptImage(workingUri)
          : null;

      await saveReceiptAndTransaction({
        existingReceiptId: params.rescanReceiptId ?? null,
        isAutoSaved: false,
        transaction: {
          title: trimmedTitle,
          amountMinor,
          type: txType,
          categoryId,
          walletId,
          transactionDate: txDate,
          notes: notes.trim() || null,
          recognitionConfidence: analysis?.confidence.score ?? null,
        },
        receipt: {
          imagePath: persistedPath,
          imageHash,
          merchantName: trimmedTitle,
          documentType: analysis?.documentType ?? 'unknown',
          transactionDate: txDate,
          amountMinor,
          currencyCode,
          ocrText: analysis?.ocr.text ?? null,
          confidenceScore: analysis?.confidence.score ?? null,
          processingStatus: 'saved',
          items: (analysis?.items ?? []).map((it) => ({
            name: it.name,
            quantity: it.quantity,
            unitPriceMinor: it.unitPriceMinor,
            totalMinor: it.totalMinor,
            categoryId: it.categoryId,
          })),
        },
      });
      router.back();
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
        <View style={styles.captureHeader}>
          <CircleIconButton
            icon="x"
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

        <View style={styles.cameraStage}>
          {canUseCamera ? (
            <>
              <CameraView
                ref={cameraRef}
                style={StyleSheet.absoluteFill}
                facing="back"
                enableTorch={torch}
              />
              {/* Receipt guidance frame overlay */}
              <View pointerEvents="none" style={styles.frameOverlay}>
                <View style={styles.frameBox}>
                  <View style={[styles.corner, styles.cornerTL, { borderColor: palette.primaryYellow }]} />
                  <View style={[styles.corner, styles.cornerTR, { borderColor: palette.primaryYellow }]} />
                  <View style={[styles.corner, styles.cornerBL, { borderColor: palette.primaryYellow }]} />
                  <View style={[styles.corner, styles.cornerBR, { borderColor: palette.primaryYellow }]} />
                </View>
                <Text style={styles.frameHint}>Align receipt inside the frame</Text>
              </View>
            </>
          ) : (
            <View style={[styles.permissionCard, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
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
            <Text style={styles.sideActionLabel}>Gallery</Text>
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

  // STEP 2: Review Captured Photo (Rotate / Crop / Retake / Continue)
  if (step === 'preview') {
    return (
      <ScreenContainer edges={['top', 'bottom']}>
        <View style={styles.header}>
          <CircleIconButton
            icon="chevron-left"
            accessibilityLabel="Retake"
            onPress={() => setStep('capture')}
          />
          <Text style={[styles.title, { color: palette.primaryText }]}>Review Photo</Text>
          <View style={styles.spacer} />
        </View>

        <View style={styles.previewStage}>
          {workingUri && (
            <Image source={{ uri: workingUri }} resizeMode="contain" style={styles.previewImg} />
          )}
        </View>

        <View style={styles.editToolsRow}>
          <Pressable
            onPress={() => {
              void handleRotate();
            }}
            style={[styles.toolPill, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
          >
            <AppIcon name="rotate-cw" size={16} color={palette.primaryText} />
            <Text style={[styles.toolPillText, { color: palette.primaryText }]}>Rotate 90°</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              void handleSmartCrop();
            }}
            style={[styles.toolPill, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
          >
            <AppIcon name="crop" size={16} color={palette.primaryText} />
            <Text style={[styles.toolPillText, { color: palette.primaryText }]}>Crop</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              if (originalUri) setWorkingUri(originalUri);
            }}
            style={[styles.toolPill, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
          >
            <AppIcon name="rotate-ccw" size={16} color={palette.primaryText} />
            <Text style={[styles.toolPillText, { color: palette.primaryText }]}>Reset</Text>
          </Pressable>
        </View>

        <View style={styles.previewFooter}>
          <Pressable
            onPress={() => setStep('capture')}
            style={[styles.cancelBtn, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
          >
            <Text style={[styles.cancelText, { color: palette.primaryText }]}>Retake</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              void applyAndRunPipeline({ imageUri: workingUri });
            }}
            style={[styles.primaryBtn, SHADOW.yellowGlow, { backgroundColor: palette.primaryYellow }]}
          >
            <AppIcon name="sparkles" size={18} color={palette.onYellow} />
            <Text style={[styles.primaryBtnText, { color: palette.onYellow }]}>
              Recognize Receipt
            </Text>
          </Pressable>
        </View>
      </ScreenContainer>
    );
  }

  // STEP 3: Offline Processing
  if (step === 'processing') {
    return (
      <ScreenContainer edges={['top', 'bottom']}>
        <View style={styles.processingWrap}>
          <ActivityIndicator size="large" color={palette.primaryYellow} />
          <Text style={[styles.processingTitle, { color: palette.primaryText }]}>
            Penny AI is analyzing...
          </Text>
          <Text style={[styles.processingSub, { color: palette.secondaryText }]}>
            {processingStage}
          </Text>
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

  // STEP 4: AI Review & Confirm
  const conf = analysis?.confidence;
  const confColor =
    conf?.level === 'high'
      ? palette.income
      : conf?.level === 'medium'
        ? palette.warning
        : palette.expense;

  return (
    <ScreenContainer edges={['top', 'bottom']}>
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
        {/* Top Summary Card with Thumbnail + Confidence */}
        <View
          style={[
            styles.summaryBanner,
            { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
          ]}
        >
          {workingUri ? (
            <Image source={{ uri: workingUri }} style={styles.reviewThumb} />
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
                currencyCode,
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
                Total Amount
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
                onChangeText={(v) => setCurrencyCode(v.toUpperCase().slice(0, 5))}
                autoCapitalize="characters"
                style={[
                  styles.input,
                  {
                    backgroundColor: palette.cardBgMuted,
                    color: palette.primaryText,
                    borderColor: palette.cardBorder,
                  },
                ]}
              />
            </View>
          </View>

          {analysis &&
            (analysis.competingTotalsMinor.length > 1 ||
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
                            {formatCurrency(amtMinor, currencyCode, settings.locale)}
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

        {/* Extracted Line Items */}
        {analysis && analysis.items.length > 0 && (
          <View
            style={[
              styles.formCard,
              { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
            ]}
          >
            <Pressable
              onPress={() => setShowItems((v) => !v)}
              style={styles.collapseHeader}
            >
              <Text style={[styles.subTitle, { color: palette.primaryText }]}>
                Extracted Line Items ({analysis.items.length})
              </Text>
              <AppIcon
                name={showItems ? 'chevron-down' : 'chevron-right'}
                size={16}
                color={palette.secondaryText}
              />
            </Pressable>
            {showItems &&
              analysis.items.map((it, idx) => (
                <View key={`li-${idx}`} style={styles.itemRow}>
                  <Text numberOfLines={1} style={[styles.itemName, { color: palette.primaryText }]}>
                    {it.quantity}× {it.name}
                  </Text>
                  <Text style={[styles.itemAmt, { color: palette.secondaryText }]}>
                    {formatCurrency(it.totalMinor, currencyCode, settings.locale)}
                  </Text>
                </View>
              ))}
          </View>
        )}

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
            <Text style={[styles.primaryBtnText, { color: palette.onYellow }]}>
              {saving
                ? 'Saving...'
                : analysis?.duplicates.hasPotentialDuplicate
                  ? 'Save Separately'
                  : 'Confirm & Save'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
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
    padding: SPACING.xl,
  },
  frameBox: {
    width: '86%',
    height: '72%',
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderWidth: 3.5,
  },
  cornerTL: { top: 0, left: 0, borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: 12 },
  cornerTR: { top: 0, right: 0, borderLeftWidth: 0, borderBottomWidth: 0, borderTopRightRadius: 12 },
  cornerBL: { bottom: 0, left: 0, borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: 12 },
  cornerBR: { bottom: 0, right: 0, borderLeftWidth: 0, borderTopWidth: 0, borderBottomRightRadius: 12 },
  frameHint: {
    marginTop: SPACING.md,
    color: '#FFFFFF',
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
    backgroundColor: 'rgba(17,26,46,0.65)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 99,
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
  previewStage: {
    flex: 1,
    margin: SPACING.lg,
    borderRadius: RADIUS.xxl,
    overflow: 'hidden',
    backgroundColor: '#0A0F1D',
  },
  previewImg: {
    width: '100%',
    height: '100%',
  },
  editToolsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
  },
  toolPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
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
    padding: SPACING.xl,
  },
  processingTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xl,
    marginTop: SPACING.xs,
  },
  processingSub: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.sm,
  },
  localPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    marginTop: SPACING.sm,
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
    height: 70,
    borderRadius: RADIUS.md,
  },
  reviewThumbFallback: {
    width: 56,
    height: 70,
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
    borderRadius: RADIUS.pill,
  },
  primaryBtnText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
});
