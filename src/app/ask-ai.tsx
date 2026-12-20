import React, { useRef, useState, type ComponentRef } from 'react';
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
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import {
  SUGGESTED_ASSISTANT_PROMPTS,
  answerFinancialQuestion,
} from '@/services/ai/financialAssistant';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { AssistantMessage } from '@/types/models';
import { generateId } from '@/utils/id';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { ScreenContainer } from '@/components/common/ScreenContainer';

export default function AskAiScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const wallets = usePennyStore((s) => s.wallets);
  const categories = usePennyStore((s) => s.categories);
  const transactions = usePennyStore((s) => s.transactions);
  const transactionsWithDetails = usePennyStore((s) => s.transactionsWithDetails);
  const budgets = usePennyStore((s) => s.budgets);
  const settings = usePennyStore((s) => s.settings);

  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `Hi ${settings.userName}! Ask me anything about your spending, income, categories, budgets, or balances. Every number is computed strictly on-device from your SQLite records.`,
      evidence: {
        periodLabel: 'Offline vault',
        recordCount: transactions.length,
        engine: 'local_query_engine',
        isFactBased: true,
      },
      createdAt: new Date().toISOString(),
    },
  ]);

  const askQuestion = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    const userMsg: AssistantMessage = {
      id: generateId('usr'),
      role: 'user',
      text: trimmed,
      createdAt: new Date().toISOString(),
    };

    const reply = answerFinancialQuestion(trimmed, {
      wallets,
      categories,
      transactions,
      transactionsWithDetails,
      budgets,
      settings,
    });

    setMessages((prev) => [...prev, userMsg, reply]);
    setInput('');
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
  };

  return (
    <ScreenContainer edges={['top']}>
      <View style={styles.header}>
        <CircleIconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
        <View style={styles.headerCenter}>
          <Text style={[styles.title, { color: palette.primaryText }]}>Ask Penny AI</Text>
          <View style={styles.offlineBadgeRow}>
            <View style={[styles.offlineDot, { backgroundColor: palette.income }]} />
            <Text style={[styles.subtitle, { color: palette.secondaryText }]}>
              100% Local • Read-Only SQLite
            </Text>
          </View>
        </View>
        <CircleIconButton
          icon="sliders"
          accessibilityLabel="Penny AI settings"
          onPress={() => router.push('/ai-settings')}
        />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.chatScroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Suggested prompt chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {SUGGESTED_ASSISTANT_PROMPTS.map((prompt) => (
              <Pressable
                key={prompt}
                onPress={() => askQuestion(prompt)}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    backgroundColor: palette.cardBg,
                    borderColor: palette.cardBorder,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                <AppIcon name="sparkles" size={13} color={palette.accentText} />
                <Text style={[styles.chipText, { color: palette.primaryText }]}>{prompt}</Text>
              </Pressable>
            ))}
          </ScrollView>

          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <View
                key={msg.id}
                style={[styles.msgWrap, isUser ? styles.msgUserWrap : styles.msgAssistantWrap]}
              >
                {!isUser && (
                  <View style={[styles.botAvatar, { backgroundColor: palette.primaryYellowDim }]}>
                    <AppIcon name="sparkles" size={14} color={palette.accentText} />
                  </View>
                )}

                <View
                  style={[
                    styles.bubble,
                    isUser
                      ? { backgroundColor: palette.primaryYellow, borderBottomRightRadius: 6 }
                      : {
                          backgroundColor: palette.cardBg,
                          borderColor: palette.cardBorder,
                          borderWidth: 1,
                          borderBottomLeftRadius: 6,
                        },
                  ]}
                >
                  <Text
                    style={[
                      styles.msgText,
                      { color: isUser ? palette.onYellow : palette.primaryText },
                    ]}
                  >
                    {msg.text}
                  </Text>

                  {msg.metrics && msg.metrics.length > 0 && (
                    <View style={styles.metricsGrid}>
                      {msg.metrics.map((m) => {
                        const valueColor =
                          m.tone === 'income'
                            ? palette.income
                            : m.tone === 'expense'
                              ? palette.expense
                              : m.tone === 'accent'
                                ? palette.accentText
                                : palette.primaryText;
                        return (
                          <View
                            key={m.label}
                            style={[
                              styles.metricTile,
                              { backgroundColor: palette.cardBgMuted, borderColor: palette.cardBorder },
                            ]}
                          >
                            <Text numberOfLines={1} style={[styles.metricLabel, { color: palette.secondaryText }]}>
                              {m.label}
                            </Text>
                            <Text
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              style={[styles.metricVal, { color: valueColor }]}
                            >
                              {m.value}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  )}

                  {msg.transactions && msg.transactions.length > 0 && (
                    <View style={styles.txList}>
                      {msg.transactions.map((tx) => (
                        <Pressable
                          key={tx.id}
                          onPress={() =>
                            router.push({ pathname: '/transaction/[id]', params: { id: tx.id } })
                          }
                          style={[
                            styles.txItem,
                            { backgroundColor: palette.cardBgMuted, borderColor: palette.cardBorder },
                          ]}
                        >
                          <View style={styles.txCopy}>
                            <Text numberOfLines={1} style={[styles.txTitle, { color: palette.primaryText }]}>
                              {tx.title}
                            </Text>
                            <Text style={[styles.txMeta, { color: palette.secondaryText }]}>
                              {tx.categoryName} • {tx.date}
                            </Text>
                          </View>
                          <Text
                            style={[
                              styles.txAmt,
                              { color: tx.type === 'income' ? palette.income : palette.expense },
                            ]}
                          >
                            {tx.type === 'income' ? '+' : '-'}
                            {tx.amountFormatted}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}

                  {msg.observation && (
                    <View style={[styles.obsBox, { backgroundColor: palette.primaryYellowDim }]}>
                      <Text style={[styles.obsText, { color: palette.primaryText }]}>
                        {msg.observation}
                      </Text>
                    </View>
                  )}

                  {msg.evidence && (
                    <View style={[styles.evidenceRow, { borderTopColor: palette.divider }]}>
                      <AppIcon name="shield-check" size={12} color={palette.secondaryText} />
                      <Text style={[styles.evidenceText, { color: palette.secondaryText }]}>
                        Actual records • {msg.evidence.periodLabel} ({msg.evidence.recordCount} rows)
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            );
          })}
        </ScrollView>

        <View
          style={[
            styles.inputBar,
            {
              backgroundColor: palette.secondaryBg,
              borderTopColor: palette.divider,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
        >
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Ask about spending, budgets, top expenses..."
            placeholderTextColor={palette.mutedText}
            onSubmitEditing={() => askQuestion(input)}
            returnKeyType="send"
            style={[
              styles.textInput,
              {
                backgroundColor: palette.cardBg,
                color: palette.primaryText,
                borderColor: palette.cardBorder,
              },
            ]}
          />
          <Pressable
            onPress={() => askQuestion(input)}
            disabled={!input.trim()}
            accessibilityLabel="Send question"
            style={({ pressed }) => [
              styles.sendBtn,
              SHADOW.yellowGlow,
              {
                backgroundColor: input.trim() ? palette.primaryYellow : palette.elevatedSurface,
                opacity: pressed ? 0.86 : 1,
              },
            ]}
          >
            <AppIcon
              name="send"
              size={18}
              color={input.trim() ? palette.onYellow : palette.mutedText}
            />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.sm,
  },
  headerCenter: {
    alignItems: 'center',
    gap: 2,
  },
  title: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.lg,
  },
  offlineBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  offlineDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  subtitle: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
  },
  chatScroll: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.lg,
    gap: SPACING.sm,
  },
  chipsRow: {
    gap: SPACING.xs,
    paddingVertical: SPACING.xs,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  chipText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
  },
  msgWrap: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-end',
  },
  msgUserWrap: {
    justifyContent: 'flex-end',
  },
  msgAssistantWrap: {
    justifyContent: 'flex-start',
  },
  botAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubble: {
    maxWidth: '86%',
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  msgText: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.md,
    lineHeight: 20,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginTop: 4,
  },
  metricTile: {
    minWidth: '46%',
    flex: 1,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 10,
    gap: 2,
  },
  metricLabel: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: 10,
  },
  metricVal: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
    fontVariant: ['tabular-nums'],
  },
  txList: {
    gap: 6,
    marginTop: 4,
  },
  txItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  txCopy: { flex: 1 },
  txTitle: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.sm,
  },
  txMeta: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 10,
  },
  txAmt: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
    fontVariant: ['tabular-nums'],
  },
  obsBox: {
    borderRadius: RADIUS.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 2,
  },
  obsText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
    lineHeight: 17,
  },
  evidenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderTopWidth: 1,
    paddingTop: 6,
    marginTop: 2,
  },
  evidenceText: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: 10,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
  },
  textInput: {
    flex: 1,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: 11,
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.md,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
