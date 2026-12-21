import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import {
  checkModelDeviceCompatibility,
  downloadLocalAiModel,
  getLocalAiModelCatalog,
  getLocalAiRuntimeStatus,
  removeLocalAiModel,
  syncInstalledModelsFromDisk,
} from '@/services/ai/localAiEngine';
import { getReceiptStorageStats } from '@/services/ai/receiptImageService';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/theme';
import type { LocalAiModelInfo, ScanMode } from '@/types/models';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ScreenContainer } from '@/components/common/ScreenContainer';

const SCAN_MODES: { key: ScanMode; label: string }[] = [
  { key: 'auto', label: 'Auto Detect' },
  { key: 'expense', label: 'Expense' },
  { key: 'income', label: 'Income' },
];

export default function AiSettingsScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const settings = usePennyStore((s) => s.settings);
  const receipts = usePennyStore((s) => s.receipts);
  const updateSettings = usePennyStore((s) => s.updateSettings);
  const showToast = usePennyStore((s) => s.showToast);

  const [refreshTick, setRefreshTick] = useState(0);
  const [downloadConfirm, setDownloadConfirm] = useState<LocalAiModelInfo | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState(0);

  useEffect(() => {
    let active = true;
    void syncInstalledModelsFromDisk().then(() => {
      if (!active) return;
      setRefreshTick((t) => t + 1);
      const currentActiveId = usePennyStore.getState().settings.aiActiveModelId;
      if (currentActiveId) {
        const compat = checkModelDeviceCompatibility(currentActiveId);
        if (!compat.safe) {
          void updateSettings({ aiActiveModelId: null });
          showToast(
            compat.reason ?? 'Active AI model was safely paused on this device.',
            'warning'
          );
        }
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runtime = useMemo(
    () => getLocalAiRuntimeStatus(settings.aiActiveModelId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings.aiActiveModelId, refreshTick]
  );
  const models = useMemo(
    () => getLocalAiModelCatalog(settings.aiActiveModelId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings.aiActiveModelId, refreshTick]
  );
  const storageStats = useMemo(() => getReceiptStorageStats(), [receipts.length]);
  const storageMb = (storageStats.totalBytes / (1024 * 1024)).toFixed(1);

  const handleConfirmDownload = async () => {
    const target = downloadConfirm;
    setDownloadConfirm(null);
    if (!target) return;

    setDownloadingId(target.id);
    setDownloadProgress(0.01);
    const res = await downloadLocalAiModel(target.id, (p) => setDownloadProgress(p));
    setDownloadingId(null);
    setDownloadProgress(0);
    setRefreshTick((t) => t + 1);

    if (res.ok) {
      await updateSettings({ aiActiveModelId: target.id });
      showToast(res.message, 'success');
    } else {
      showToast(res.message, 'info');
    }
  };

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <View style={styles.header}>
        <CircleIconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
        <Text style={[styles.title, { color: palette.primaryText }]}>Penny AI & Models</Text>
        <View style={styles.spacer} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Engine Status Card */}
        <View
          style={[
            styles.statusCard,
            { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
          ]}
        >
          <View style={styles.statusTop}>
            <View style={[styles.statusIcon, { backgroundColor: palette.primaryYellowDim }]}>
              <AppIcon name="cpu" size={20} color={palette.accentText} />
            </View>
            <View style={styles.statusCopy}>
              <Text style={[styles.statusTitle, { color: palette.primaryText }]}>
                On-Device Recognition Status
              </Text>
              <Text style={[styles.statusSub, { color: palette.secondaryText }]}>
                {runtime.statusMessage}
              </Text>
            </View>
          </View>

          <View style={styles.badgesRow}>
            <View
              style={[
                styles.badge,
                { backgroundColor: runtime.ocrAvailable ? palette.incomeBg : palette.warningBg },
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  { color: runtime.ocrAvailable ? palette.income : palette.warning },
                ]}
              >
                OCR: {runtime.ocrEngineLabel}
              </Text>
            </View>
            <View style={[styles.badge, { backgroundColor: palette.elevatedSurface }]}>
              <Text style={[styles.badgeText, { color: palette.primaryText }]}>
                LLM: {runtime.executorchLinked ? 'ExecuTorch Ready' : 'Parser Fallback'}
              </Text>
            </View>
            {typeof runtime.deviceRamGb === 'number' && runtime.deviceRamGb > 0 && (
              <View style={[styles.badge, { backgroundColor: palette.elevatedSurface }]}>
                <Text style={[styles.badgeText, { color: palette.secondaryText }]}>
                  RAM: {runtime.deviceRamGb.toFixed(1)} GB
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* Core Controls */}
        <Text style={[styles.sectionLabel, { color: palette.secondaryText }]}>
          RECOGNITION & AUTOMATION
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
          ]}
        >
          <View style={[styles.switchRow, { borderBottomColor: palette.divider, borderBottomWidth: 1 }]}>
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, { color: palette.primaryText }]}>Enable Penny AI</Text>
              <Text style={[styles.rowDesc, { color: palette.secondaryText }]}>
                Smart recognition & Ask Penny AI assistant
              </Text>
            </View>
            <Switch
              value={settings.aiEnabled}
              onValueChange={(v) => {
                void updateSettings({ aiEnabled: v });
              }}
              trackColor={{ false: palette.elevatedSurface, true: palette.primaryYellow }}
              thumbColor={settings.aiEnabled ? palette.onYellow : palette.secondaryText}
            />
          </View>

          <View style={[styles.switchRow, { borderBottomColor: palette.divider, borderBottomWidth: 1 }]}>
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, { color: palette.primaryText }]}>Enable Receipt Scanner</Text>
              <Text style={[styles.rowDesc, { color: palette.secondaryText }]}>
                Show Scan Receipt on the + button and dashboard
              </Text>
            </View>
            <Switch
              value={settings.receiptScannerEnabled}
              onValueChange={(v) => {
                void updateSettings({ receiptScannerEnabled: v });
              }}
              trackColor={{ false: palette.elevatedSurface, true: palette.primaryYellow }}
              thumbColor={settings.receiptScannerEnabled ? palette.onYellow : palette.secondaryText}
            />
          </View>

          <View style={[styles.switchRow, { borderBottomColor: palette.divider, borderBottomWidth: 1 }]}>
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, { color: palette.primaryText }]}>
                Auto-Save High-Confidence
              </Text>
              <Text style={[styles.rowDesc, { color: palette.secondaryText }]}>
                Only saves when amount, currency, type, date & math check pass with zero duplicates
              </Text>
            </View>
            <Switch
              value={settings.aiAutoSaveEnabled}
              onValueChange={(v) => {
                void updateSettings({ aiAutoSaveEnabled: v });
              }}
              trackColor={{ false: palette.elevatedSurface, true: palette.primaryYellow }}
              thumbColor={settings.aiAutoSaveEnabled ? palette.onYellow : palette.secondaryText}
            />
          </View>

          <View style={[styles.switchRow, { borderBottomColor: palette.divider, borderBottomWidth: 1 }]}>
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, { color: palette.primaryText }]}>
                Retain Receipt Images
              </Text>
              <Text style={[styles.rowDesc, { color: palette.secondaryText }]}>
                Store local photos ({storageStats.fileCount} files • {storageMb} MB)
              </Text>
            </View>
            <Switch
              value={settings.aiRetainReceiptImages}
              onValueChange={(v) => {
                void updateSettings({ aiRetainReceiptImages: v });
              }}
              trackColor={{ false: palette.elevatedSurface, true: palette.primaryYellow }}
              thumbColor={settings.aiRetainReceiptImages ? palette.onYellow : palette.secondaryText}
            />
          </View>

          <View style={styles.switchRow}>
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, { color: palette.primaryText }]}>
                Wi-Fi Only Model Downloads
              </Text>
              <Text style={[styles.rowDesc, { color: palette.secondaryText }]}>
                Prevent large AI downloads on mobile data
              </Text>
            </View>
            <Switch
              value={settings.aiWifiOnlyDownload}
              onValueChange={(v) => {
                void updateSettings({ aiWifiOnlyDownload: v });
              }}
              trackColor={{ false: palette.elevatedSurface, true: palette.primaryYellow }}
              thumbColor={settings.aiWifiOnlyDownload ? palette.onYellow : palette.secondaryText}
            />
          </View>
        </View>

        {/* Default Scan Mode & Category Mode */}
        <Text style={[styles.sectionLabel, { color: palette.secondaryText }]}>DEFAULTS</Text>
        <View
          style={[
            styles.card,
            { backgroundColor: palette.cardBg, borderColor: palette.cardBorder, padding: SPACING.md, gap: SPACING.sm },
          ]}
        >
          <Text style={[styles.rowTitle, { color: palette.primaryText }]}>Default Scan Mode</Text>
          <View style={styles.pillRow}>
            {SCAN_MODES.map((m) => {
              const active = settings.aiDefaultScanMode === m.key;
              return (
                <Pressable
                  key={m.key}
                  onPress={() => {
                    void updateSettings({ aiDefaultScanMode: m.key });
                  }}
                  style={[
                    styles.modePill,
                    {
                      backgroundColor: active ? palette.primaryYellow : palette.elevatedSurface,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.modePillText,
                      { color: active ? palette.onYellow : palette.primaryText },
                    ]}
                  >
                    {m.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.divider, { backgroundColor: palette.divider }]} />

          <Text style={[styles.rowTitle, { color: palette.primaryText }]}>Category Assignment</Text>
          <View style={styles.pillRow}>
            {[
              { key: 'auto_suggest' as const, label: 'Auto-Suggest' },
              { key: 'always_ask' as const, label: 'Always Ask' },
            ].map((opt) => {
              const active = settings.aiDefaultCategoryMode === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => {
                    void updateSettings({ aiDefaultCategoryMode: opt.key });
                  }}
                  style={[
                    styles.modePill,
                    { backgroundColor: active ? palette.primaryYellow : palette.elevatedSurface },
                  ]}
                >
                  <Text
                    style={[
                      styles.modePillText,
                      { color: active ? palette.onYellow : palette.primaryText },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Local ExecuTorch Model Management */}
        <Text style={[styles.sectionLabel, { color: palette.secondaryText }]}>
          OPTIONAL LOCAL LLM MODELS (EXECUTORCH)
        </Text>
        <View style={styles.modelsList}>
          {models.map((m) => {
            const isDownloading = downloadingId === m.id;
            return (
              <View
                key={m.id}
                style={[
                  styles.modelCard,
                  { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
                ]}
              >
                <View style={styles.modelTop}>
                  <View style={styles.modelCopy}>
                    <View style={styles.modelTitleRow}>
                      <Text style={[styles.modelName, { color: palette.primaryText }]}>{m.name}</Text>
                      {m.recommended && (
                        <View style={[styles.recBadge, { backgroundColor: palette.primaryYellowDim }]}>
                          <Text style={[styles.recText, { color: palette.accentText }]}>
                            Recommended
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text style={[styles.modelMeta, { color: palette.secondaryText }]}>
                      {m.sizeLabel} • {m.minRamGb} GB+ RAM • {m.provider}
                    </Text>
                    <Text style={[styles.modelDesc, { color: palette.secondaryText }]}>
                      {m.description}
                    </Text>
                    {m.isCompatibleWithDevice === false && m.compatibilityNote && (
                      <View
                        style={[
                          styles.compatWarnPill,
                          { backgroundColor: palette.dangerBg, borderColor: `${palette.expense}50` },
                        ]}
                      >
                        <AppIcon name="alert-triangle" size={13} color={palette.expense} />
                        <Text style={[styles.compatWarnText, { color: palette.expense }]}>
                          {m.compatibilityNote}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>

                {isDownloading && (
                  <View style={[styles.progressTrack, { backgroundColor: palette.elevatedSurface }]}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width: `${Math.round(downloadProgress * 100)}%`,
                          backgroundColor: palette.primaryYellow,
                        },
                      ]}
                    />
                  </View>
                )}

                <View style={styles.modelActions}>
                  {m.isDownloaded ? (
                    m.isCompatibleWithDevice === false ? (
                      <Pressable
                        onPress={() => {
                          removeLocalAiModel(m.id);
                          if (settings.aiActiveModelId === m.id) {
                            void updateSettings({ aiActiveModelId: null });
                          }
                          setRefreshTick((t) => t + 1);
                          showToast(`${m.name} removed (${m.sizeLabel} freed)`, 'success');
                        }}
                        style={[styles.modelBtn, { backgroundColor: palette.dangerBg }]}
                      >
                        <AppIcon name="trash-2" size={14} color={palette.expense} />
                        <Text style={[styles.modelBtnText, { color: palette.expense }]}>
                          Remove &amp; Free {m.sizeLabel}
                        </Text>
                      </Pressable>
                    ) : (
                      <>
                        <Pressable
                          onPress={() => {
                            void updateSettings({ aiActiveModelId: m.isActive ? null : m.id });
                          }}
                          style={[
                            styles.modelBtn,
                            {
                              backgroundColor: m.isActive
                                ? palette.incomeBg
                                : palette.primaryYellow,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.modelBtnText,
                              { color: m.isActive ? palette.income : palette.onYellow },
                            ]}
                          >
                            {m.isActive ? 'Active' : 'Activate'}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            removeLocalAiModel(m.id);
                            if (m.isActive) void updateSettings({ aiActiveModelId: null });
                            setRefreshTick((t) => t + 1);
                            showToast(`${m.name} removed`, 'info');
                          }}
                          style={[styles.modelBtn, { backgroundColor: palette.dangerBg }]}
                        >
                          <Text style={[styles.modelBtnText, { color: palette.expense }]}>
                            Remove
                          </Text>
                        </Pressable>
                      </>
                    )
                  ) : (
                    <Pressable
                      onPress={() => {
                        if (m.isCompatibleWithDevice === false) {
                          showToast(
                            m.compatibilityNote ?? 'This model exceeds your device memory limit.',
                            'warning'
                          );
                        } else if (m.downloadStatus !== 'unsupported') {
                          setDownloadConfirm(m);
                        } else {
                          showToast(
                            'ExecuTorch native runtime is not linked in Expo Go. Install the Penny APK or IPA to download local LLM models.',
                            'info'
                          );
                        }
                      }}
                      disabled={isDownloading || m.isCompatibleWithDevice === false}
                      style={[
                        styles.modelBtn,
                        {
                          backgroundColor:
                            m.downloadStatus === 'unsupported' || m.isCompatibleWithDevice === false
                              ? palette.elevatedSurface
                              : palette.primaryYellow,
                          opacity: m.isCompatibleWithDevice === false ? 0.65 : 1,
                        },
                      ]}
                    >
                      <AppIcon
                        name={m.isCompatibleWithDevice === false ? 'alert-triangle' : 'download'}
                        size={14}
                        color={
                          m.downloadStatus === 'unsupported' || m.isCompatibleWithDevice === false
                            ? palette.secondaryText
                            : palette.onYellow
                        }
                      />
                      <Text
                        style={[
                          styles.modelBtnText,
                          {
                            color:
                              m.downloadStatus === 'unsupported' || m.isCompatibleWithDevice === false
                                ? palette.secondaryText
                                : palette.onYellow,
                          },
                        ]}
                      >
                        {m.isCompatibleWithDevice === false
                          ? `Too Heavy for Device (${m.sizeLabel})`
                          : m.downloadStatus === 'unsupported'
                            ? `Requires APK/IPA Build (${m.sizeLabel})`
                            : isDownloading
                              ? `Downloading ${Math.round(downloadProgress * 100)}%`
                              : `Download (${m.sizeLabel})`}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        </View>

        {/* Privacy Promise */}
        <View
          style={[
            styles.privacyBox,
            { backgroundColor: palette.incomeBg, borderColor: `${palette.income}40` },
          ]}
        >
          <AppIcon name="shield-check" size={18} color={palette.income} />
          <Text style={[styles.privacyText, { color: palette.primaryText }]}>
            Penny AI runs 100% locally. No receipt images, OCR text, or financial records are ever sent to Gemini, OpenAI, Claude, or any cloud service.
          </Text>
        </View>
      </ScrollView>

      <ConfirmDialog
        visible={downloadConfirm !== null}
        title="Download Local AI Model?"
        message={
          downloadConfirm
            ? `Download ${downloadConfirm.name} (${downloadConfirm.sizeLabel}) for offline use?${settings.aiWifiOnlyDownload ? ' Make sure you are connected to Wi-Fi.' : ''}`
            : ''
        }
        confirmLabel="Approve Download"
        onCancel={() => setDownloadConfirm(null)}
        onConfirm={() => {
          void handleConfirmDownload();
        }}
      />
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
    paddingBottom: SPACING.md,
  },
  title: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.lg,
  },
  spacer: { width: 42 },
  scroll: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.md,
  },
  statusCard: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  statusTop: {
    flexDirection: 'row',
    gap: SPACING.sm,
    alignItems: 'flex-start',
  },
  statusIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusCopy: { flex: 1, gap: 3 },
  statusTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
  },
  statusSub: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
    lineHeight: 17,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  badgeText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 11,
  },
  sectionLabel: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 11,
    letterSpacing: 0.7,
    marginTop: 4,
  },
  card: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 4,
  },
  rowCopy: { flex: 1, gap: 2 },
  rowTitle: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.md,
  },
  rowDesc: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
    lineHeight: 16,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  modePill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
  },
  modePillText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
  },
  divider: {
    height: 1,
    marginVertical: 2,
  },
  modelsList: {
    gap: SPACING.sm,
  },
  modelCard: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  modelTop: { flexDirection: 'row', gap: SPACING.sm },
  modelCopy: { flex: 1, gap: 3 },
  modelTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    flexWrap: 'wrap',
  },
  modelName: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
  },
  recBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  recText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 10,
  },
  modelMeta: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
  },
  modelDesc: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
    lineHeight: 16,
  },
  compatWarnPill: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 7,
    marginTop: 4,
  },
  compatWarnText: {
    flex: 1,
    fontFamily: FONT_FAMILY.medium,
    fontSize: 11,
    lineHeight: 15,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
  },
  modelActions: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  modelBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
  },
  modelBtnText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xs,
  },
  privacyBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.md,
  },
  privacyText: {
    flex: 1,
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
    lineHeight: 18,
  },
});
