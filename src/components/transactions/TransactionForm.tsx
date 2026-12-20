import React, { useEffect, useMemo } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useThemePalette } from '@/hooks/useThemePalette';
import { usePennyStore } from '@/store/usePennyStore';
import { getCurrencyInfo } from '@/constants/currencies';
import { transactionFormSchema, type TransactionFormValues } from '@/features/validation/schemas';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { TransactionType } from '@/types/models';
import { parseAmountToMinor } from '@/utils/currency';
import { getTodayString } from '@/utils/dates';
import { AppIcon } from '@/components/common/AppIcon';
import { WalletIcon } from '@/components/common/WalletIcon';
import { DatePickerField } from '@/components/common/DatePickerField';
import { EmptyState } from '@/components/common/EmptyState';

interface TransactionFormProps {
  initialType?: TransactionType;
  initialValues?: Partial<TransactionFormValues>;
  submitLabel?: string;
  onSubmitValues: (parsed: {
    type: TransactionType;
    amountMinor: number;
    title: string;
    categoryId: string;
    walletId: string;
    transactionDate: string;
    notes: string | null;
  }) => Promise<void>;
  onCancel: () => void;
}

export function TransactionForm({
  initialType = 'expense',
  initialValues,
  submitLabel = 'Save Transaction',
  onSubmitValues,
  onCancel,
}: TransactionFormProps) {
  const palette = useThemePalette();
  const router = useRouter();
  const settings = usePennyStore((s) => s.settings);
  const allWallets = usePennyStore((s) => s.wallets);
  const allCategories = usePennyStore((s) => s.categories);

  const activeWallets = useMemo(
    () => allWallets.filter((w) => !w.isArchived || w.id === initialValues?.walletId),
    [allWallets, initialValues?.walletId]
  );

  const currencySymbol = getCurrencyInfo(settings.currencyCode).symbol;

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<TransactionFormValues>({
    resolver: zodResolver(transactionFormSchema),
    defaultValues: {
      type: initialValues?.type ?? initialType,
      amount: initialValues?.amount ?? '',
      title: initialValues?.title ?? '',
      categoryId: initialValues?.categoryId ?? '',
      walletId: initialValues?.walletId ?? activeWallets[0]?.id ?? '',
      transactionDate: initialValues?.transactionDate ?? getTodayString(),
      notes: initialValues?.notes ?? '',
    },
  });

  const selectedType = watch('type');
  const selectedCategoryId = watch('categoryId');
  const selectedWalletId = watch('walletId');

  const availableCategories = useMemo(
    () =>
      allCategories.filter(
        (c) =>
          c.type === selectedType &&
          (!c.isArchived || c.id === initialValues?.categoryId)
      ),
    [allCategories, selectedType, initialValues?.categoryId]
  );

  // Keep category selection valid when switching between expense and income
  useEffect(() => {
    const exists = availableCategories.some((c) => c.id === selectedCategoryId);
    if (!exists && availableCategories.length > 0) {
      setValue('categoryId', availableCategories[0]!.id, { shouldValidate: true });
    }
  }, [availableCategories, selectedCategoryId, setValue]);

  useEffect(() => {
    if (!selectedWalletId && activeWallets.length > 0) {
      setValue('walletId', activeWallets[0]!.id, { shouldValidate: true });
    }
  }, [activeWallets, selectedWalletId, setValue]);

  if (activeWallets.length === 0) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: palette.primaryBg }]}>
        <EmptyState
          icon="wallet"
          title="Create a wallet first"
          description="Add a manual wallet or account before recording income or expenses."
          actionLabel="Add Wallet"
          onAction={() => router.push('/wallets')}
        />
      </View>
    );
  }

  const submit = handleSubmit(async (data) => {
    const amountMinor = parseAmountToMinor(data.amount, {
      allowZero: false,
      allowNegative: false,
    });
    if (amountMinor === null) return;
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    await onSubmitValues({
      type: data.type,
      amountMinor,
      title: data.title.trim(),
      categoryId: data.categoryId,
      walletId: data.walletId,
      transactionDate: data.transactionDate,
      notes: data.notes && data.notes.trim().length > 0 ? data.notes.trim() : null,
    });
  });

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
      >
        {/* Type Switcher */}
        <Controller
          control={control}
          name="type"
          render={({ field: { value, onChange } }) => (
            <View
              style={[
                styles.typeToggle,
                { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder },
              ]}
            >
              {(['expense', 'income'] as const).map((t) => {
                const active = value === t;
                const activeColor = t === 'income' ? palette.income : palette.expense;
                return (
                  <Pressable
                    key={t}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      onChange(t);
                    }}
                    style={[
                      styles.typeBtn,
                      active && { backgroundColor: `${activeColor}24`, borderColor: activeColor, borderWidth: 1 },
                    ]}
                  >
                    <AppIcon
                      name={t === 'income' ? 'arrow-down' : 'arrow-up'}
                      size={16}
                      color={active ? activeColor : palette.secondaryText}
                    />
                    <Text
                      style={[
                        styles.typeText,
                        { color: active ? activeColor : palette.secondaryText },
                      ]}
                    >
                      {t === 'income' ? 'Income' : 'Expense'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        />

        {/* Prominent Amount Card */}
        <View
          style={[
            styles.amountCard,
            {
              backgroundColor: palette.cardBg,
              borderColor: errors.amount ? palette.expense : palette.cardBorder,
            },
          ]}
        >
          <Text style={[styles.fieldLabel, { color: palette.secondaryText }]}>Amount</Text>
          <View style={styles.amountRow}>
            <Text
              style={[
                styles.currencySymbol,
                { color: selectedType === 'income' ? palette.income : palette.accentText },
              ]}
            >
              {currencySymbol}
            </Text>
            <Controller
              control={control}
              name="amount"
              render={({ field: { value, onChange, onBlur } }) => (
                <TextInput
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={palette.mutedText}
                  style={[styles.amountInput, { color: palette.primaryText }]}
                  returnKeyType="done"
                />
              )}
            />
          </View>
          {errors.amount?.message ? (
            <Text style={[styles.errorText, { color: palette.expense }]}>
              {errors.amount.message}
            </Text>
          ) : null}
        </View>

        {/* Title */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: palette.secondaryText }]}>Title</Text>
          <Controller
            control={control}
            name="title"
            render={({ field: { value, onChange, onBlur } }) => (
              <TextInput
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                placeholder={selectedType === 'income' ? 'e.g. Monthly Salary' : 'e.g. Groceries'}
                placeholderTextColor={palette.mutedText}
                style={[
                  styles.textInput,
                  {
                    backgroundColor: palette.elevatedSurface,
                    color: palette.primaryText,
                    borderColor: errors.title ? palette.expense : palette.cardBorder,
                  },
                ]}
              />
            )}
          />
          {errors.title?.message ? (
            <Text style={[styles.errorText, { color: palette.expense }]}>
              {errors.title.message}
            </Text>
          ) : null}
        </View>

        {/* Category Selector */}
        <View style={styles.fieldGroup}>
          <View style={styles.rowBetween}>
            <Text style={[styles.fieldLabel, { color: palette.secondaryText }]}>Category</Text>
            <Pressable onPress={() => router.push('/categories')}>
              <Text style={[styles.manageLink, { color: palette.accentText }]}>+ Manage</Text>
            </Pressable>
          </View>
          <Controller
            control={control}
            name="categoryId"
            render={({ field: { value, onChange } }) => (
              <View style={styles.chipGrid}>
                {availableCategories.map((cat) => {
                  const selected = value === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        onChange(cat.id);
                      }}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: selected ? `${cat.color}28` : palette.cardBg,
                          borderColor: selected ? cat.color : palette.cardBorder,
                        },
                      ]}
                    >
                      <AppIcon name={cat.icon} size={15} color={cat.color} />
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.chipText,
                          {
                            color: selected ? palette.primaryText : palette.secondaryText,
                            fontFamily: selected ? FONT_FAMILY.semiBold : FONT_FAMILY.medium,
                          },
                        ]}
                      >
                        {cat.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          />
          {errors.categoryId?.message ? (
            <Text style={[styles.errorText, { color: palette.expense }]}>
              {errors.categoryId.message}
            </Text>
          ) : null}
        </View>

        {/* Wallet Selector */}
        <View style={styles.fieldGroup}>
          <View style={styles.rowBetween}>
            <Text style={[styles.fieldLabel, { color: palette.secondaryText }]}>
              Account / Wallet
            </Text>
            <Pressable onPress={() => router.push('/wallets')}>
              <Text style={[styles.manageLink, { color: palette.accentText }]}>+ Manage</Text>
            </Pressable>
          </View>
          <Controller
            control={control}
            name="walletId"
            render={({ field: { value, onChange } }) => (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.walletScroll}
              >
                {activeWallets.map((w) => {
                  const selected = value === w.id;
                  return (
                    <Pressable
                      key={w.id}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        onChange(w.id);
                      }}
                      style={[
                        styles.walletChip,
                        {
                          backgroundColor: selected ? `${w.color}24` : palette.cardBg,
                          borderColor: selected ? w.color : palette.cardBorder,
                        },
                      ]}
                    >
                      <WalletIcon icon={w.icon} color={w.color} containerSize={24} />
                      <Text
                        style={[
                          styles.chipText,
                          {
                            color: selected ? palette.primaryText : palette.secondaryText,
                            fontFamily: selected ? FONT_FAMILY.semiBold : FONT_FAMILY.medium,
                          },
                        ]}
                      >
                        {w.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          />
          {errors.walletId?.message ? (
            <Text style={[styles.errorText, { color: palette.expense }]}>
              {errors.walletId.message}
            </Text>
          ) : null}
        </View>

        {/* Date Picker */}
        <Controller
          control={control}
          name="transactionDate"
          render={({ field: { value, onChange } }) => (
            <DatePickerField
              label="Transaction Date"
              value={value}
              onChange={onChange}
              error={errors.transactionDate?.message}
            />
          )}
        />

        {/* Notes */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: palette.secondaryText }]}>
            Notes (optional)
          </Text>
          <Controller
            control={control}
            name="notes"
            render={({ field: { value, onChange, onBlur } }) => (
              <TextInput
                value={value ?? ''}
                onChangeText={onChange}
                onBlur={onBlur}
                multiline
                numberOfLines={3}
                placeholder="Add receipt note, location, or details..."
                placeholderTextColor={palette.mutedText}
                style={[
                  styles.notesInput,
                  {
                    backgroundColor: palette.elevatedSurface,
                    color: palette.primaryText,
                    borderColor: palette.cardBorder,
                  },
                ]}
              />
            )}
          />
        </View>

        {/* Actions */}
        <View style={styles.actions}>
          <Pressable
            onPress={onCancel}
            style={({ pressed }) => [
              styles.cancelBtn,
              { backgroundColor: palette.cardBg, opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <Text style={[styles.cancelText, { color: palette.primaryText }]}>Cancel</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              void submit();
            }}
            disabled={isSubmitting}
            style={({ pressed }) => [
              styles.saveBtn,
              SHADOW.yellowGlow,
              {
                backgroundColor: palette.primaryYellow,
                opacity: isSubmitting ? 0.6 : pressed ? 0.86 : 1,
              },
            ]}
          >
            <Text style={[styles.saveText, { color: palette.onYellow }]}>
              {isSubmitting ? 'Saving...' : submitLabel}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.lg,
  },
  typeToggle: {
    flexDirection: 'row',
    borderRadius: RADIUS.pill,
    padding: 4,
    borderWidth: 1,
    gap: 4,
  },
  typeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: RADIUS.pill,
  },
  typeText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
  amountCard: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    gap: 4,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  currencySymbol: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 32,
  },
  amountInput: {
    flex: 1,
    fontFamily: FONT_FAMILY.extraBold,
    fontSize: 36,
    fontVariant: ['tabular-nums'],
    paddingVertical: 4,
  },
  fieldGroup: {
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldLabel: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.sm,
  },
  manageLink: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.sm,
  },
  textInput: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.base,
  },
  notesInput: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    minHeight: 84,
    textAlignVertical: 'top',
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.base,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  walletScroll: {
    gap: 8,
    paddingVertical: 2,
  },
  walletChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  chipText: {
    fontSize: FONT_SIZE.sm,
  },
  errorText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
  },
  actions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 15,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.base,
  },
  saveBtn: {
    flex: 1.6,
    paddingVertical: 15,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
  },
});
