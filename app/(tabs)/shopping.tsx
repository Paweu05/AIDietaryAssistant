import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  Check,
  Plus,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  LabeledInput,
} from '@/src/components/ui';
import { SHOPPING_CATEGORIES } from '@/src/constants/options';
import { useApp } from '@/src/context/AppContext';
import { useTheme } from '@/src/context/ThemeContext';
import { getMealPlanRange } from '@/src/db/repositories/mealPlanRepo';
import {
  addManualShoppingItem,
  clearCheckedItems,
  createShoppingList,
  deleteShoppingItem,
  deleteShoppingList,
  getShoppingItems,
  getShoppingLists,
  toggleShoppingItem,
} from '@/src/db/repositories/shoppingRepo';
import { aggregateShoppingList } from '@/src/services/gemini';
import type {
  IngredientItem,
  ShoppingCategory,
  ShoppingItem,
  ShoppingList,
} from '@/src/types/models';
import {
  addDays,
  formatPolishDateRange,
  formatPolishDaysWord,
  getTodayDateStr,
} from '@/src/utils/date';

export default function ShoppingScreen() {
  const { theme } = useTheme();
  const { dataVersion, bumpDataVersion } = useApp();

  const [lists, setLists] = useState<ShoppingList[]>([]);
  const [selectedListId, setSelectedListId] = useState<number | null>(null);
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const [genModalVisible, setGenModalVisible] = useState(false);
  const [genDays, setGenDays] = useState<number>(3);
  const [generating, setGenerating] = useState(false);

  const [manualModalVisible, setManualModalVisible] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualQty, setManualQty] = useState('');
  const [manualCategory, setManualCategory] = useState<ShoppingCategory>('Inne');

  const [toastPl, setToastPl] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToastPl(message);
    setTimeout(() => setToastPl((curr) => (curr === message ? null : curr)), 3500);
  }, []);

  const loadLists = useCallback(async () => {
    const allLists = await getShoppingLists();
    setLists(allLists);
    if (allLists.length === 0) {
      setSelectedListId(null);
      setItems([]);
      return;
    }
    const targetId =
      selectedListId && allLists.some((l) => l.id === selectedListId)
        ? selectedListId
        : allLists[0].id;
    setSelectedListId(targetId);
    const listItems = await getShoppingItems(targetId);
    setItems(listItems);
  }, [selectedListId]);

  useEffect(() => {
    void loadLists();
  }, [loadLists, dataVersion]);

  const handleSelectList = async (listId: number) => {
    setSelectedListId(listId);
    const listItems = await getShoppingItems(listId);
    setItems(listItems);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadLists();
    setRefreshing(false);
  };

  const activeList = useMemo(
    () => lists.find((l) => l.id === selectedListId) ?? null,
    [lists, selectedListId]
  );

  const groupedItems = useMemo(() => {
    return SHOPPING_CATEGORIES.map((category) => ({
      category,
      items: items.filter((item) => item.category === category),
    })).filter((group) => group.items.length > 0);
  }, [items]);

  const checkedCount = items.filter((i) => i.isChecked).length;
  const totalCount = items.length;

  const handleGenerateFromPlan = async () => {
    const startDate = getTodayDateStr();
    const endDate = addDays(startDate, genDays - 1);
    setGenerating(true);
    try {
      const plans = await getMealPlanRange(startDate, endDate);
      const ingredients: IngredientItem[] = plans.flatMap((day) =>
        day.meals.flatMap((meal) => meal.ingredients)
      );

      if (ingredients.length === 0) {
        Alert.alert(
          'Brak planów w tym zakresie',
          `Nie znaleziono wygenerowanego jadłospisu na najbliższe ${formatPolishDaysWord(
            genDays
          )}. Wygeneruj najpierw plan w zakładce Plan.`
        );
        setGenerating(false);
        return;
      }

      const rangeLabel = formatPolishDateRange(startDate, endDate);
      const { items: aggregated, usedAi } = await aggregateShoppingList({
        ingredients,
        contextLabel: `Zakupy na ${rangeLabel}`,
      });

      const title =
        genDays === 1
          ? 'Zakupy na dzisiaj'
          : `Zakupy (${formatPolishDaysWord(genDays)})`;
      const created = await createShoppingList(title, rangeLabel, aggregated);
      setGenModalVisible(false);
      setSelectedListId(created.id);
      await loadLists();
      bumpDataVersion();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(
        usedAi
          ? `Utworzono listę z ${aggregated.length} połączonymi produktami (AI).`
          : `Utworzono listę z ${aggregated.length} produktami (tryb lokalny).`
      );
    } catch (err) {
      Alert.alert(
        'Błąd',
        err instanceof Error ? err.message : 'Nie udało się wygenerować listy zakupów.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleItem = async (item: ShoppingItem) => {
    const nextChecked = !item.isChecked;
    setItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, isChecked: nextChecked } : i))
    );
    await toggleShoppingItem(item.id, nextChecked);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const updatedLists = await getShoppingLists();
    setLists(updatedLists);
  };

  const handleAddManualItem = async () => {
    if (!manualName.trim()) return;
    let targetListId = selectedListId;
    if (!targetListId) {
      const created = await createShoppingList('Moja lista zakupów', 'Lista ręczna', []);
      targetListId = created.id;
      setSelectedListId(created.id);
    }
    await addManualShoppingItem(targetListId, manualName, manualQty, manualCategory);
    setManualName('');
    setManualQty('');
    setManualCategory('Inne');
    setManualModalVisible(false);
    await loadLists();
    showToast('Dodano produkt do listy.');
  };

  const handleClearChecked = async () => {
    if (!selectedListId || checkedCount === 0) return;
    await clearCheckedItems(selectedListId);
    await loadLists();
    showToast('Usunięto kupione produkty.');
  };

  const handleDeleteList = () => {
    if (!activeList) return;
    Alert.alert('Usuń listę', `Czy na pewno chcesz usunąć „${activeList.title}”?`, [
      { text: 'Anuluj', style: 'cancel' },
      {
        text: 'Usuń',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            await deleteShoppingList(activeList.id);
            setSelectedListId(null);
            await loadLists();
            showToast('Usunięto listę zakupów.');
          })();
        },
      },
    ]);
  };

  const handleDeleteItem = async (itemId: number) => {
    await deleteShoppingItem(itemId);
    await loadLists();
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[theme.typography.title, { color: theme.colors.text }]}>
              Lista zakupów
            </Text>
            <Text style={[theme.typography.caption, { color: theme.colors.textMuted, marginTop: 2 }]}>
              Połączone gramatury podzielone na działy sklepu
            </Text>
          </View>
          <Button
            label="Generuj"
            size="sm"
            onPress={() => setGenModalVisible(true)}
            icon={<Sparkles size={14} color={theme.colors.textInverse} />}
          />
        </View>

        {toastPl ? (
          <View
            style={[
              styles.toastBox,
              { backgroundColor: theme.colors.primarySoft, borderRadius: theme.radii.md },
            ]}
          >
            <Text style={[theme.typography.caption, { color: theme.colors.primaryText }]}>
              {toastPl}
            </Text>
          </View>
        ) : null}

        {lists.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {lists.map((list) => (
              <Chip
                key={list.id}
                label={`${list.title} (${list.checkedItems}/${list.totalItems})`}
                selected={list.id === selectedListId}
                onPress={() => void handleSelectList(list.id)}
              />
            ))}
          </ScrollView>
        ) : null}

        {activeList ? (
          <>
            <Card style={{ gap: 10 }}>
              <View style={styles.listSummaryTop}>
                <View style={{ flex: 1 }}>
                  <Text style={[theme.typography.subtitle, { color: theme.colors.text }]}>
                    {activeList.title}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                    {`${activeList.dateRangeLabel}  •  Kupiono ${checkedCount} z ${totalCount}`}
                  </Text>
                </View>
                <Pressable
                  onPress={handleDeleteList}
                  style={[styles.iconBtn, { backgroundColor: theme.colors.dangerSoft }]}
                >
                  <Trash2 size={16} color={theme.colors.danger} />
                </Pressable>
              </View>

              <View style={[styles.progressTrack, { backgroundColor: theme.colors.surfaceMuted }]}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0}%`,
                      backgroundColor: theme.colors.primary,
                    },
                  ]}
                />
              </View>

              <View style={styles.listActions}>
                <Button
                  label="Dodaj produkt"
                  size="sm"
                  variant="secondary"
                  onPress={() => setManualModalVisible(true)}
                  icon={<Plus size={14} color={theme.colors.primaryText} />}
                  style={{ flex: 1 }}
                />
                {checkedCount > 0 ? (
                  <Button
                    label="Usuń kupione"
                    size="sm"
                    variant="outline"
                    onPress={() => void handleClearChecked()}
                    style={{ flex: 1 }}
                  />
                ) : null}
              </View>
            </Card>

            {groupedItems.length > 0 ? (
              groupedItems.map((group) => (
                <Card key={group.category} style={{ gap: 4, paddingVertical: 12 }}>
                  <View style={styles.categoryHeader}>
                    <Badge tone="primary" label={group.category} />
                    <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                      {`${group.items.length} poz.`}
                    </Text>
                  </View>

                  {group.items.map((item, idx) => (
                    <View
                      key={item.id}
                      style={[
                        styles.itemRow,
                        {
                          borderBottomColor: theme.colors.border,
                          borderBottomWidth:
                            idx === group.items.length - 1 ? 0 : StyleSheet.hairlineWidth,
                        },
                      ]}
                    >
                      <Pressable
                        onPress={() => void handleToggleItem(item)}
                        style={styles.itemPressArea}
                      >
                        <View
                          style={[
                            styles.checkbox,
                            {
                              backgroundColor: item.isChecked
                                ? theme.colors.primary
                                : theme.colors.surfaceMuted,
                              borderColor: item.isChecked
                                ? theme.colors.primary
                                : theme.colors.borderStrong,
                            },
                          ]}
                        >
                          {item.isChecked ? (
                            <Check size={14} color={theme.colors.textInverse} strokeWidth={3} />
                          ) : null}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              theme.typography.bodyMedium,
                              {
                                color: item.isChecked
                                  ? theme.colors.textMuted
                                  : theme.colors.text,
                                textDecorationLine: item.isChecked ? 'line-through' : 'none',
                              },
                            ]}
                          >
                            {item.name}
                          </Text>
                        </View>
                        <Text
                          style={[
                            theme.typography.caption,
                            { color: theme.colors.textSecondary },
                          ]}
                        >
                          {item.quantityText}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => void handleDeleteItem(item.id)}
                        style={{ padding: 6 }}
                      >
                        <X size={15} color={theme.colors.textMuted} />
                      </Pressable>
                    </View>
                  ))}
                </Card>
              ))
            ) : (
              <Card>
                <Text
                  style={[
                    theme.typography.caption,
                    { color: theme.colors.textMuted, textAlign: 'center' },
                  ]}
                >
                  Ta lista jest pusta. Dodaj własny produkt lub wygeneruj zakupy z planu posiłków.
                </Text>
              </Card>
            )}
          </>
        ) : (
          <EmptyState
            icon={<ShoppingBag size={26} color={theme.colors.primary} />}
            title="Brak list zakupów"
            description="Wygeneruj inteligentną listę z dzisiejszego planu lub całego tygodnia. Możesz też dodać produkty ręcznie."
            actionLabel="Generuj listę z planu"
            onAction={() => setGenModalVisible(true)}
          />
        )}
      </ScrollView>

      <Modal
        visible={genModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setGenModalVisible(false)}
      >
        <View style={[styles.overlay, { backgroundColor: theme.colors.overlay }]}>
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: theme.colors.surface,
                borderTopLeftRadius: theme.radii.xl,
                borderTopRightRadius: theme.radii.xl,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[theme.typography.subtitle, { color: theme.colors.text }]}>
                Generuj listę zakupów
              </Text>
              <Pressable onPress={() => setGenModalVisible(false)}>
                <X size={22} color={theme.colors.textSecondary} />
              </Pressable>
            </View>

            <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
              Wybierz zakres dni od dzisiaj. Duplikaty składników zostaną zsumowane i pogrupowane
              według działów sklepu.
            </Text>

            <View style={styles.chipWrap}>
              {[1, 2, 3, 5, 7].map((d) => (
                <Chip
                  key={d}
                  label={d === 1 ? 'Dziś' : formatPolishDaysWord(d)}
                  selected={genDays === d}
                  onPress={() => setGenDays(d)}
                />
              ))}
            </View>

            <View style={styles.modalActions}>
              <Button
                label="Anuluj"
                variant="outline"
                onPress={() => setGenModalVisible(false)}
                disabled={generating}
                style={{ flex: 1 }}
              />
              <Button
                label="Utwórz listę"
                onPress={() => void handleGenerateFromPlan()}
                loading={generating}
                icon={<Sparkles size={15} color={theme.colors.textInverse} />}
                style={{ flex: 1.5 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={manualModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setManualModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.overlay, { backgroundColor: theme.colors.overlay }]}
        >
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: theme.colors.surface,
                borderTopLeftRadius: theme.radii.xl,
                borderTopRightRadius: theme.radii.xl,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[theme.typography.subtitle, { color: theme.colors.text }]}>
                Dodaj własny produkt
              </Text>
              <Pressable onPress={() => setManualModalVisible(false)}>
                <X size={22} color={theme.colors.textSecondary} />
              </Pressable>
            </View>

            <LabeledInput
              label="Nazwa produktu"
              value={manualName}
              onChangeText={setManualName}
              placeholder="Np. Kawa ziarnista"
            />
            <LabeledInput
              label="Ilość"
              value={manualQty}
              onChangeText={setManualQty}
              placeholder="Np. 500 g lub 2 szt."
            />
            <View style={{ gap: 6 }}>
              <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                Dział w sklepie
              </Text>
              <View style={styles.chipWrap}>
                {SHOPPING_CATEGORIES.map((cat) => (
                  <Chip
                    key={cat}
                    label={cat}
                    selected={manualCategory === cat}
                    onPress={() => setManualCategory(cat)}
                  />
                ))}
              </View>
            </View>

            <View style={styles.modalActions}>
              <Button
                label="Anuluj"
                variant="outline"
                onPress={() => setManualModalVisible(false)}
                style={{ flex: 1 }}
              />
              <Button
                label="Dodaj"
                onPress={() => void handleAddManualItem()}
                style={{ flex: 1.5 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
    gap: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  toastBox: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  listSummaryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 7,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: 7,
    borderRadius: 999,
  },
  listActions: {
    flexDirection: 'row',
    gap: 8,
  },
  categoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
  },
  itemPressArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    padding: 20,
    paddingBottom: 32,
    gap: 14,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
});
