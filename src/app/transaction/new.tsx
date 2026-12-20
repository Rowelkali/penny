import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, SPACING } from '@/theme';
import type { TransactionType } from '@/types/models';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { TransactionForm } from '@/components/transactions/TransactionForm';

export default function NewTransactionScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const params = useLocalSearchParams<{ type?: string }>();
  const addTransaction = usePennyStore((s) => s.addTransaction);

  const initialType: TransactionType = params.type === 'income' ? 'income' : 'expense';

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <View style={styles.header}>
        <CircleIconButton
          icon="x"
          accessibilityLabel="Close"
          onPress={() => router.back()}
        />
        <Text style={[styles.title, { color: palette.primaryText }]}>New Transaction</Text>
        <View style={styles.spacer} />
      </View>

      <TransactionForm
        initialType={initialType}
        submitLabel="Save Transaction"
        onCancel={() => router.back()}
        onSubmitValues={async (values) => {
          await addTransaction(values);
          router.back();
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
    fontSize: FONT_SIZE.xl,
  },
  spacer: {
    width: 42,
  },
});
