import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { usePennyStore } from '@/store/usePennyStore';
import { useThemePalette } from '@/hooks/useThemePalette';
import { SELECTABLE_CATEGORY_COLORS, SELECTABLE_CATEGORY_ICONS } from '@/constants/categories';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { Category, CategoryType } from '@/types/models';
import { AppIcon } from '@/components/common/AppIcon';
import { CircleIconButton } from '@/components/common/CircleIconButton';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { SegmentedControl } from '@/components/common/SegmentedControl';

export default function CategoriesScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const categories = usePennyStore((s) => s.categories);
  const transactions = usePennyStore((s) => s.transactions);
  const addCategory = usePennyStore((s) => s.addCategory);
  const updateCategory = usePennyStore((s) => s.updateCategory);
  const archiveCategory = usePennyStore((s) => s.archiveCategory);
  const unarchiveCategory = usePennyStore((s) => s.unarchiveCategory);

  const [tab, setTab] = useState<CategoryType>('expense');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('tag');
  const [color, setColor] = useState('#28A7E0');
  const [error, setError] = useState<string | null>(null);

  const countMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of transactions) {
      map.set(tx.categoryId, (map.get(tx.categoryId) ?? 0) + 1);
    }
    return map;
  }, [transactions]);

  const filtered = useMemo(
    () => categories.filter((c) => c.type === tab),
    [categories, tab]
  );

  const openCreate = () => {
    setEditing(null);
    setName('');
    setIcon('coffee');
    setColor(SELECTABLE_CATEGORY_COLORS[0] ?? '#28A7E0');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setIcon(cat.icon);
    setColor(cat.color);
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a category name.');
      return;
    }
    if (editing) {
      await updateCategory(editing.id, { name: trimmed, icon, color });
    } else {
      await addCategory({ name: trimmed, type: tab, icon, color });
    }
    setModalOpen(false);
  };

  return (
    <ScreenContainer edges={['top', 'bottom']}>
      <View style={styles.header}>
        <CircleIconButton icon="chevron-left" accessibilityLabel="Back" onPress={() => router.back()} />
        <Text style={[styles.headerTitle, { color: palette.primaryText }]}>Categories</Text>
        <CircleIconButton
          icon="plus"
          backgroundColor={palette.primaryYellow}
          iconColor={palette.onYellow}
          accessibilityLabel="Add custom category"
          onPress={openCreate}
        />
      </View>

      <View style={styles.segmentWrap}>
        <SegmentedControl
          options={[
            { key: 'expense', label: 'Expense' },
            { key: 'income', label: 'Income' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {filtered.map((cat) => {
          const count = countMap.get(cat.id) ?? 0;
          return (
            <View
              key={cat.id}
              style={[
                styles.row,
                {
                  backgroundColor: palette.cardBg,
                  borderColor: palette.cardBorder,
                  opacity: cat.isArchived ? 0.6 : 1,
                },
              ]}
            >
              <View style={[styles.iconWrap, { backgroundColor: `${cat.color}24` }]}>
                <AppIcon name={cat.icon} size={18} color={cat.color} />
              </View>
              <View style={styles.copy}>
                <Text style={[styles.name, { color: palette.primaryText }]}>{cat.name}</Text>
                <Text style={[styles.sub, { color: palette.secondaryText }]}>
                  {cat.isDefault ? 'Default' : 'Custom'} · {count} {count === 1 ? 'txn' : 'txns'}
                  {cat.isArchived ? ' · Archived' : ''}
                </Text>
              </View>
              <Pressable
                onPress={() => openEdit(cat)}
                style={[styles.iconBtn, { backgroundColor: palette.elevatedSurface }]}
              >
                <AppIcon name="pencil" size={14} color={palette.primaryText} />
              </Pressable>
              {!cat.isDefault && (
                <Pressable
                  onPress={() => (cat.isArchived ? unarchiveCategory(cat.id) : archiveCategory(cat.id))}
                  style={[styles.iconBtn, { backgroundColor: palette.secondaryBg }]}
                >
                  <AppIcon
                    name={cat.isArchived ? 'rotate-ccw' : 'archive'}
                    size={14}
                    color={palette.secondaryText}
                  />
                </Pressable>
              )}
            </View>
          );
        })}
      </ScrollView>

      {/* Create / Edit Category Modal */}
      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <Pressable style={[styles.overlay, { backgroundColor: palette.overlay }]} onPress={() => setModalOpen(false)}>
          <Pressable
            style={[styles.sheet, SHADOW.card, { backgroundColor: palette.secondaryBg, borderColor: palette.cardBorder }]}
            onPress={() => {}}
          >
            <Text style={[styles.sheetTitle, { color: palette.primaryText }]}>
              {editing ? 'Edit Category' : `New ${tab === 'income' ? 'Income' : 'Expense'} Category`}
            </Text>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetBody}>
              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Name</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="e.g. Coffee, Subscriptions"
                  placeholderTextColor={palette.mutedText}
                  style={[styles.input, { backgroundColor: palette.elevatedSurface, color: palette.primaryText }]}
                />
              </View>

              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Icon</Text>
                <View style={styles.gridWrap}>
                  {SELECTABLE_CATEGORY_ICONS.map((ic) => (
                    <Pressable
                      key={ic}
                      onPress={() => setIcon(ic)}
                      style={[
                        styles.iconChoice,
                        {
                          backgroundColor: icon === ic ? `${color}30` : palette.cardBg,
                          borderColor: icon === ic ? color : palette.cardBorder,
                        },
                      ]}
                    >
                      <AppIcon name={ic} size={18} color={icon === ic ? color : palette.secondaryText} />
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.secondaryText }]}>Color</Text>
                <View style={styles.gridWrap}>
                  {SELECTABLE_CATEGORY_COLORS.map((sw) => (
                    <Pressable
                      key={sw}
                      onPress={() => setColor(sw)}
                      style={[
                        styles.colorDot,
                        { backgroundColor: sw, borderWidth: color === sw ? 3 : 0, borderColor: palette.white },
                      ]}
                    />
                  ))}
                </View>
              </View>

              {error ? <Text style={[styles.errorText, { color: palette.expense }]}>{error}</Text> : null}
            </ScrollView>

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setModalOpen(false)}
                style={[styles.modalBtn, { backgroundColor: palette.cardBg }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.primaryText }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleSave}
                style={[styles.modalBtn, { backgroundColor: palette.primaryYellow }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.onYellow }]}>Save</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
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
    paddingBottom: SPACING.md,
  },
  headerTitle: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.xl,
  },
  segmentWrap: {
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
  },
  scroll: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, gap: 2 },
  name: { fontFamily: FONT_FAMILY.semiBold, fontSize: FONT_SIZE.base },
  sub: { fontFamily: FONT_FAMILY.regular, fontSize: FONT_SIZE.xs },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '86%',
    borderTopLeftRadius: RADIUS.xxl,
    borderTopRightRadius: RADIUS.xxl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  sheetTitle: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.xl },
  sheetBody: { gap: SPACING.md, paddingBottom: SPACING.sm },
  field: { gap: 8 },
  label: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.sm },
  input: {
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.base,
  },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  iconChoice: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  errorText: { fontFamily: FONT_FAMILY.medium, fontSize: FONT_SIZE.xs },
  modalActions: { flexDirection: 'row', gap: SPACING.sm },
  modalBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
  },
  modalBtnText: { fontFamily: FONT_FAMILY.bold, fontSize: FONT_SIZE.md },
});
