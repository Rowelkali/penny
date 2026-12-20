import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { DatabaseAdapter } from '@/database/adapter';
import { budgetRepository } from '@/database/repositories/budgetRepository';
import { categoryRepository } from '@/database/repositories/categoryRepository';
import { transactionRepository } from '@/database/repositories/transactionRepository';
import { calculateBudgetUtilizations } from '@/services/finance/calculations';
import type { Settings } from '@/types/models';
import { formatCurrency } from '@/utils/currency';
import { parseLocalDate } from '@/utils/dates';

const REMINDER_IDENTIFIER = 'penny-daily-spending-reminder';

let handlerConfigured = false;

export function configureNotificationsHandler(): void {
  if (handlerConfigured || Platform.OS === 'web') return;
  handlerConfigured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function getNotificationPermissionStatus(): Promise<string> {
  if (Platform.OS === 'web') return 'unavailable';
  const perm = await Notifications.getPermissionsAsync();
  return perm.status;
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  configureNotificationsHandler();
  const current = await Notifications.getPermissionsAsync();
  if (current.status === 'granted') return true;
  const req = await Notifications.requestPermissionsAsync();
  return req.status === 'granted';
}

export async function syncSpendingReminderSchedule(
  enabled: boolean,
  hour: number
): Promise<void> {
  if (Platform.OS === 'web') return;
  configureNotificationsHandler();
  try {
    await Notifications.cancelScheduledNotificationAsync(REMINDER_IDENTIFIER);
  } catch {
    // Ignore if not previously scheduled
  }

  if (!enabled) return;

  const granted = await requestNotificationPermission();
  if (!granted) return;

  await Notifications.scheduleNotificationAsync({
    identifier: REMINDER_IDENTIFIER,
    content: {
      title: 'Log today’s spending',
      body: 'Take a moment to record your expenses in Penny to keep your balances accurate.',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: Math.max(0, Math.min(23, Math.floor(hour))),
      minute: 0,
    },
  });
}

export async function sendTestNotification(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const granted = await requestNotificationPermission();
  if (!granted) return false;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Penny alerts are working',
      body: 'You will be notified locally when your spending reaches 80% or 100% of a budget.',
    },
    trigger: null,
  });
  return true;
}

export interface BudgetAlertTriggered {
  categoryName: string;
  threshold: 80 | 100;
  utilizationPercent: number;
}

/**
 * Checks whether a budget for the given category and transaction month crossed
 * 80% or 100%. Persists alert flags in SQLite so users aren't spammed, and
 * resets flags if spending drops below a threshold (e.g., after edit/delete).
 */
export async function evaluateAndDispatchBudgetAlerts(
  db: DatabaseAdapter,
  categoryId: string,
  transactionDate: string,
  settings: Settings
): Promise<BudgetAlertTriggered | null> {
  const dt = parseLocalDate(transactionDate);
  const year = dt.getFullYear();
  const month = dt.getMonth() + 1;

  const budget = await budgetRepository.getByCategoryPeriod(db, categoryId, month, year);
  if (!budget) return null;

  const [transactions, categories] = await Promise.all([
    transactionRepository.getAll(db),
    categoryRepository.getAll(db, true),
  ]);

  const [utilization] = calculateBudgetUtilizations([budget], transactions, categories, year, month);
  if (!utilization) return null;

  let next80 = budget.alert80Sent;
  let next100 = budget.alert100Sent;
  let triggered: BudgetAlertTriggered | null = null;

  if (utilization.utilizationPercent < 80) {
    next80 = false;
    next100 = false;
  } else if (utilization.utilizationPercent < 100) {
    next100 = false;
    if (!budget.alert80Sent) {
      next80 = true;
      triggered = {
        categoryName: utilization.categoryName,
        threshold: 80,
        utilizationPercent: utilization.utilizationPercent,
      };
    }
  } else {
    if (!budget.alert100Sent) {
      next80 = true;
      next100 = true;
      triggered = {
        categoryName: utilization.categoryName,
        threshold: 100,
        utilizationPercent: utilization.utilizationPercent,
      };
    }
  }

  if (next80 !== budget.alert80Sent || next100 !== budget.alert100Sent) {
    await budgetRepository.updateAlertFlags(db, budget.id, next80, next100);
  }

  if (
    triggered &&
    settings.notificationsEnabled &&
    settings.budgetAlertsEnabled &&
    Platform.OS !== 'web'
  ) {
    try {
      configureNotificationsHandler();
      const status = await Notifications.getPermissionsAsync();
      if (status.status === 'granted') {
        const spentStr = formatCurrency(utilization.spentMinor, settings.currencyCode, settings.locale);
        const limitStr = formatCurrency(utilization.amountMinor, settings.currencyCode, settings.locale);
        await Notifications.scheduleNotificationAsync({
          content: {
            title:
              triggered.threshold === 100
                ? `${triggered.categoryName} budget reached`
                : `${triggered.categoryName} budget at ${Math.round(triggered.utilizationPercent)}%`,
            body: `You have spent ${spentStr} of your ${limitStr} budget this month.`,
          },
          trigger: null,
        });
      }
    } catch {
      // Never block transaction persistence if local notification fails
    }
  }

  return triggered;
}
