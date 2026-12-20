import React, { useState, useEffect } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import { getMonthName } from '@/utils/dates';
import { AppIcon } from './AppIcon';

interface MonthYearPickerModalProps {
  visible: boolean;
  year: number;
  month: number;
  onSelect: (year: number, month: number) => void;
  onClose: () => void;
}

export function MonthYearPickerModal({
  visible,
  year,
  month,
  onSelect,
  onClose,
}: MonthYearPickerModalProps) {
  const palette = useThemePalette();
  const [draftYear, setDraftYear] = useState(year);

  useEffect(() => {
    if (visible) setDraftYear(year);
  }, [visible, year]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.overlay, { backgroundColor: palette.overlay }]} onPress={onClose}>
        <Pressable
          style={[
            styles.card,
            SHADOW.card,
            { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
          ]}
          onPress={() => {}}
        >
          <View style={styles.yearRow}>
            <Pressable
              onPress={() => setDraftYear((y) => Math.max(2000, y - 1))}
              style={[styles.yearBtn, { backgroundColor: palette.elevatedSurface }]}
            >
              <AppIcon name="chevron-left" size={20} color={palette.primaryText} />
            </Pressable>
            <Text style={[styles.yearText, { color: palette.primaryText }]}>{draftYear}</Text>
            <Pressable
              onPress={() => setDraftYear((y) => Math.min(2100, y + 1))}
              style={[styles.yearBtn, { backgroundColor: palette.elevatedSurface }]}
            >
              <AppIcon name="chevron-right" size={20} color={palette.primaryText} />
            </Pressable>
          </View>

          <View style={styles.grid}>
            {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => {
              const selected = draftYear === year && m === month;
              return (
                <Pressable
                  key={m}
                  onPress={() => {
                    onSelect(draftYear, m);
                    onClose();
                  }}
                  style={[
                    styles.monthPill,
                    {
                      backgroundColor: selected ? palette.primaryYellow : palette.elevatedSurface,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.monthLabel,
                      {
                        color: selected ? palette.onYellow : palette.primaryText,
                        fontFamily: selected ? FONT_FAMILY.bold : FONT_FAMILY.medium,
                      },
                    ]}
                  >
                    {getMonthName(m, true)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => {
              const now = new Date();
              onSelect(now.getFullYear(), now.getMonth() + 1);
              onClose();
            }}
            style={[styles.todayBtn, { borderColor: palette.divider }]}
          >
            <Text style={[styles.todayText, { color: palette.accentText }]}>Jump to Current Month</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.lg,
  },
  yearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.lg,
  },
  yearBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  yearText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xl,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    justifyContent: 'space-between',
  },
  monthPill: {
    width: '31%',
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    alignItems: 'center',
  },
  monthLabel: {
    fontSize: FONT_SIZE.md,
  },
  todayBtn: {
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    alignItems: 'center',
  },
  todayText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.md,
  },
});
