import React, { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useThemePalette } from '@/hooks/useThemePalette';
import { usePennyStore } from '@/store/usePennyStore';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/theme';
import { formatDisplayDate, isValidDateString, parseLocalDate, toLocalDateString } from '@/utils/dates';
import { AppIcon } from './AppIcon';

interface DatePickerFieldProps {
  label: string;
  value: string; // YYYY-MM-DD
  onChange: (value: string) => void;
  error?: string;
}

export function DatePickerField({ label, value, onChange, error }: DatePickerFieldProps) {
  const palette = useThemePalette();
  const dateFormat = usePennyStore((s) => s.settings.dateFormat);
  const [open, setOpen] = useState(false);
  const [webDraft, setWebDraft] = useState(value);

  const handleNativeChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') {
      setOpen(false);
    }
    if (event.type === 'set' && selected) {
      onChange(toLocalDateString(selected));
    }
  };

  return (
    <View style={styles.wrapper}>
      <Text style={[styles.label, { color: palette.secondaryText }]}>{label}</Text>
      <Pressable
        onPress={() => {
          setWebDraft(value);
          setOpen(true);
        }}
        style={[
          styles.field,
          {
            backgroundColor: palette.elevatedSurface,
            borderColor: error ? palette.expense : palette.cardBorder,
          },
        ]}
      >
        <AppIcon name="calendar" size={18} color={palette.accentText} />
        <Text style={[styles.valueText, { color: palette.primaryText }]}>
          {isValidDateString(value) ? formatDisplayDate(value, dateFormat) : 'Select date'}
        </Text>
        <AppIcon name="chevron-down" size={16} color={palette.secondaryText} />
      </Pressable>
      {error ? <Text style={[styles.error, { color: palette.expense }]}>{error}</Text> : null}

      {open && Platform.OS === 'android' && (
        <DateTimePicker
          value={isValidDateString(value) ? parseLocalDate(value) : new Date()}
          mode="date"
          display="default"
          onChange={handleNativeChange}
        />
      )}

      {open && Platform.OS === 'ios' && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <Pressable
            style={[styles.overlay, { backgroundColor: palette.overlay }]}
            onPress={() => setOpen(false)}
          >
            <Pressable
              style={[styles.iosSheet, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
              onPress={() => {}}
            >
              <View style={styles.iosHeader}>
                <Text style={[styles.iosTitle, { color: palette.primaryText }]}>{label}</Text>
                <Pressable onPress={() => setOpen(false)}>
                  <Text style={[styles.doneText, { color: palette.accentText }]}>Done</Text>
                </Pressable>
              </View>
              <DateTimePicker
                value={isValidDateString(value) ? parseLocalDate(value) : new Date()}
                mode="date"
                display="spinner"
                themeVariant={palette.isDark ? 'dark' : 'light'}
                onChange={handleNativeChange}
              />
            </Pressable>
          </Pressable>
        </Modal>
      )}

      {open && Platform.OS === 'web' && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <Pressable
            style={[styles.overlay, { backgroundColor: palette.overlay }]}
            onPress={() => setOpen(false)}
          >
            <Pressable
              style={[styles.iosSheet, { backgroundColor: palette.cardBg, borderColor: palette.cardBorder }]}
              onPress={() => {}}
            >
              <Text style={[styles.iosTitle, { color: palette.primaryText, marginBottom: SPACING.md }]}>
                Enter date (YYYY-MM-DD)
              </Text>
              <TextInput
                value={webDraft}
                onChangeText={setWebDraft}
                placeholder="2026-12-20"
                placeholderTextColor={palette.mutedText}
                style={[
                  styles.webInput,
                  { backgroundColor: palette.elevatedSurface, color: palette.primaryText },
                ]}
              />
              <Pressable
                onPress={() => {
                  if (isValidDateString(webDraft.trim())) {
                    onChange(webDraft.trim());
                    setOpen(false);
                  }
                }}
                style={[styles.webSaveBtn, { backgroundColor: palette.primaryYellow }]}
              >
                <Text style={[styles.webSaveText, { color: palette.onYellow }]}>Apply Date</Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 6,
  },
  label: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.sm,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  valueText: {
    flex: 1,
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.base,
  },
  error: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
  },
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  iosSheet: {
    width: '100%',
    maxWidth: 380,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.lg,
  },
  iosHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.xs,
  },
  iosTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.lg,
  },
  doneText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
  },
  webInput: {
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.base,
    marginBottom: SPACING.md,
  },
  webSaveBtn: {
    borderRadius: RADIUS.pill,
    paddingVertical: 12,
    alignItems: 'center',
  },
  webSaveText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
  },
});
