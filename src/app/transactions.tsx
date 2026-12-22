import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { HistoryGroupBy, SortOption, TransactionType, TransactionWithDetails } from '@/types/models';
import { formatCurrency } from '@/utils/currency';
import { formatMonthGroupHeader, formatRelativeGroupHeader } from '@/utils/dates';
import { AppIcon } from '@/components/common/AppIcon';
import { WalletIcon } from '@/components/common/WalletIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DatePickerField } from '@/components/common/DatePickerField';
import { EmptyState } from '@/components/common/EmptyState';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { TransactionRow } from '@/components/transactions/TransactionRow';

const SORT_LABELS: Record<SortOption, string> = {
  newest: 'Newest',
  oldest: 'Oldest',
  highest: 'Highest Amount',
  lowest: 'Lowest Amount',
};

export default function TransactionHistoryScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    categoryId?: string;
    walletId?: string;
    type?: string;
    startDate?: string;
    endDate?: string;
  }>();

  const allTransactions = usePennyStore((s) => s.transactionsWithDetails);
  const categories = usePennyStore((s) => s.categories);
  const wallets = usePennyStore((s) => s.wallets);
  const settings = usePennyStore((s) => s.settings);
  const duplicateTransaction = usePennyStore((s) => s.duplicateTransaction);
  const deleteTransaction = usePennyStore((s) => s.deleteTransaction);

  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<TransactionWithDetails | null>(null);
  const [typeFilter, setTypeFilter] = useState<TransactionType | 'all'>(
    params.type === 'income' ? 'income' : params.type === 'expense' ? 'expense' : 'all'
  );
  const [categoryId, setCategoryId] = useState<string | null>(params.categoryId ?? null);
  const [walletId, setWalletId] = useState<string | null>(params.walletId ?? null);
  const [startDate, setStartDate] = useState<string>(params.startDate ?? '');
  const [endDate, setEndDate] = useState<string>(params.endDate ?? '');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [groupBy, setGroupBy] = useState<HistoryGroupBy>('date');
  const [filterModalOpen, setFilterModalOpen] = useState(false);

  const activeFilterCount =
    (categoryId ? 1 : 0) +
    (walletId ? 1 : 0) +
    (startDate ? 1 : 0) +
    (endDate ? 1 : 0) +
    (sortBy !== 'newest' ? 1 : 0);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = allTransactions.filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (categoryId && tx.categoryId !== categoryId) return false;
      if (walletId && tx.walletId !== walletId) return false;
      if (startDate && tx.transactionDate < startDate) return false;
      if (endDate && tx.transactionDate > endDate) return false;
      if (query) {
        const hay = `${tx.title} ${tx.categoryName} ${tx.walletName} ${tx.notes ?? ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      switch (sortBy) {
        case 'oldest':
          return a.transactionDate.localeCompare(b.transactionDate) || a.createdAt.localeCompare(b.createdAt);
        case 'highest':
          return b.amountMinor - a.amountMinor;
        case 'lowest':
          return a.amountMinor - b.amountMinor;
        case 'newest':
        default:
          return b.transactionDate.localeCompare(a.transactionDate) || b.createdAt.localeCompare(a.createdAt);
      }
    });

    return list;
  }, [allTransactions, search, typeFilter, categoryId, walletId, startDate, endDate, sortBy]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filtered) {
      if (tx.type === 'income') income += tx.amountMinor;
      else expense += tx.amountMinor;
    }
    return { income, expense };
  }, [filtered]);

  const sections = useMemo(() => {
    if (sortBy === 'highest' || sortBy === 'lowest') {
      return filtered.length > 0
        ? [{ title: `Sorted by ${SORT_LABELS[sortBy]}`, key: 'sorted', data: filtered }]
        : [];
    }
    const map = new Map<string, TransactionWithDetails[]>();
    for (const tx of filtered) {
      const key = groupBy === 'month' ? tx.transactionDate.slice(0, 7) : tx.transactionDate;
      const list = map.get(key) ?? [];
      list.push(tx);
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([key, data]) => ({
      key,
      title:
        groupBy === 'month'
          ? formatMonthGroupHeader(`${key}-01`)
          : formatRelativeGroupHeader(key),
      data,
    }));
  }, [filtered, groupBy, sortBy]);

  const resetFilters = () => {
    setTypeFilter('all');
    setCategoryId(null);
    setWalletId(null);
    setStartDate('');
    setEndDate('');
    setSortBy('newest');
    setSearch('');
  };

  return (
    <ScreenContainer edges={['top']}>
      <View style={styles.header}>
        <CircleIconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
        <Text style={[styles.headerTitle, { color: palette.primaryText }]}>Transactions</Text>
        <CircleIconButton
          icon="filter"
          badge={activeFilterCount > 0}
          accessibilityLabel="Filter transactions"
          onPress={() => setFilterModalOpen(true)}
        />
      </View>

      {/* Search Bar */}
      <View style={styles.controlsWrap}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder },
          ]}
        >
          <AppIcon name="search" size={17} color={palette.secondaryText} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search by title, category, or wallet..."
            placeholderTextColor={palette.mutedText}
            style={[styles.searchInput, { color: palette.primaryText }]}
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <AppIcon name="x" size={16} color={palette.secondaryText} />
            </Pressable>
          )}
        </View>

        {/* Type Pills + Group Toggle */}
        <View style={styles.filterRow}>
          {(['all', 'expense', 'income'] as const).map((t) => {
            const active = typeFilter === t;
            return (
              <Pressable
                key={t}
                onPress={() => setTypeFilter(t)}
                style={[
                  styles.pill,
                  {
                    backgroundColor: active ? palette.primaryYellow : palette.cardBg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.pillText,
                    { color: active ? palette.onYellow : palette.secondaryText },
                  ]}
                >
                  {t === 'all' ? 'All' : t === 'income' ? 'Income' : 'Expense'}
                </Text>
              </Pressable>
            );
          })}

          <Pressable
            onPress={() => setGroupBy((g) => (g === 'date' ? 'month' : 'date'))}
            style={[styles.groupBtn, { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder }]}
          >
            <AppIcon name="calendar" size={13} color={palette.accentText} />
            <Text style={[styles.groupBtnText, { color: palette.primaryText }]}>
              {groupBy === 'date' ? 'By Date' : 'By Month'}
            </Text>
          </Pressable>
        </View>

        {/* Compact Running Totals */}
        <View
          style={[
            styles.summaryBar,
            { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
          ]}
        >
          <View style={styles.summaryCol}>
            <Text style={[styles.summaryLabel, { color: palette.secondaryText }]}>
              {filtered.length} {filtered.length === 1 ? 'record' : 'records'}
            </Text>
          </View>
          <View style={styles.summaryNums}>
            <Text style={[styles.summaryIn, { color: palette.income }]}>
              +{formatCurrency(totals.income, settings.currencyCode, settings.locale, { showDecimals: false })}
            </Text>
            <Text style={[styles.summaryOut, { color: palette.expense }]}>
              -{formatCurrency(totals.expense, settings.currencyCode, settings.locale, { showDecimals: false })}
            </Text>
          </View>
        </View>
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 24 },
        ]}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <Text style={[styles.sectionHeader, { color: palette.secondaryText }]}>
            {section.title}
          </Text>
        )}
        renderItem={({ item }) => (
          <View style={styles.rowGap}>
            <TransactionRow
              transaction={item}
              currencyCode={settings.currencyCode}
              locale={settings.locale}
              onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: item.id } })}
              onEdit={() =>
                router.push({ pathname: '/transaction/[id]', params: { id: item.id, edit: '1' } })
              }
              onDuplicate={() => {
                void duplicateTransaction(item);
              }}
              onDelete={() => setDeleteTarget(item)}
            />
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <EmptyState
              icon="search"
              title="No matching transactions"
              description={
                allTransactions.length === 0
                  ? 'Start logging income and expenses to build your history.'
                  : 'Try adjusting your search query or clearing active filters.'
              }
              actionLabel={allTransactions.length === 0 ? 'Add Transaction' : 'Clear Filters'}
              onAction={() =>
                allTransactions.length === 0 ? router.push('/transaction/new') : resetFilters()
              }
            />
          </View>
        }
      />

      {/* Filter & Sort Modal */}
      <Modal
        visible={filterModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setFilterModalOpen(false)}
      >
        <Pressable
          style={[styles.overlay, { backgroundColor: palette.overlay }]}
          onPress={() => setFilterModalOpen(false)}
        >
          <Pressable
            style={[
              styles.sheet,
              SHADOW.card,
              { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder },
            ]}
            onPress={() => {}}
          >
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: palette.primaryText }]}>Filter & Sort</Text>
              <Pressable onPress={resetFilters}>
                <Text style={[styles.resetText, { color: palette.accentText }]}>Reset</Text>
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetBody}>
              <Text style={[styles.filterHeading, { color: palette.secondaryText }]}>Sort By</Text>
              <View style={styles.chipWrap}>
                {(Object.keys(SORT_LABELS) as SortOption[]).map((s) => (
                  <Pressable
                    key={s}
                    onPress={() => setSortBy(s)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: sortBy === s ? palette.primaryYellow : palette.cardBg,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: sortBy === s ? palette.onYellow : palette.primaryText },
                      ]}
                    >
                      {SORT_LABELS[s]}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={[styles.filterHeading, { color: palette.secondaryText }]}>Category</Text>
              <View style={styles.chipWrap}>
                <Pressable
                  onPress={() => setCategoryId(null)}
                  style={[
                    styles.chip,
                    { backgroundColor: !categoryId ? palette.primaryYellow : palette.cardBg },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: !categoryId ? palette.onYellow : palette.primaryText },
                    ]}
                  >
                    All Categories
                  </Text>
                </Pressable>
                {categories.map((cat) => (
                  <Pressable
                    key={cat.id}
                    onPress={() => setCategoryId(cat.id === categoryId ? null : cat.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: categoryId === cat.id ? `${cat.color}30` : palette.cardBg,
                        borderColor: categoryId === cat.id ? cat.color : palette.cardBorder,
                        borderWidth: 1,
                      },
                    ]}
                  >
                    <AppIcon name={cat.icon} size={13} color={cat.color} />
                    <Text style={[styles.chipText, { color: palette.primaryText }]}>{cat.name}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={[styles.filterHeading, { color: palette.secondaryText }]}>Wallet</Text>
              <View style={styles.chipWrap}>
                <Pressable
                  onPress={() => setWalletId(null)}
                  style={[
                    styles.chip,
                    { backgroundColor: !walletId ? palette.primaryYellow : palette.cardBg },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: !walletId ? palette.onYellow : palette.primaryText },
                    ]}
                  >
                    All Wallets
                  </Text>
                </Pressable>
                {wallets.map((w) => (
                  <Pressable
                    key={w.id}
                    onPress={() => setWalletId(w.id === walletId ? null : w.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: walletId === w.id ? `${w.color}30` : palette.cardBg,
                        borderColor: walletId === w.id ? w.color : palette.cardBorder,
                        borderWidth: 1,
                      },
                    ]}
                  >
                    <WalletIcon icon={w.icon} color={w.color} containerSize={22} />
                    <Text style={[styles.chipText, { color: palette.primaryText }]}>{w.name}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={[styles.filterHeading, { color: palette.secondaryText }]}>Date Range</Text>
              <View style={styles.dateRow}>
                <View style={styles.dateCol}>
                  <DatePickerField label="From" value={startDate} onChange={setStartDate} />
                </View>
                <View style={styles.dateCol}>
                  <DatePickerField label="To" value={endDate} onChange={setEndDate} />
                </View>
              </View>
            </ScrollView>

            <Pressable
              onPress={() => setFilterModalOpen(false)}
              style={[styles.applyBtn, { backgroundColor: palette.primaryYellow }]}
            >
              <Text style={[styles.applyText, { color: palette.onYellow }]}>
                Show {filtered.length} Results
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <ConfirmDialog
        visible={!!deleteTarget}
        title="Delete Transaction?"
        message={`Remove "${deleteTarget?.title ?? ''}"? All balances, budgets, and charts will recalculate immediately.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          await deleteTransaction(target.id);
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
  controlsWrap: {
    paddingHorizontal: SPACING.lg,
    gap: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    height: 46,
  },
  searchInput: {
    flex: 1,
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.md,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
  },
  pillText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.sm,
  },
  groupBtn: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  groupBtnText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
  },
  summaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  summaryCol: {},
  summaryLabel: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
  },
  summaryNums: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  summaryIn: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
    fontVariant: ['tabular-nums'],
  },
  summaryOut: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
    fontVariant: ['tabular-nums'],
  },
  listContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xs,
  },
  sectionHeader: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.sm,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
  },
  rowGap: {
    marginBottom: SPACING.xs,
  },
  emptyWrap: {
    marginTop: SPACING.xl,
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '82%',
    borderTopLeftRadius: RADIUS.xxl,
    borderTopRightRadius: RADIUS.xxl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xl,
  },
  resetText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.md,
  },
  sheetBody: {
    gap: SPACING.md,
    paddingBottom: SPACING.md,
  },
  filterHeading: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.sm,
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
  chipText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.sm,
  },
  dateRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  dateCol: {
    flex: 1,
  },
  applyBtn: {
    paddingVertical: 15,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
  },
  applyText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
  },
});
