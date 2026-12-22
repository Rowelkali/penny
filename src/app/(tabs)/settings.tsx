import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { getDatabase } from '@/database';
import { SUPPORTED_CURRENCIES, getCurrencyInfo } from '@/constants/currencies';
import { exportAndShareCsv } from '@/services/dataPortability/csvExport';
import {
  exportAndShareJsonBackup,
  parseAndAnalyzeBackup,
  pickBackupFile,
} from '@/services/dataPortability/jsonBackup';
import {
  deleteAvatarFile,
  pickProfileImageFromLibrary,
  takeProfilePhotoWithCamera,
} from '@/services/profile/avatarService';
import { authenticateWithBiometrics, isBiometricAvailable } from '@/services/security/biometricService';
import {
  clearPinPasscode,
  setPinPasscode,
  verifyPinPasscode,
} from '@/services/security/pinService';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { BackupAnalysis, DateFormatOption, ThemeOption } from '@/types/models';
import { AppIcon } from '@/components/common/AppIcon';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { AnimatedPressable } from '@/components/common/Motion';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { UserAvatar } from '@/components/common/UserAvatar';
import { PinPad } from '@/components/security/PinPad';

const DATE_FORMATS: DateFormatOption[] = ['MMM D, YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY', 'DD/MM/YYYY'];

const THEME_OPTIONS: {
  key: ThemeOption;
  label: string;
  description: string;
  bgSwatch: string;
  cardSwatch: string;
}[] = [
  {
    key: 'light',
    label: 'Light Mode',
    description: 'Default clean daylight theme',
    bgSwatch: '#F4F6FB',
    cardSwatch: '#FFFFFF',
  },
  {
    key: 'navy',
    label: 'Deep Navy',
    description: 'Classic dark navy theme',
    bgSwatch: '#111A2E',
    cardSwatch: '#232F50',
  },
  {
    key: 'oled',
    label: 'OLED Navy',
    description: 'High-contrast dark',
    bgSwatch: '#080D18',
    cardSwatch: '#161F36',
  },
];

function getThemeLabel(theme: ThemeOption): string {
  return THEME_OPTIONS.find((t) => t.key === theme)?.label ?? 'Light Mode';
}

export default function SettingsScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const settings = usePennyStore((s) => s.settings);
  const transactionsWithDetails = usePennyStore((s) => s.transactionsWithDetails);
  const updateSettings = usePennyStore((s) => s.updateSettings);
  const startInteractiveGuide = usePennyStore((s) => s.startInteractiveGuide);
  const restoreFromBackup = usePennyStore((s) => s.restoreFromBackup);
  const clearAllData = usePennyStore((s) => s.clearAllData);
  const showToast = usePennyStore((s) => s.showToast);

  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState(settings.userName);
  const [updatingAvatar, setUpdatingAvatar] = useState(false);
  const [currencyModalOpen, setCurrencyModalOpen] = useState(false);
  const [dateModalOpen, setDateModalOpen] = useState(false);
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [licenseModalOpen, setLicenseModalOpen] = useState(false);
  const [clearStep, setClearStep] = useState<0 | 1 | 2>(0);
  const [backupAnalysis, setBackupAnalysis] = useState<BackupAnalysis | null>(null);
  const [bioLabel, setBioLabel] = useState('Biometric Lock');
  const [bioSupported, setBioSupported] = useState(false);
  const [pinModalStep, setPinModalStep] = useState<'closed' | 'enter_new' | 'confirm_new' | 'verify_remove'>('closed');
  const [pinDraft, setPinDraft] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinShakeKey, setPinShakeKey] = useState(0);

  useEffect(() => {
    isBiometricAvailable().then((info) => {
      setBioLabel(info.label);
      setBioSupported(info.available && info.enrolled);
    });
  }, []);

  const currentCurrency = getCurrencyInfo(settings.currencyCode);

  const handleToggleBiometric = async (next: boolean) => {
    if (next) {
      if (!bioSupported) {
        showToast('Set up Face ID or Fingerprint in device settings first', 'warning');
        return;
      }
      const ok = await authenticateWithBiometrics(`Enable ${bioLabel} for Penny`);
      if (!ok) {
        showToast('Authentication cancelled', 'info');
        return;
      }
    }
    await updateSettings({ biometricLockEnabled: next });
    showToast(next ? `${bioLabel} enabled` : `${bioLabel} disabled`, 'info');
  };

  const handleExportCsv = async () => {
    try {
      await exportAndShareCsv(transactionsWithDetails, settings.currencyCode);
      showToast('CSV exported', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed', 'error');
    }
  };

  const handleExportJson = async () => {
    try {
      const db = await getDatabase();
      await exportAndShareJsonBackup(db);
      showToast('JSON backup exported', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Backup failed', 'error');
    }
  };

  const handleStartRestore = async () => {
    try {
      const raw = await pickBackupFile();
      if (!raw) return;
      const db = await getDatabase();
      const analysis = await parseAndAnalyzeBackup(raw, db);
      setBackupAnalysis(analysis);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid backup file', 'error');
    }
  };

  const handlePickAvatar = async (source: 'library' | 'camera') => {
    setUpdatingAvatar(true);
    try {
      const result =
        source === 'camera'
          ? await takeProfilePhotoWithCamera(settings.avatarUri)
          : await pickProfileImageFromLibrary(settings.avatarUri);
      if (result.status === 'picked') {
        await updateSettings({ avatarUri: result.uri });
        showToast('Profile picture updated', 'success');
      } else if (result.status === 'denied') {
        showToast(result.message, 'warning');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update profile picture', 'error');
    } finally {
      setUpdatingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!settings.avatarUri) return;
    deleteAvatarFile(settings.avatarUri);
    await updateSettings({ avatarUri: null });
    showToast('Profile picture removed', 'info');
  };

  const renderSettingRow = (opts: {
    icon: string;
    iconColor?: string;
    title: string;
    subtitle?: string;
    value?: string;
    onPress?: () => void;
    rightElement?: React.ReactNode;
    isLast?: boolean;
    danger?: boolean;
  }) => {
    const inner = (
      <>
        <View
          style={[
            styles.rowIcon,
            { backgroundColor: opts.danger ? palette.dangerBg : `${opts.iconColor ?? palette.accentText}22` },
          ]}
        >
          <AppIcon
            name={opts.icon}
            size={17}
            color={opts.danger ? palette.expense : opts.iconColor ?? palette.accentText}
          />
        </View>
        <View style={styles.rowCopy}>
          <Text style={[styles.rowTitle, { color: opts.danger ? palette.expense : palette.primaryText }]}>
            {opts.title}
          </Text>
          {opts.subtitle ? (
            <Text style={[styles.rowSub, { color: palette.secondaryText }]}>{opts.subtitle}</Text>
          ) : null}
        </View>
        {opts.rightElement ? (
          opts.rightElement
        ) : (
          <View style={styles.rowRight}>
            {opts.value ? (
              <Text style={[styles.rowVal, { color: palette.secondaryText }]}>{opts.value}</Text>
            ) : null}
            {opts.onPress ? (
              <AppIcon name="chevron-right" size={16} color={palette.mutedText} />
            ) : null}
          </View>
        )}
      </>
    );

    const borderStyle = !opts.isLast
      ? { borderBottomWidth: 1, borderBottomColor: palette.divider }
      : undefined;

    if (!opts.onPress) {
      return <View style={[styles.row, borderStyle]}>{inner}</View>;
    }

    return (
      <AnimatedPressable
        onPress={opts.onPress}
        scaleDown={0.982}
        pressedOpacity={0.86}
        haptic="selection"
        contentStyle={[styles.row, borderStyle]}
      >
        {inner}
      </AnimatedPressable>
    );
  };

  return (
    <ScreenContainer>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(insets.bottom, 16) + 96 },
        ]}
      >
        <Text style={[styles.pageTitle, { color: palette.primaryText }]}>Settings</Text>

        {/* Profile Card */}
        <AnimatedPressable
          scaleDown={0.975}
          haptic="selection"
          onPress={() => {
            setNameDraft(settings.userName);
            setNameModalOpen(true);
          }}
          contentStyle={[styles.profileCard, SHADOW.card, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
        >
          <UserAvatar
            name={settings.userName}
            avatarUri={settings.avatarUri}
            size={52}
            editable
          />
          <View style={styles.rowCopy}>
            <Text style={[styles.profileName, { color: palette.primaryText }]}>{settings.userName}</Text>
            <Text style={[styles.rowSub, { color: palette.secondaryText }]}>
              Tap to edit name or profile picture
            </Text>
          </View>
          <AppIcon name="pencil" size={16} color={palette.secondaryText} />
        </AnimatedPressable>

        {/* Penny AI & Receipts */}
        <Text style={[styles.sectionTitle, { color: palette.secondaryText }]}>
          Penny AI & Receipts
        </Text>
        <View style={[styles.card, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
          {renderSettingRow({
            icon: 'scan-line',
            iconColor: palette.primaryYellow,
            title: 'Scan Receipt',
            subtitle: 'Capture or import receipts locally',
            onPress: () => router.push('/scan-receipt'),
          })}
          {renderSettingRow({
            icon: 'image',
            iconColor: palette.chartBlue,
            title: 'Receipt Library',
            subtitle: 'View images, OCR text & linked transactions',
            onPress: () => router.push('/receipts'),
          })}
          {renderSettingRow({
            icon: 'sparkles',
            iconColor: palette.chartPurple,
            title: 'Ask Penny AI',
            subtitle: 'Conversational local financial insights',
            onPress: () => router.push('/ask-ai'),
          })}
          {renderSettingRow({
            icon: 'cpu',
            iconColor: palette.income,
            title: 'AI & Automation Settings',
            subtitle: 'Local models, auto-save & privacy rules',
            onPress: () => router.push('/ai-settings'),
            isLast: true,
          })}
        </View>

        {/* Quick Management */}
        <Text style={[styles.sectionTitle, { color: palette.secondaryText }]}>Management</Text>
        <View style={[styles.card, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
          {renderSettingRow({
            icon: 'wallet',
            iconColor: palette.chartBlue,
            title: 'Wallets & Accounts',
            subtitle: 'Add, edit, or archive manual wallets',
            onPress: () => router.push('/wallets'),
          })}
          {renderSettingRow({
            icon: 'target',
            iconColor: palette.primaryYellow,
            title: 'Budgets',
            subtitle: 'Monthly category limits & tracking',
            onPress: () => router.push('/budgets'),
          })}
          {renderSettingRow({
            icon: 'tag',
            iconColor: palette.chartPurple,
            title: 'Categories',
            subtitle: 'Customize icons & colors',
            onPress: () => router.push('/categories'),
          })}
          {renderSettingRow({
            icon: 'file-text',
            iconColor: palette.income,
            title: 'Financial Reports',
            subtitle: 'Daily, weekly, monthly & annual summaries',
            onPress: () => router.push('/reports'),
          })}
          {renderSettingRow({
            icon: 'help-circle',
            iconColor: palette.primaryYellow,
            title: 'Interactive App Tour',
            subtitle: 'Step-by-step guide to every button & feature',
            onPress: () => {
              startInteractiveGuide();
              router.navigate('/(tabs)');
            },
            isLast: true,
          })}
        </View>

        {/* Preferences */}
        <Text style={[styles.sectionTitle, { color: palette.secondaryText }]}>Preferences</Text>
        <View style={[styles.card, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
          {renderSettingRow({
            icon: 'coins',
            iconColor: palette.primaryYellow,
            title: 'Currency',
            value: `${currentCurrency.symbol} ${currentCurrency.code}`,
            onPress: () => setCurrencyModalOpen(true),
          })}
          {renderSettingRow({
            icon: 'calendar',
            iconColor: palette.chartBlue,
            title: 'Date Format',
            value: settings.dateFormat,
            onPress: () => setDateModalOpen(true),
          })}
          {renderSettingRow({
            icon: 'sparkles',
            iconColor: palette.chartPurple,
            title: 'Theme',
            value: getThemeLabel(settings.theme),
            onPress: () => setThemeModalOpen(true),
          })}
          {renderSettingRow({
            icon: 'calendar-clock',
            iconColor: palette.chartOrange,
            title: 'Week Starts On',
            value: settings.weekStartDay === 1 ? 'Monday' : 'Sunday',
            onPress: () =>
              updateSettings({ weekStartDay: settings.weekStartDay === 1 ? 0 : 1 }),
            isLast: true,
          })}
        </View>

        {/* Notifications */}
        <Text style={[styles.sectionTitle, { color: palette.secondaryText }]}>Notifications</Text>
        <View style={[styles.card, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
          {renderSettingRow({
            icon: 'bell',
            iconColor: palette.primaryYellow,
            title: 'Budget Alerts & Reminders',
            subtitle: settings.notificationsEnabled ? 'Enabled (local only)' : 'Off',
            onPress: () => router.push('/notifications'),
            isLast: true,
          })}
        </View>

        {/* Privacy & Security */}
        <Text style={[styles.sectionTitle, { color: palette.secondaryText }]}>Privacy</Text>
        <View style={[styles.card, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
          {renderSettingRow({
            icon: 'fingerprint',
            iconColor: palette.income,
            title: bioLabel,
            subtitle: 'App-entry lock (does not encrypt SQLite)',
            rightElement: (
              <Switch
                value={settings.biometricLockEnabled}
                onValueChange={handleToggleBiometric}
                trackColor={{ false: palette.elevatedSurface, true: palette.isDark ? palette.primaryYellow : palette.accentText }}
                thumbColor={palette.white}
              />
            ),
          })}
          {renderSettingRow({
            icon: 'key-round',
            iconColor: palette.accentText,
            title: '4-Digit PIN Passcode',
            subtitle: settings.pinLockEnabled
              ? 'Enabled as lock & biometric fallback'
              : 'Add a local 4-digit fallback passcode',
            rightElement: (
              <Switch
                value={settings.pinLockEnabled}
                onValueChange={(next) => {
                  setPinError(null);
                  setPinDraft('');
                  setPinModalStep(next ? 'enter_new' : 'verify_remove');
                }}
                trackColor={{ false: palette.elevatedSurface, true: palette.isDark ? palette.primaryYellow : palette.accentText }}
                thumbColor={palette.white}
              />
            ),
          })}
          {renderSettingRow({
            icon: 'shield-check',
            iconColor: palette.chartBlue,
            title: 'Data Privacy & Security Model',
            subtitle: 'How Penny stores & protects your data',
            onPress: () => setPrivacyModalOpen(true),
            isLast: true,
          })}
        </View>

        {/* Data Management */}
        <Text style={[styles.sectionTitle, { color: palette.secondaryText }]}>Data Management</Text>
        <View style={[styles.card, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
          {renderSettingRow({
            icon: 'file-spreadsheet',
            iconColor: palette.income,
            title: 'Export CSV',
            subtitle: 'Share all transactions as a spreadsheet',
            onPress: handleExportCsv,
          })}
          {renderSettingRow({
            icon: 'download',
            iconColor: palette.chartBlue,
            title: 'Export JSON Backup',
            subtitle: 'Wallets, txns, budgets, transfers, goals & recurring',
            onPress: handleExportJson,
          })}
          {renderSettingRow({
            icon: 'upload',
            iconColor: palette.primaryYellow,
            title: 'Restore JSON Backup',
            subtitle: 'Validate & safely merge or replace records',
            onPress: handleStartRestore,
          })}
          {renderSettingRow({
            icon: 'trash-2',
            title: 'Clear All Data',
            subtitle: 'Permanently delete local wallets, budgets & transactions',
            danger: true,
            onPress: () => setClearStep(1),
            isLast: true,
          })}
        </View>

        {/* About */}
        <Text style={[styles.sectionTitle, { color: palette.secondaryText }]}>About Penny</Text>
        <View style={[styles.card, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
          {renderSettingRow({
            icon: 'info',
            iconColor: palette.secondaryText,
            title: 'Version',
            value: '1.5.0',
          })}
          {renderSettingRow({
            icon: 'shield',
            iconColor: palette.primaryYellow,
            title: 'Open-Source License',
            value: 'MIT',
            onPress: () => setLicenseModalOpen(true),
          })}
          {renderSettingRow({
            icon: 'laptop',
            iconColor: palette.chartBlue,
            title: 'Source Repository',
            subtitle: 'https://github.com/Rowelkali/penny',
            isLast: true,
          })}
        </View>
      </ScrollView>

      {/* Edit Profile Modal (Name & Photo) */}
      <Modal visible={nameModalOpen} transparent animationType="fade" onRequestClose={() => setNameModalOpen(false)}>
        <Pressable style={[styles.overlay, { backgroundColor: palette.overlay }]} onPress={() => setNameModalOpen(false)}>
          <Pressable style={[styles.modalCard, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]} onPress={() => {}}>
            <Text style={[styles.modalTitle, { color: palette.primaryText }]}>Edit Profile</Text>

            <View style={styles.profilePreviewWrap}>
              <Pressable onPress={() => handlePickAvatar('library')} disabled={updatingAvatar}>
                <UserAvatar
                  name={nameDraft.trim() || settings.userName}
                  avatarUri={settings.avatarUri}
                  size={92}
                  editable
                />
              </Pressable>

              <View style={styles.photoActionsRow}>
                <Pressable
                  onPress={() => handlePickAvatar('library')}
                  disabled={updatingAvatar}
                  style={[styles.photoBtn, { backgroundColor: palette.elevatedSurface }]}
                >
                  <AppIcon name="user" size={14} color={palette.accentText} />
                  <Text style={[styles.photoBtnText, { color: palette.primaryText }]}>Choose Photo</Text>
                </Pressable>
                <Pressable
                  onPress={() => handlePickAvatar('camera')}
                  disabled={updatingAvatar}
                  style={[styles.photoBtn, { backgroundColor: palette.elevatedSurface }]}
                >
                  <AppIcon name="camera" size={14} color={palette.accentText} />
                  <Text style={[styles.photoBtnText, { color: palette.primaryText }]}>Take Photo</Text>
                </Pressable>
              </View>

              {settings.avatarUri && (
                <Pressable onPress={handleRemoveAvatar} hitSlop={8}>
                  <Text style={[styles.removePhotoText, { color: palette.expense }]}>
                    Remove Profile Picture
                  </Text>
                </Pressable>
              )}
            </View>

            <View style={styles.nameFieldWrap}>
              <Text style={[styles.rowSub, { color: palette.secondaryText }]}>Display Name</Text>
              <TextInput
                value={nameDraft}
                onChangeText={setNameDraft}
                placeholder="Alex"
                placeholderTextColor={palette.mutedText}
                style={[styles.input, { backgroundColor: palette.elevatedSurface, color: palette.primaryText }]}
              />
            </View>

            <View style={styles.modalActions}>
              <Pressable onPress={() => setNameModalOpen(false)} style={[styles.modalBtn, { backgroundColor: palette.elevatedSurface }]}>
                <Text style={[styles.modalBtnText, { color: palette.primaryText }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  await updateSettings({ userName: nameDraft.trim() || 'Alex' });
                  setNameModalOpen(false);
                }}
                style={[styles.modalBtn, { backgroundColor: palette.primaryYellow }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.onYellow }]}>Save</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Currency Modal */}
      <Modal visible={currencyModalOpen} transparent animationType="slide" onRequestClose={() => setCurrencyModalOpen(false)}>
        <Pressable style={[styles.overlay, { backgroundColor: palette.overlay }]} onPress={() => setCurrencyModalOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder }]} onPress={() => {}}>
            <Text style={[styles.modalTitle, { color: palette.primaryText }]}>Select Currency</Text>
            <Text style={[styles.modalNote, { color: palette.secondaryText }]}>
              Changing currency only updates formatting symbols. Existing numbers are never converted.
            </Text>
            <ScrollView style={{ maxHeight: 360 }}>
              {SUPPORTED_CURRENCIES.map((c) => {
                const active = c.code === settings.currencyCode;
                return (
                  <Pressable
                    key={c.code}
                    onPress={async () => {
                      await updateSettings({ currencyCode: c.code, locale: c.locale });
                      setCurrencyModalOpen(false);
                      showToast(`Currency set to ${c.code}`, 'success');
                    }}
                    style={[styles.currencyRow, active && { backgroundColor: palette.primaryYellowDim }]}
                  >
                    <Text style={[styles.currencySym, { color: active ? palette.accentText : palette.primaryText }]}>
                      {c.symbol}
                    </Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowTitle, { color: palette.primaryText }]}>{c.code}</Text>
                      <Text style={[styles.rowSub, { color: palette.secondaryText }]}>{c.name}</Text>
                    </View>
                    {active && <AppIcon name="check" size={18} color={palette.accentText} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Date Format Modal */}
      <Modal visible={dateModalOpen} transparent animationType="fade" onRequestClose={() => setDateModalOpen(false)}>
        <Pressable style={[styles.overlay, { backgroundColor: palette.overlay }]} onPress={() => setDateModalOpen(false)}>
          <Pressable style={[styles.modalCard, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]} onPress={() => {}}>
            <Text style={[styles.modalTitle, { color: palette.primaryText }]}>Date Format</Text>
            {DATE_FORMATS.map((fmt) => (
              <Pressable
                key={fmt}
                onPress={async () => {
                  await updateSettings({ dateFormat: fmt });
                  setDateModalOpen(false);
                }}
                style={[styles.currencyRow, settings.dateFormat === fmt && { backgroundColor: palette.primaryYellowDim }]}
              >
                <Text style={[styles.rowTitle, { color: palette.primaryText, flex: 1 }]}>{fmt}</Text>
                {settings.dateFormat === fmt && <AppIcon name="check" size={18} color={palette.accentText} />}
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Theme Picker Modal */}
      <Modal visible={themeModalOpen} transparent animationType="fade" onRequestClose={() => setThemeModalOpen(false)}>
        <Pressable style={[styles.overlay, { backgroundColor: palette.overlay }]} onPress={() => setThemeModalOpen(false)}>
          <Pressable style={[styles.modalCard, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]} onPress={() => {}}>
            <Text style={[styles.modalTitle, { color: palette.primaryText }]}>Appearance</Text>
            <Text style={[styles.modalNote, { color: palette.secondaryText }]}>
              Deep Navy dark mode is the default. Light Mode is optional.
            </Text>
            {THEME_OPTIONS.map((opt) => {
              const active = settings.theme === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={async () => {
                    await updateSettings({ theme: opt.key });
                    setThemeModalOpen(false);
                    showToast(`Theme set to ${opt.label}`, 'success');
                  }}
                  style={[
                    styles.currencyRow,
                    active && { backgroundColor: palette.primaryYellowDim },
                  ]}
                >
                  <View style={[styles.themeSwatchOuter, { backgroundColor: opt.bgSwatch, borderColor: palette.cardBorder }]}>
                    <View style={[styles.themeSwatchInner, { backgroundColor: opt.cardSwatch }]} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: palette.primaryText }]}>{opt.label}</Text>
                    <Text style={[styles.rowSub, { color: palette.secondaryText }]}>{opt.description}</Text>
                  </View>
                  {active && <AppIcon name="check" size={18} color={palette.accentText} />}
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Privacy Info Modal */}
      <Modal visible={privacyModalOpen} transparent animationType="fade" onRequestClose={() => setPrivacyModalOpen(false)}>
        <Pressable style={[styles.overlay, { backgroundColor: palette.overlay }]} onPress={() => setPrivacyModalOpen(false)}>
          <Pressable style={[styles.modalCard, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]} onPress={() => {}}>
            <Text style={[styles.modalTitle, { color: palette.primaryText }]}>Privacy & Storage Model</Text>
            <Text style={[styles.bodyText, { color: palette.secondaryText }]}>
              • All financial records are stored locally in an on-device SQLite database (penny.db).{'\n\n'}
              • Penny contains no bank integrations, cloud sync servers, ads, or analytics trackers.{'\n\n'}
              • Optional biometric lock protects app entry using your device’s native authentication API. It does not encrypt the underlying SQLite database file.{'\n\n'}
              • Exported CSV and JSON backup files are unencrypted plaintext — store them securely.
            </Text>
            <Pressable
              onPress={() => setPrivacyModalOpen(false)}
              style={[styles.modalBtn, { backgroundColor: palette.primaryYellow, marginTop: SPACING.sm }]}
            >
              <Text style={[styles.modalBtnText, { color: palette.onYellow }]}>Got It</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* License Modal */}
      <Modal visible={licenseModalOpen} transparent animationType="fade" onRequestClose={() => setLicenseModalOpen(false)}>
        <Pressable style={[styles.overlay, { backgroundColor: palette.overlay }]} onPress={() => setLicenseModalOpen(false)}>
          <Pressable style={[styles.modalCard, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]} onPress={() => {}}>
            <Text style={[styles.modalTitle, { color: palette.primaryText }]}>MIT License</Text>
            <Text style={[styles.bodyText, { color: palette.secondaryText }]}>
              Copyright © 2026 Penny Contributors.{'\n\n'}
              Permission is hereby granted, free of charge, to any person obtaining a copy of this software to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies under the MIT License.
            </Text>
            <Pressable
              onPress={() => setLicenseModalOpen(false)}
              style={[styles.modalBtn, { backgroundColor: palette.primaryYellow, marginTop: SPACING.sm }]}
            >
              <Text style={[styles.modalBtnText, { color: palette.onYellow }]}>Close</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Restore Backup Confirmation Preview */}
      <Modal visible={!!backupAnalysis} transparent animationType="fade" onRequestClose={() => setBackupAnalysis(null)}>
        <Pressable style={[styles.overlay, { backgroundColor: palette.overlay }]} onPress={() => setBackupAnalysis(null)}>
          <Pressable style={[styles.modalCard, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]} onPress={() => {}}>
            <Text style={[styles.modalTitle, { color: palette.primaryText }]}>Restore Backup</Text>
            {backupAnalysis && (
              <>
                <Text style={[styles.bodyText, { color: palette.secondaryText }]}>
                  Validated backup containing:{'\n'}
                  • {backupAnalysis.counts.wallets.incoming} wallets ({backupAnalysis.counts.wallets.newCount} new, {backupAnalysis.counts.wallets.duplicate} duplicates){'\n'}
                  • {backupAnalysis.counts.categories.incoming} categories ({backupAnalysis.counts.categories.newCount} new){'\n'}
                  • {backupAnalysis.counts.transactions.incoming} transactions ({backupAnalysis.counts.transactions.newCount} new, {backupAnalysis.counts.transactions.duplicate} duplicates){'\n'}
                  • {backupAnalysis.counts.budgets.incoming} budgets ({backupAnalysis.counts.budgets.newCount} new)
                </Text>
                <View style={styles.restoreBtns}>
                  <Pressable
                    onPress={async () => {
                      const payload = backupAnalysis.payload;
                      setBackupAnalysis(null);
                      await restoreFromBackup(payload, 'merge');
                    }}
                    style={[styles.modalBtn, { backgroundColor: palette.primaryYellow }]}
                  >
                    <Text style={[styles.modalBtnText, { color: palette.onYellow }]}>
                      Merge New Only
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={async () => {
                      const payload = backupAnalysis.payload;
                      setBackupAnalysis(null);
                      await restoreFromBackup(payload, 'replace');
                    }}
                    style={[styles.modalBtn, { backgroundColor: palette.dangerBg }]}
                  >
                    <Text style={[styles.modalBtnText, { color: palette.expense }]}>
                      Replace Existing Data
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setBackupAnalysis(null)}
                    style={[styles.modalBtn, { backgroundColor: palette.elevatedSurface }]}
                  >
                    <Text style={[styles.modalBtnText, { color: palette.primaryText }]}>Cancel</Text>
                  </Pressable>
                </View>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Clear All Data — Step 1 */}
      <ConfirmDialog
        visible={clearStep === 1}
        title="Clear All Local Data?"
        message="This will permanently delete all wallets, transactions, budgets, and custom categories on this device. Consider exporting a JSON backup first."
        confirmLabel="Continue"
        destructive
        onCancel={() => setClearStep(0)}
        onConfirm={() => setClearStep(2)}
      />

      {/* Clear All Data — Step 2 */}
      <ConfirmDialog
        visible={clearStep === 2}
        title="Are You Absolutely Sure?"
        message="This action cannot be undone. All financial history stored in Penny will be erased."
        confirmLabel="Erase Everything"
        destructive
        onCancel={() => setClearStep(0)}
        onConfirm={async () => {
          setClearStep(0);
          await clearAllData();
        }}
      />

      {/* 4-Digit PIN Setup / Remove Modal */}
      <Modal
        visible={pinModalStep !== 'closed'}
        transparent
        animationType="fade"
        onRequestClose={() => setPinModalStep('closed')}
      >
        <View style={[styles.pinOverlay, { backgroundColor: palette.primaryBg }]}>
          <PinPad
            key={pinModalStep}
            title={
              pinModalStep === 'enter_new'
                ? 'Set 4-Digit PIN'
                : pinModalStep === 'confirm_new'
                  ? 'Confirm Your PIN'
                  : 'Enter Current PIN'
            }
            subtitle={
              pinModalStep === 'enter_new'
                ? 'Stored as a salted SHA-256 hash inside SecureStore.'
                : pinModalStep === 'confirm_new'
                  ? 'Re-enter your 4-digit passcode to confirm.'
                  : 'Confirm your passcode to turn off PIN lock.'
            }
            errorMessage={pinError}
            shakeKey={pinShakeKey}
            onCancel={() => {
              setPinModalStep('closed');
              setPinDraft('');
              setPinError(null);
            }}
            onComplete={async (pin) => {
              if (pinModalStep === 'enter_new') {
                setPinDraft(pin);
                setPinError(null);
                setPinModalStep('confirm_new');
              } else if (pinModalStep === 'confirm_new') {
                if (pin !== pinDraft) {
                  setPinError('PINs did not match. Try again.');
                  setPinShakeKey((k) => k + 1);
                  return;
                }
                await setPinPasscode(pin);
                await updateSettings({ pinLockEnabled: true });
                setPinModalStep('closed');
                setPinDraft('');
                setPinError(null);
                showToast('4-digit PIN passcode enabled', 'success');
              } else if (pinModalStep === 'verify_remove') {
                const ok = await verifyPinPasscode(pin);
                if (!ok) {
                  setPinError('Incorrect PIN.');
                  setPinShakeKey((k) => k + 1);
                  return;
                }
                await clearPinPasscode();
                await updateSettings({ pinLockEnabled: false });
                setPinModalStep('closed');
                setPinDraft('');
                setPinError(null);
                showToast('PIN passcode disabled', 'info');
              }
            }}
          />
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    gap: SPACING.sm,
  },
  pageTitle: {
    fontFamily: FONT_FAMILY.extraBold,
    fontSize: 28,
    marginBottom: SPACING.xs,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    marginBottom: SPACING.xs,
  },
  profileName: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.lg },
  profilePreviewWrap: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  photoActionsRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  photoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
  },
  photoBtnText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
  },
  removePhotoText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
    marginTop: 2,
  },
  nameFieldWrap: {
    gap: 6,
  },
  sectionTitle: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginTop: SPACING.sm,
    marginLeft: 4,
  },
  card: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: 14,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCopy: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: FONT_FAMILY.semiBold, fontSize: FONT_SIZE.base },
  rowSub: { fontFamily: FONT_FAMILY.regular, fontSize: FONT_SIZE.xs, lineHeight: 16 },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowVal: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.sm },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: SPACING.xl },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  sheet: {
    width: '100%',
    maxWidth: 420,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  modalTitle: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.xl },
  modalNote: { fontFamily: FONT_FAMILY.regular, fontSize: FONT_SIZE.xs, lineHeight: 17 },
  bodyText: { fontFamily: FONT_FAMILY.regular, fontSize: FONT_SIZE.sm, lineHeight: 20 },
  input: {
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.base,
  },
  modalActions: { flexDirection: 'row', gap: SPACING.sm },
  modalBtn: { paddingVertical: 13, paddingHorizontal: 16, borderRadius: RADIUS.pill, alignItems: 'center', flex: 1 },
  modalBtnText: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.md },
  currencyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: 12,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADIUS.md,
  },
  currencySym: { fontFamily: FONT_FAMILY.bold, fontSize: 20, width: 32, textAlign: 'center' },
  themeSwatchOuter: {
    width: 34,
    height: 34,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeSwatchInner: {
    width: 18,
    height: 18,
    borderRadius: 6,
  },
  restoreBtns: { gap: SPACING.xs },
  pinOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
