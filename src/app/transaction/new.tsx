import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/theme';
import type { TransactionType } from '@/types/models';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { TransactionForm } from '@/components/transactions/TransactionForm';

export default function NewTransactionScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const params = useLocalSearchParams<{ type?: string }>();
  const addTransaction = usePennyStore((s) => s.addTransaction);
  const receiptScannerEnabled = usePennyStore((s) => s.settings.receiptScannerEnabled);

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
        {receiptScannerEnabled ? (
          <Pressable
            onPress={() => router.replace('/scan-receipt')}
            style={[styles.scanPill, { backgroundColor: palette.primaryYellowDim }]}
          >
            <AppIcon name="scan-line" size={14} color={palette.accentText} />
            <Text style={[styles.scanPillText, { color: palette.accentText }]}>Scan</Text>
          </Pressable>
        ) : (
          <View style={styles.spacer} />
        )}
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
  scanPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  scanPillText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xs,
  },
});
