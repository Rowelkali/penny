import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/theme';
import type { ReceiptWithItems } from '@/types/models';
import { formatCurrency, parseAmountToMinor } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/dates';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { ZoomableImageModal } from '@/components/common/ZoomableImageModal';
import {
  ThermalPaperReceipt,
  buildReceiptNumber,
  formatPlainTextPaperReceipt,
} from '@/components/receipts/ThermalPaperReceipt';

export default function ReceiptLibraryScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const params = useLocalSearchParams<{ receiptId?: string }>();

  const receipts = usePennyStore((s) => s.receipts);
  const settings = usePennyStore((s) => s.settings);
  const removeReceiptImage = usePennyStore((s) => s.removeReceiptImage);
  const updateReceiptRecord = usePennyStore((s) => s.updateReceiptRecord);
  const deleteReceipt = usePennyStore((s) => s.deleteReceipt);
  const showToast = usePennyStore((s) => s.showToast);

  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ReceiptWithItems | null>(null);
  const [showOcr, setShowOcr] = useState(false);
  const [detailTab, setDetailTab] = useState<'paper' | 'photo'>('paper');
  const [zoomUri, setZoomUri] = useState<string | null>(null);
  const [editingItems, setEditingItems] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState('1');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [savingItem, setSavingItem] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState<'none' | 'image_only' | 'receipt_keep_tx' | 'receipt_and_tx'>('none');

  const handleAddSavedItem = async () => {
    if (!selected) return;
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
    setSavingItem(true);
    try {
      const nextItems = [
        ...selected.items.map((it) => ({
          name: it.name,
          quantity: it.quantity,
          unitPriceMinor: it.unitPriceMinor,
          totalMinor: it.totalMinor,
          categoryId: it.categoryId,
        })),
        {
          name: trimmed,
          quantity: qty,
          unitPriceMinor: Math.round(priceMinor / qty),
          totalMinor: priceMinor,
          categoryId: null,
        },
      ];
      const updated = await updateReceiptRecord(selected.id, { items: nextItems });
      if (updated) {
        setSelected(updated);
        setNewItemName('');
        setNewItemQty('1');
        setNewItemPrice('');
        showToast('Item added to digital receipt', 'success');
      }
    } catch {
      showToast('Could not save item.', 'error');
    } finally {
      setSavingItem(false);
    }
  };

  const handleRemoveSavedItem = async (itemId: string) => {
    if (!selected) return;
    setSavingItem(true);
    try {
      const nextItems = selected.items
        .filter((it) => it.id !== itemId)
        .map((it) => ({
          name: it.name,
          quantity: it.quantity,
          unitPriceMinor: it.unitPriceMinor,
          totalMinor: it.totalMinor,
          categoryId: it.categoryId,
        }));
      const updated = await updateReceiptRecord(selected.id, { items: nextItems });
      if (updated) {
        setSelected(updated);
        showToast('Item removed', 'info');
      }
    } catch {
      showToast('Could not remove item.', 'error');
    } finally {
      setSavingItem(false);
    }
  };

  useEffect(() => {
    if (params.receiptId) {
      const match = receipts.find((r) => r.id === params.receiptId);
      if (match) setSelected(match);
    }
  }, [params.receiptId, receipts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return receipts;
    return receipts.filter(
      (r) =>
        (r.merchantName ?? '').toLowerCase().includes(q) ||
        (r.ocrText ?? '').toLowerCase().includes(q) ||
        (r.transactionDate ?? '').includes(q)
    );
  }, [receipts, search]);

  const getConfidenceColor = (score: number | null) => {
    if (score === null) return palette.secondaryText;
    if (score >= 82) return palette.income;
    if (score >= 55) return palette.warning;
    return palette.expense;
  };

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <View style={styles.header}>
        <CircleIconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
        <Text style={[styles.title, { color: palette.primaryText }]}>Receipt Library</Text>
        <CircleIconButton
          icon="scan-line"
          accessibilityLabel="Scan receipt"
          onPress={() => router.push('/scan-receipt')}
        />
      </View>

      <View style={styles.searchWrap}>
        <View
          style={[
            styles.searchBar,
            { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
          ]}
        >
          <AppIcon name="search" size={16} color={palette.secondaryText} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search merchant, date, or OCR text..."
            placeholderTextColor={palette.mutedText}
            style={[styles.searchInput, { color: palette.primaryText }]}
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <AppIcon name="x" size={16} color={palette.secondaryText} />
            </Pressable>
          )}
        </View>
      </View>

      {filtered.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="image"
            title={receipts.length === 0 ? 'No saved receipts yet' : 'No matching receipts'}
            description={
              receipts.length === 0
                ? 'Scanned receipts stay strictly on this device and link directly to your transactions.'
                : 'Try a different search term.'
            }
            actionLabel={receipts.length === 0 ? 'Scan a Receipt' : undefined}
            onAction={receipts.length === 0 ? () => router.push('/scan-receipt') : undefined}
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.listScroll} showsVerticalScrollIndicator={false}>
          {filtered.map((item) => {
            const confColor = getConfidenceColor(item.confidenceScore);
            return (
              <Pressable
                key={item.id}
                onPress={() => {
                  setSelected(item);
                  setShowOcr(false);
                  setDetailTab('paper');
                  setEditingItems(false);
                  setNewItemName('');
                  setNewItemQty('1');
                  setNewItemPrice('');
                }}
                style={({ pressed }) => [
                  styles.receiptCard,
                  {
                    backgroundColor: palette.cardBg,
                    borderColor: palette.cardBorder,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                {item.imagePath ? (
                  <Image source={{ uri: item.imagePath }} style={styles.thumb} />
                ) : (
                  <View style={[styles.thumbPlaceholder, { backgroundColor: palette.elevatedSurface }]}>
                    <AppIcon name="receipt" size={22} color={palette.secondaryText} />
                  </View>
                )}

                <View style={styles.cardCopy}>
                  <Text numberOfLines={1} style={[styles.merchant, { color: palette.primaryText }]}>
                    {item.merchantName ?? 'Untitled Receipt'}
                  </Text>
                  <Text style={[styles.meta, { color: palette.secondaryText }]}>
                    {item.transactionDate
                      ? formatDisplayDate(item.transactionDate, settings.dateFormat)
                      : 'No date'}{' '}
                    • {item.processingStatus.replace('_', ' ')}
                  </Text>
                  <View style={styles.badgesRow}>
                    {item.confidenceScore !== null && (
                      <View style={[styles.pill, { backgroundColor: `${confColor}20` }]}>
                        <Text style={[styles.pillText, { color: confColor }]}>
                          {Math.round(item.confidenceScore)}% match
                        </Text>
                      </View>
                    )}
                    {item.transactionId && (
                      <View style={[styles.pill, { backgroundColor: palette.primaryYellowDim }]}>
                        <Text style={[styles.pillText, { color: palette.accentText }]}>Linked</Text>
                      </View>
                    )}
                  </View>
                </View>

                <Text style={[styles.amount, { color: palette.primaryText }]}>
                  {item.amountMinor !== null
                    ? formatCurrency(item.amountMinor, item.currencyCode, settings.locale)
                    : '—'}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {/* Receipt Detail Modal */}
      <Modal
        visible={selected !== null}
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        <ScreenContainer edges={['top', 'bottom']}>
          <View style={styles.header}>
            <CircleIconButton
              icon="x"
              accessibilityLabel="Close receipt"
              onPress={() => setSelected(null)}
            />
            <Text style={[styles.title, { color: palette.primaryText }]}>Receipt Details</Text>
            <View style={styles.spacer} />
          </View>

          {selected && (
            <ScrollView contentContainerStyle={styles.detailScroll} showsVerticalScrollIndicator={false}>
              {/* Paper Receipt / Original Photo Switch */}
              <View
                style={[
                  styles.detailTabBar,
                  { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder },
                ]}
              >
                {(
                  [
                    { key: 'paper', label: 'Paper Receipt', icon: 'printer' },
                    { key: 'photo', label: 'Original Photo', icon: 'image' },
                  ] as const
                ).map((tab) => {
                  const active = detailTab === tab.key;
                  return (
                    <Pressable
                      key={tab.key}
                      onPress={() => setDetailTab(tab.key)}
                      style={[
                        styles.detailTabBtn,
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
                          styles.detailTabText,
                          { color: active ? palette.onYellow : palette.secondaryText },
                        ]}
                      >
                        {tab.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {detailTab === 'paper' ? (
                <ThermalPaperReceipt
                  receiptNumber={buildReceiptNumber(selected.id, selected.transactionDate ?? undefined)}
                  merchantName={selected.merchantName ?? 'Untitled Receipt'}
                  documentType={selected.documentType}
                  transactionDate={selected.transactionDate ?? selected.createdAt.slice(0, 10)}
                  dateFormat={settings.dateFormat}
                  currencyCode={selected.currencyCode}
                  locale={settings.locale}
                  items={selected.items.map((it) => ({
                    name: it.name,
                    quantity: it.quantity,
                    unitPriceMinor: it.unitPriceMinor,
                    totalMinor: it.totalMinor,
                  }))}
                  totalMinor={selected.amountMinor ?? 0}
                />
              ) : selected.imagePath ? (
                <Pressable
                  onPress={() => setZoomUri(selected.imagePath)}
                  accessibilityRole="button"
                  accessibilityLabel="Tap to zoom receipt image"
                  style={styles.zoomImageWrap}
                >
                  <Image
                    source={{ uri: selected.imagePath }}
                    resizeMode="contain"
                    style={[styles.fullImage, { backgroundColor: palette.secondaryBg }]}
                  />
                  <View style={styles.zoomBadge}>
                    <AppIcon name="zoom-in" size={13} color="#FFF65C" />
                    <Text style={styles.zoomBadgeText}>Tap to zoom</Text>
                  </View>
                </Pressable>
              ) : (
                <View style={[styles.noImageBox, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
                  <AppIcon name="image" size={28} color={palette.secondaryText} />
                  <Text style={[styles.noImageText, { color: palette.secondaryText }]}>
                    No image stored (metadata & OCR text preserved)
                  </Text>
                </View>
              )}

              <View
                style={[
                  styles.detailCard,
                  { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
                ]}
              >
                <Text style={[styles.detailMerchant, { color: palette.primaryText }]}>
                  {selected.merchantName ?? 'Untitled Receipt'}
                </Text>
                <Text style={[styles.detailAmount, { color: palette.accentText }]}>
                  {selected.amountMinor !== null
                    ? formatCurrency(selected.amountMinor, selected.currencyCode, settings.locale)
                    : 'No total detected'}
                </Text>
                <Text style={[styles.detailMeta, { color: palette.secondaryText }]}>
                  {selected.transactionDate
                    ? formatDisplayDate(selected.transactionDate, settings.dateFormat)
                    : 'No date'}{' '}
                  • {selected.documentType.replace(/_/g, ' ')} •{' '}
                  {selected.confidenceScore !== null
                    ? `${Math.round(selected.confidenceScore)}% confidence`
                    : 'Unscored'}
                </Text>
              </View>

              <View
                style={[
                  styles.detailCard,
                  { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
                ]}
              >
                <View style={styles.ocrHeader}>
                  <Text style={[styles.subTitle, { color: palette.primaryText }]}>
                    Receipt Items ({selected.items.length})
                  </Text>
                  <Pressable
                    onPress={() => setEditingItems((v) => !v)}
                    hitSlop={8}
                    style={[
                      styles.editItemsToggle,
                      {
                        backgroundColor: editingItems
                          ? palette.primaryYellow
                          : palette.elevatedSurface,
                      },
                    ]}
                  >
                    <AppIcon
                      name={editingItems ? 'check' : 'plus'}
                      size={12}
                      color={editingItems ? palette.onYellow : palette.primaryText}
                    />
                    <Text
                      style={[
                        styles.editItemsToggleText,
                        { color: editingItems ? palette.onYellow : palette.primaryText },
                      ]}
                    >
                      {editingItems ? 'Done' : selected.items.length > 0 ? 'Edit Items' : 'Add Items'}
                    </Text>
                  </Pressable>
                </View>

                {selected.items.length === 0 ? (
                  <Text style={[styles.meta, { color: palette.secondaryText }]}>
                    No itemized lines saved yet — tap Add Items to show them on your digital receipt.
                  </Text>
                ) : (
                  selected.items.map((it) => (
                    <View key={it.id} style={styles.itemRow}>
                      <Text numberOfLines={1} style={[styles.itemName, { color: palette.primaryText }]}>
                        {it.quantity}× {it.name}
                      </Text>
                      <Text style={[styles.itemTotal, { color: palette.secondaryText }]}>
                        {formatCurrency(it.totalMinor, selected.currencyCode, settings.locale)}
                      </Text>
                      {editingItems && (
                        <Pressable
                          disabled={savingItem}
                          onPress={() => {
                            void handleRemoveSavedItem(it.id);
                          }}
                          hitSlop={8}
                          style={styles.itemDelBtn}
                        >
                          <AppIcon name="trash-2" size={14} color={palette.expense} />
                        </Pressable>
                      )}
                    </View>
                  ))
                )}

                {editingItems && (
                  <View
                    style={[
                      styles.addItemForm,
                      { borderTopColor: palette.divider },
                    ]}
                  >
                    <TextInput
                      value={newItemName}
                      onChangeText={setNewItemName}
                      placeholder="Item name (e.g. Milk 1L)"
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
                        disabled={savingItem}
                        onPress={() => {
                          void handleAddSavedItem();
                        }}
                        style={[styles.addItemBtn, { backgroundColor: palette.primaryYellow }]}
                      >
                        <Text style={[styles.addItemBtnText, { color: palette.onYellow }]}>
                          Add
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>

              {selected.ocrText ? (
                <Pressable
                  onPress={() => setShowOcr((v) => !v)}
                  style={[
                    styles.detailCard,
                    { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
                  ]}
                >
                  <View style={styles.ocrHeader}>
                    <Text style={[styles.subTitle, { color: palette.primaryText }]}>
                      Recognized OCR Text
                    </Text>
                    <AppIcon
                      name={showOcr ? 'chevron-down' : 'chevron-right'}
                      size={16}
                      color={palette.secondaryText}
                    />
                  </View>
                  {showOcr && (
                    <Text style={[styles.ocrText, { color: palette.secondaryText }]}>
                      {selected.ocrText}
                    </Text>
                  )}
                </Pressable>
              ) : null}

              <View style={styles.actionStack}>
                <Pressable
                  onPress={() => {
                    void Share.share({
                      message: formatPlainTextPaperReceipt({
                        receiptNumber: buildReceiptNumber(
                          selected.id,
                          selected.transactionDate ?? undefined
                        ),
                        merchantName: selected.merchantName ?? 'Untitled Receipt',
                        documentType: selected.documentType,
                        transactionDate: selected.transactionDate ?? selected.createdAt.slice(0, 10),
                        dateFormat: settings.dateFormat,
                        currencyCode: selected.currencyCode,
                        locale: settings.locale,
                        items: selected.items.map((it) => ({
                          name: it.name,
                          quantity: it.quantity,
                          unitPriceMinor: it.unitPriceMinor,
                          totalMinor: it.totalMinor,
                        })),
                        totalMinor: selected.amountMinor ?? 0,
                      }),
                      title: `${selected.merchantName ?? 'Penny'} Receipt`,
                    }).catch(() => {});
                  }}
                  style={[styles.secondaryBtn, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
                >
                  <AppIcon name="share-2" size={16} color={palette.primaryText} />
                  <Text style={[styles.secondaryBtnText, { color: palette.primaryText }]}>
                    Share Paper Receipt
                  </Text>
                </Pressable>

                {selected.transactionId && (
                  <Pressable
                    onPress={() => {
                      const txId = selected.transactionId!;
                      setSelected(null);
                      router.push({ pathname: '/transaction/[id]', params: { id: txId } });
                    }}
                    style={[styles.primaryBtn, { backgroundColor: palette.primaryYellow }]}
                  >
                    <AppIcon name="eye" size={16} color={palette.onYellow} />
                    <Text style={[styles.primaryBtnText, { color: palette.onYellow }]}>
                      View Linked Transaction
                    </Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={() => {
                    const target = selected;
                    setSelected(null);
                    router.push({
                      pathname: '/scan-receipt',
                      params: { rescanReceiptId: target.id },
                    });
                  }}
                  style={[styles.secondaryBtn, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
                >
                  <AppIcon name="refresh-cw" size={16} color={palette.primaryText} />
                  <Text style={[styles.secondaryBtnText, { color: palette.primaryText }]}>
                    Rescan Receipt
                  </Text>
                </Pressable>

                {selected.imagePath && (
                  <Pressable
                    onPress={() => setDeleteDialog('image_only')}
                    style={[styles.secondaryBtn, { backgroundColor: palette.warningBg, borderColor: 'transparent' }]}
                  >
                    <AppIcon name="image" size={16} color={palette.warning} />
                    <Text style={[styles.secondaryBtnText, { color: palette.warning }]}>
                      Remove Image Only (Keep Transaction)
                    </Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={() => setDeleteDialog('receipt_keep_tx')}
                  style={[styles.secondaryBtn, { backgroundColor: palette.dangerBg, borderColor: 'transparent' }]}
                >
                  <AppIcon name="trash-2" size={16} color={palette.expense} />
                  <Text style={[styles.secondaryBtnText, { color: palette.expense }]}>
                    Delete Receipt Record
                  </Text>
                </Pressable>

                {selected.transactionId && (
                  <Pressable
                    onPress={() => setDeleteDialog('receipt_and_tx')}
                    style={[styles.secondaryBtn, { backgroundColor: palette.dangerBg, borderColor: `${palette.expense}40` }]}
                  >
                    <AppIcon name="trash-2" size={16} color={palette.expense} />
                    <Text style={[styles.secondaryBtnText, { color: palette.expense }]}>
                      Delete Receipt & Linked Transaction
                    </Text>
                  </Pressable>
                )}
              </View>
            </ScrollView>
          )}

          <ConfirmDialog
            visible={deleteDialog === 'image_only'}
            title="Remove Receipt Image?"
            message="The local image file will be removed to free up space. Your financial transaction and receipt details will remain intact."
            confirmLabel="Remove Image"
            onCancel={() => setDeleteDialog('none')}
            onConfirm={async () => {
              const targetId = selected?.id;
              setDeleteDialog('none');
              if (targetId) {
                await removeReceiptImage(targetId);
                setSelected((prev) => (prev ? { ...prev, imagePath: null, imageHash: null } : null));
              }
            }}
          />

          <ConfirmDialog
            visible={deleteDialog === 'receipt_keep_tx'}
            title="Delete Receipt Only?"
            message="This deletes the receipt record and image while keeping your linked financial transaction safe."
            confirmLabel="Delete Receipt"
            destructive
            onCancel={() => setDeleteDialog('none')}
            onConfirm={async () => {
              const targetId = selected?.id;
              setDeleteDialog('none');
              setSelected(null);
              if (targetId) await deleteReceipt(targetId, false);
            }}
          />

          <ConfirmDialog
            visible={deleteDialog === 'receipt_and_tx'}
            title="Delete Receipt & Transaction?"
            message="This permanently removes both the receipt record and its linked financial transaction, recalculating all balances and budgets."
            confirmLabel="Delete Both"
            destructive
            onCancel={() => setDeleteDialog('none')}
            onConfirm={async () => {
              const targetId = selected?.id;
              setDeleteDialog('none');
              setSelected(null);
              if (targetId) await deleteReceipt(targetId, true);
            }}
          />
          <ZoomableImageModal
            visible={zoomUri !== null}
            imageUri={zoomUri}
            title={selected?.merchantName ?? 'Receipt Image'}
            onClose={() => setZoomUri(null)}
          />
        </ScreenContainer>
      </Modal>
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
  searchWrap: {
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.md,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  listScroll: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.xs,
  },
  receiptCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.sm,
  },
  thumb: {
    width: 54,
    height: 68,
    borderRadius: RADIUS.md,
  },
  thumbPlaceholder: {
    width: 54,
    height: 68,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardCopy: {
    flex: 1,
    gap: 3,
  },
  merchant: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
  meta: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  pillText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 10,
  },
  amount: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
    fontVariant: ['tabular-nums'],
  },
  detailScroll: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.md,
  },
  detailTabBar: {
    flexDirection: 'row',
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  detailTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
  },
  detailTabText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xs,
  },
  zoomImageWrap: {
    position: 'relative',
  },
  fullImage: {
    width: '100%',
    height: 290,
    borderRadius: RADIUS.xl,
  },
  zoomBadge: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(17, 26, 46, 0.78)',
  },
  zoomBadgeText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: 11,
    color: '#F5F7FC',
  },
  noImageBox: {
    height: 120,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  noImageText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
  },
  detailCard: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 6,
  },
  detailMerchant: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xl,
  },
  detailAmount: {
    fontFamily: FONT_FAMILY.extraBold,
    fontSize: 28,
    fontVariant: ['tabular-nums'],
  },
  detailMeta: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
    textTransform: 'capitalize',
  },
  subTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.xs,
    paddingVertical: 3,
  },
  itemName: {
    flex: 1,
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
  itemTotal: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
    fontVariant: ['tabular-nums'],
  },
  itemDelBtn: {
    paddingLeft: 6,
    paddingVertical: 2,
  },
  editItemsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  editItemsToggleText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 11,
  },
  addItemForm: {
    marginTop: 6,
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
  addItemBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
  },
  addItemBtnText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xs,
  },
  ocrHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ocrText: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },
  actionStack: {
    gap: SPACING.xs,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: RADIUS.pill,
  },
  primaryBtnText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.sm,
  },
});
