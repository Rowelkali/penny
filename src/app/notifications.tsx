import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { usePennyStore } from '@/store/usePennyStore';
import { useDashboardData } from '@/hooks/useDashboardData';
import { useThemePalette } from '@/hooks/useThemePalette';
import {
  getNotificationPermissionStatus,
  requestNotificationPermission,
  sendTestNotification,
} from '@/services/notifications/notificationService';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/theme';
import { formatCurrency } from '@/utils/currency';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ScreenContainer } from '@/components/common/ScreenContainer';

export default function NotificationsScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const settings = usePennyStore((s) => s.settings);
  const updateSettings = usePennyStore((s) => s.updateSettings);
  const showToast = usePennyStore((s) => s.showToast);
  const { budgetAlerts } = useDashboardData();

  const [permStatus, setPermStatus] = useState<string>('checking');

  useEffect(() => {
    getNotificationPermissionStatus().then(setPermStatus);
  }, []);

  const handleToggleMaster = async (next: boolean) => {
    if (next) {
      const granted = await requestNotificationPermission();
      setPermStatus(granted ? 'granted' : 'denied');
      if (!granted) {
        showToast('Notification permission denied in system settings', 'warning');
        return;
      }
    }
    await updateSettings({ notificationsEnabled: next });
  };

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <View style={styles.header}>
        <CircleIconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
        <Text style={[styles.headerTitle, { color: palette.primaryText }]}>Alerts & Reminders</Text>
        <View style={styles.spacer} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Local Notification Preferences */}
        <View style={[styles.card, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}>
          <View style={[styles.row, { borderBottomWidth: 1, borderBottomColor: palette.divider }]}>
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, { color: palette.primaryText }]}>Local Notifications</Text>
              <Text style={[styles.rowSub, { color: palette.secondaryText }]}>
                Status: {permStatus} · Works offline, no server required
              </Text>
            </View>
            <Switch
              value={settings.notificationsEnabled}
              onValueChange={handleToggleMaster}
              trackColor={{ false: palette.elevatedSurface, true: palette.isDark ? palette.primaryYellow : palette.accentText }}
              thumbColor={palette.white}
            />
          </View>

          <View style={[styles.row, { borderBottomWidth: 1, borderBottomColor: palette.divider }]}>
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, { color: palette.primaryText }]}>Budget Threshold Alerts</Text>
              <Text style={[styles.rowSub, { color: palette.secondaryText }]}>
                Notify when spending reaches 80% and 100%
              </Text>
            </View>
            <Switch
              value={settings.budgetAlertsEnabled}
              disabled={!settings.notificationsEnabled}
              onValueChange={(v) => {
                void updateSettings({ budgetAlertsEnabled: v });
              }}
              trackColor={{ false: palette.elevatedSurface, true: palette.isDark ? palette.primaryYellow : palette.accentText }}
              thumbColor={palette.white}
            />
          </View>

          <View style={styles.row}>
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, { color: palette.primaryText }]}>Daily Spending Reminder</Text>
              <Text style={[styles.rowSub, { color: palette.secondaryText }]}>
                Gentle reminder at {settings.spendingReminderHour}:00
              </Text>
            </View>
            <Switch
              value={settings.spendingReminderEnabled}
              disabled={!settings.notificationsEnabled}
              onValueChange={(v) => {
                void updateSettings({ spendingReminderEnabled: v });
              }}
              trackColor={{ false: palette.elevatedSurface, true: palette.isDark ? palette.primaryYellow : palette.accentText }}
              thumbColor={palette.white}
            />
          </View>
        </View>

        <Pressable
          onPress={async () => {
            const ok = await sendTestNotification();
            showToast(ok ? 'Test alert sent locally' : 'Enable notification permissions first', ok ? 'success' : 'warning');
          }}
          style={[styles.testBtn, { backgroundColor: palette.elevatedSurface, borderColor: palette.cardBorder }]}
        >
          <AppIcon name="bell" size={16} color={palette.accentText} />
          <Text style={[styles.testBtnText, { color: palette.primaryText }]}>Send Test Local Alert</Text>
        </Pressable>

        {/* Active Budget Warnings */}
        <Text style={[styles.sectionHeading, { color: palette.primaryText }]}>
          Active Budget Alerts
        </Text>

        {budgetAlerts.length === 0 ? (
          <EmptyState
            compact
            icon="check-circle-2"
            title="All clear"
            description="None of your budgets have crossed the 80% or 100% warning thresholds this month."
          />
        ) : (
          <View style={styles.alertList}>
            {budgetAlerts.map((b) => {
              const color = b.status === 'exceeded' ? palette.expense : palette.primaryYellow;
              return (
                <Pressable
                  key={b.id}
                  onPress={() => router.push('/budgets')}
                  style={[styles.alertCard, { backgroundColor: palette.cardBg, borderColor: color }]}
                >
                  <View style={[styles.alertIcon, { backgroundColor: `${color}24` }]}>
                    <AppIcon name={b.categoryIcon} size={18} color={color} />
                  </View>
                  <View style={styles.rowCopy}>
                    <Text style={[styles.rowTitle, { color: palette.primaryText }]}>
                      {b.categoryName} at {Math.round(b.utilizationPercent)}%
                    </Text>
                    <Text style={[styles.rowSub, { color: palette.secondaryText }]}>
                      Spent {formatCurrency(b.spentMinor, settings.currencyCode, settings.locale, { showDecimals: false })} of{' '}
                      {formatCurrency(b.amountMinor, settings.currencyCode, settings.locale, { showDecimals: false })}
                    </Text>
                  </View>
                  <AppIcon name="chevron-right" size={16} color={palette.mutedText} />
                </Pressable>
              );
            })}
          </View>
        )}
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
    paddingBottom: SPACING.md,
  },
  headerTitle: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.xl },
  spacer: { width: 42 },
  scroll: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxxl, gap: SPACING.md },
  card: { borderRadius: RADIUS.xl, borderWidth: 1, paddingHorizontal: SPACING.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
  },
  rowCopy: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: FONT_FAMILY.semiBold, fontSize: FONT_SIZE.base },
  rowSub: { fontFamily: FONT_FAMILY.regular, fontSize: FONT_SIZE.xs },
  testBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  testBtnText: { fontFamily: FONT_FAMILY.semiBold, fontSize: FONT_SIZE.md },
  sectionHeading: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.lg, marginTop: SPACING.xs },
  alertList: { gap: SPACING.xs },
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
  },
  alertIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
