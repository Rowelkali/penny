import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { calculateAllWalletBalances } from '@/services/finance/calculations';
import { SELECTABLE_CATEGORY_COLORS } from '@/constants/categories';
import { WALLET_ICONS, WALLET_TYPES, getWalletTypeMeta } from '@/constants/wallets';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { AccountType, WalletWithBalance } from '@/types/models';
import { formatCurrency, minorToMajorInput, parseAmountToMinor } from '@/utils/currency';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { WalletIcon } from '@/components/common/WalletIcon';
import { WalletPresetPicker } from '@/components/wallets/WalletPresetPicker';

export default function WalletsScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const wallets = usePennyStore((s) => s.wallets);
  const transactions = usePennyStore((s) => s.transactions);
  const transfers = usePennyStore((s) => s.transfers);
  const settings = usePennyStore((s) => s.settings);
  const addWallet = usePennyStore((s) => s.addWallet);
  const updateWallet = usePennyStore((s) => s.updateWallet);
  const archiveWallet = usePennyStore((s) => s.archiveWallet);
  const unarchiveWallet = usePennyStore((s) => s.unarchiveWallet);
  const deleteWallet = usePennyStore((s) => s.deleteWallet);

  const walletBalances = useMemo(
    () => calculateAllWalletBalances(wallets, transactions, transfers),
    [wallets, transactions, transfers]
  );
  const activeWallets = walletBalances.filter((w) => !w.isArchived);
  const archivedWallets = walletBalances.filter((w) => w.isArchived);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<WalletWithBalance | null>(null);
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('cash');
  const [openingBalance, setOpeningBalance] = useState('');
  const [icon, setIcon] = useState('wallet');
  const [color, setColor] = useState('#28A7E0');
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WalletWithBalance | null>(null);

  const openCreate = () => {
    setEditingWallet(null);
    setName('');
    setAccountType('cash');
    setOpeningBalance('');
    setIcon('cash-bills');
    setColor('#22C55E');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (w: WalletWithBalance) => {
    setEditingWallet(w);
    setName(w.name);
    setAccountType(w.accountType);
    setOpeningBalance(minorToMajorInput(w.openingBalanceMinor));
    setIcon(w.icon);
    setColor(w.color);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError('Enter a wallet name.');
      return;
    }
    const openingMinor =
      openingBalance.trim() === ''
        ? 0
        : parseAmountToMinor(openingBalance, { allowZero: true, allowNegative: true });
    if (openingMinor === null) {
      setFormError('Enter a valid opening balance amount.');
      return;
    }

    if (editingWallet) {
      await updateWallet(editingWallet.id, {
        name: trimmed,
        accountType,
        openingBalanceMinor: openingMinor,
        icon,
        color,
      });
    } else {
      await addWallet({
        name: trimmed,
        accountType,
        openingBalanceMinor: openingMinor,
        icon,
        color,
      });
    }
    setModalOpen(false);
  };

  const renderWalletCard = (w: WalletWithBalance) => {
    const meta = getWalletTypeMeta(w.accountType);
    return (
      <View
        key={w.id}
        style={[
          styles.card,
          SHADOW.card,
          { backgroundColor: palette.cardBg, borderColor: palette.cardBorder, opacity: w.isArchived ? 0.72 : 1 },
        ]}
      >
        <View style={styles.cardTop}>
          <WalletIcon icon={w.icon} color={w.color} containerSize={44} />
          <View style={styles.cardCopy}>
            <Text style={[styles.cardName, { color: palette.primaryText }]}>{w.name}</Text>
            <Text style={[styles.cardSub, { color: palette.secondaryText }]}>
              {meta.label} · {w.transactionCount} {w.transactionCount === 1 ? 'txn' : 'txns'}
              {w.isArchived ? ' · Archived' : ''}
            </Text>
          </View>
          <Text style={[styles.balanceText, { color: palette.primaryText }]}>
            {formatCurrency(w.balanceMinor, settings.currencyCode, settings.locale)}
          </Text>
        </View>

        <View style={[styles.cardActions, { borderTopColor: palette.divider }]}>
          <Pressable onPress={() => openEdit(w)} style={styles.actionItem}>
            <AppIcon name="pencil" size={14} color={palette.secondaryText} />
            <Text style={[styles.actionLabel, { color: palette.secondaryText }]}>Edit</Text>
          </Pressable>
          <Pressable
            onPress={() => (w.isArchived ? unarchiveWallet(w.id) : archiveWallet(w.id))}
            style={styles.actionItem}
          >
            <AppIcon name={w.isArchived ? 'rotate-ccw' : 'archive'} size={14} color={palette.secondaryText} />
            <Text style={[styles.actionLabel, { color: palette.secondaryText }]}>
              {w.isArchived ? 'Restore' : 'Archive'}
            </Text>
          </Pressable>
          <Pressable onPress={() => setDeleteTarget(w)} style={styles.actionItem}>
            <AppIcon name="trash-2" size={14} color={palette.expense} />
            <Text style={[styles.actionLabel, { color: palette.expense }]}>Delete</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <View style={styles.header}>
        <CircleIconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
        <Text style={[styles.headerTitle, { color: palette.primaryText }]}>Wallets & Accounts</Text>
        <CircleIconButton
          icon="plus"
          backgroundColor={palette.primaryYellow}
          iconColor={palette.onYellow}
          accessibilityLabel="Add wallet"
          onPress={openCreate}
        />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={[styles.infoBanner, { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder }]}>
          <AppIcon name="info" size={16} color={palette.accentText} />
          <Text style={[styles.infoText, { color: palette.secondaryText }]}>
            Wallets are manual local records. Balances include opening balance + income − expenses ± transfers.
          </Text>
        </View>

        {activeWallets.length >= 2 && (
          <Pressable
            onPress={() => router.push('/transfers')}
            style={[
              styles.transferBar,
              { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
            ]}
          >
            <View style={[styles.transferIconWrap, { backgroundColor: `${palette.chartBlue}22` }]}>
              <AppIcon name="arrow-left-right" size={16} color={palette.chartBlue} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardName, { color: palette.primaryText }]}>
                Transfer Between Wallets
              </Text>
              <Text style={[styles.cardSub, { color: palette.secondaryText }]}>
                Move money without inflating income or expenses
              </Text>
            </View>
            <AppIcon name="chevron-right" size={16} color={palette.secondaryText} />
          </Pressable>
        )}

        {activeWallets.length === 0 && archivedWallets.length === 0 ? (
          <EmptyState
            icon="wallet"
            title="No wallets yet"
            description="Create your first manual wallet to start tracking balances."
            actionLabel="Add Wallet"
            onAction={openCreate}
          />
        ) : (
          <>
            {activeWallets.length > 0 && (
              <View style={styles.group}>
                <Text style={[styles.groupLabel, { color: palette.secondaryText }]}>Active Wallets</Text>
                {activeWallets.map(renderWalletCard)}
              </View>
            )}
            {archivedWallets.length > 0 && (
              <View style={styles.group}>
                <Text style={[styles.groupLabel, { color: palette.secondaryText }]}>Archived</Text>
                {archivedWallets.map(renderWalletCard)}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Add / Edit Wallet Modal */}
      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <Pressable style={[styles.overlay, { backgroundColor: palette.overlay }]} onPress={() => setModalOpen(false)}>
          <Pressable
            style={[styles.sheet, SHADOW.card, { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder }]}
            onPress={() => {}}
          >
            <Text style={[styles.sheetTitle, { color: palette.primaryText }]}>
              {editingWallet ? 'Edit Wallet' : 'New Wallet'}
            </Text>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetBody}>
              {/* Live Preview Badge */}
              <View style={[styles.previewRow, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
                <WalletIcon icon={icon} color={color} containerSize={44} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={[styles.cardName, { color: palette.primaryText }]}>
                    {name.trim() || getWalletTypeMeta(accountType).label}
                  </Text>
                  <Text style={[styles.cardSub, { color: palette.secondaryText }]}>
                    {getWalletTypeMeta(accountType).label} · Manual local record
                  </Text>
                </View>
              </View>

              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Account Type</Text>
                <View style={styles.chipWrap}>
                  {WALLET_TYPES.map((wt) => (
                    <Pressable
                      key={wt.type}
                      onPress={() => {
                        setAccountType(wt.type);
                        if (!editingWallet) {
                          setIcon(wt.defaultIcon);
                          setColor(wt.defaultColor);
                        }
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: accountType === wt.type ? `${wt.defaultColor}28` : palette.cardBg,
                          borderColor: accountType === wt.type ? wt.defaultColor : palette.cardBorder,
                          borderWidth: 1,
                        },
                      ]}
                    >
                      <WalletIcon icon={wt.defaultIcon} color={wt.defaultColor} size={15} bare />
                      <Text style={[styles.chipText, { color: palette.primaryText }]}>{wt.label}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              {/* Searchable Bank / E-Wallet / Cash Preset Picker */}
              <WalletPresetPicker
                accountType={accountType}
                selectedIcon={icon}
                onSelectPreset={(preset) => {
                  setName(preset.name);
                  setIcon(preset.icon);
                  setColor(preset.color);
                }}
              />

              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Name</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="e.g. BDO Payroll, GCash, Cash Wallet"
                  placeholderTextColor={palette.mutedText}
                  style={[styles.input, { backgroundColor: palette.elevatedSurface, color: palette.primaryText }]}
                />
              </View>

              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>
                  Opening Balance ({settings.currencyCode})
                </Text>
                <TextInput
                  value={openingBalance}
                  onChangeText={setOpeningBalance}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={palette.mutedText}
                  style={[styles.input, { backgroundColor: palette.elevatedSurface, color: palette.primaryText }]}
                />
              </View>

              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Custom Icon</Text>
                <View style={styles.chipWrap}>
                  {WALLET_ICONS.map((ic) => (
                    <Pressable
                      key={ic}
                      onPress={() => setIcon(ic)}
                      style={[
                        styles.iconChoice,
                        {
                          backgroundColor: icon === ic ? `${color}30` : palette.cardBg,
                          borderColor: icon === ic ? color : palette.cardBorder,
                        },
                      ]}
                    >
                      <WalletIcon icon={ic} color={icon === ic ? color : palette.secondaryText} size={19} bare />
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Color</Text>
                <View style={styles.chipWrap}>
                  {SELECTABLE_CATEGORY_COLORS.slice(0, 8).map((sw) => (
                    <Pressable
                      key={sw}
                      onPress={() => setColor(sw)}
                      style={[
                        styles.colorDot,
                        { backgroundColor: sw, borderWidth: color === sw ? 3 : 0, borderColor: palette.white },
                      ]}
                    />
                  ))}
                </View>
              </View>

              {formError ? <Text style={[styles.errorText, { color: palette.expense }]}>{formError}</Text> : null}
            </ScrollView>

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setModalOpen(false)}
                style={[styles.modalBtn, { backgroundColor: palette.cardBg }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.primaryText }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleSave}
                style={[styles.modalBtn, { backgroundColor: palette.primaryYellow }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.onYellow }]}>Save Wallet</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <ConfirmDialog
        visible={!!deleteTarget}
        title="Delete Wallet?"
        message={
          deleteTarget && deleteTarget.transactionCount > 0
            ? `"${deleteTarget.name}" has ${deleteTarget.transactionCount} linked transactions. Deleting it will permanently delete those transactions as well. Consider archiving instead.`
            : `Are you sure you want to delete "${deleteTarget?.name ?? ''}"?`
        }
        confirmLabel={deleteTarget && deleteTarget.transactionCount > 0 ? 'Delete All' : 'Delete'}
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          await deleteWallet(target.id, target.transactionCount > 0);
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
  headerTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xl,
  },
  scroll: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.md,
  },
  infoBanner: {
    flexDirection: 'row',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    alignItems: 'center',
  },
  infoText: {
    flex: 1,
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
    lineHeight: 17,
  },
  transferBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  transferIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  group: {
    gap: SPACING.sm,
  },
  groupLabel: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.sm,
  },
  card: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardCopy: {
    flex: 1,
    gap: 2,
  },
  cardName: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.base,
  },
  cardSub: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
  balanceText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
    fontVariant: ['tabular-nums'],
  },
  cardActions: {
    flexDirection: 'row',
    borderTopWidth: 1,
  },
  actionItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
  },
  actionLabel: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '86%',
    borderTopLeftRadius: RADIUS.xxl,
    borderTopRightRadius: RADIUS.xxl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  sheetTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xl,
  },
  sheetBody: {
    gap: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  field: { gap: 6 },
  label: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.sm },
  input: {
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.base,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
  },
  chipText: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.xs },
  iconChoice: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  errorText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
  },
  modalActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  modalBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
  },
  modalBtnText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
});
