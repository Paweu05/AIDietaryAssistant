import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  BookOpen,
  CalendarPlus,
  Check,
  Clock,
  Pencil,
  Plus,
  RefreshCw,
  ShoppingCart,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdjustmentsInfoModal } from '@/src/components/AdjustmentsInfoModal';
import {
  FoodLogModal,
  type FoodLogModalMode,
  type FoodLogSavePayload,
} from '@/src/components/FoodLogModal';
import { SwapMealModal } from '@/src/components/SwapMealModal';
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  LoadingCardSkeleton,
} from '@/src/components/ui';
import {
  DAY_SUGGESTION_CHIPS,
  getMealTypeLabel,
  getSnackTagLabel,
} from '@/src/constants/options';
import { useApp } from '@/src/context/AppContext';
import { useTheme } from '@/src/context/ThemeContext';
import {
  deleteAdjustment,
  getAdjustmentsByDate,
  getAdjustmentsInRange,
} from '@/src/db/repositories/adjustmentRepo';
import {
  addFoodLog,
  deleteFoodLog,
  getFoodLogsByDate,
  logPlannedMeal,
  unlogPlannedMeal,
  updateFoodLog,
} from '@/src/db/repositories/foodLogRepo';
import {
  getDatesWithPlans,
  getMealPlanDayWithMeals,
  saveMealPlanDay,
  updatePlannedMeal,
} from '@/src/db/repositories/mealPlanRepo';
import { createShoppingList } from '@/src/db/repositories/shoppingRepo';
import {
  aggregateShoppingList,
  generateMealPlan,
  swapMeal,
} from '@/src/services/gemini';
import {
  extractSourcedIngredientsFromPlans,
  syncShoppingListFromActivePlan,
} from '@/src/services/shoppingSync';
import type {
  DailyAdjustment,
  FoodLog,
  MealPlanDayWithMeals,
  PlannedMeal,
} from '@/src/types/models';
import {
  formatPolishDateCompact,
  formatPolishDateHeader,
  formatPolishDaysWord,
  formatPolishShortDay,
  formatPolishTime,
  formatSignedNumber,
  getDateRange,
  getTodayDateStr,
} from '@/src/utils/date';
import { computeEffectiveTargets } from '@/src/utils/nutrition';

function appendSuggestion(current: string, textToAdd: string): string {
  const trimmed = current.trim();
  if (!trimmed) return textToAdd;
  if (trimmed.toLowerCase().includes(textToAdd.toLowerCase())) return trimmed;
  return `${trimmed}\n${textToAdd}`;
}

export default function PlanScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { profile, dataVersion, bumpDataVersion } = useApp();

  const todayStr = getTodayDateStr();
  const weekDates = useMemo(() => getDateRange(todayStr, 7), [todayStr]);

  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [durationDays, setDurationDays] = useState<1 | 3 | 7>(1);
  const [daySuggestions, setDaySuggestions] = useState('');
  const [planDay, setPlanDay] = useState<MealPlanDayWithMeals | null>(null);
  const [manualLogs, setManualLogs] = useState<FoodLog[]>([]);
  const [dayAdjustments, setDayAdjustments] = useState<DailyAdjustment[]>([]);
  const [plannedDates, setPlannedDates] = useState<Set<string>>(new Set());
  const [adjustedDates, setAdjustedDates] = useState<Set<string>>(new Set());

  const [foodModalVisible, setFoodModalVisible] = useState(false);
  const [foodModalMode, setFoodModalMode] = useState<FoodLogModalMode>('manual');
  const [editingLog, setEditingLog] = useState<FoodLog | null>(null);

  const [refreshing, setRefreshing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generationStatusPl, setGenerationStatusPl] = useState('');
  const [creatingList, setCreatingList] = useState(false);
  const [toastPl, setToastPl] = useState<string | null>(null);

  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editSuggestionsDraft, setEditSuggestionsDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [swapTarget, setSwapTarget] = useState<PlannedMeal | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [swapErrorPl, setSwapErrorPl] = useState<string | null>(null);
  const [adjustmentsModalVisible, setAdjustmentsModalVisible] = useState(false);

  const showToast = useCallback((message: string) => {
    setToastPl(message);
    setTimeout(() => setToastPl((curr) => (curr === message ? null : curr)), 4000);
  }, []);

  const loadData = useCallback(async () => {
    const [loadedDay, loadedLogs, loadedAdj, datesWithPlans, rangeAdj] = await Promise.all([
      getMealPlanDayWithMeals(selectedDate),
      getFoodLogsByDate(selectedDate),
      getAdjustmentsByDate(selectedDate),
      getDatesWithPlans(weekDates),
      getAdjustmentsInRange(weekDates[0], weekDates[weekDates.length - 1]),
    ]);
    setPlanDay(loadedDay);
    setManualLogs(loadedLogs.filter((l) => l.plannedMealId === null));
    setDaySuggestions(loadedDay?.daySuggestions ?? '');
    setDayAdjustments(loadedAdj);
    setPlannedDates(datesWithPlans);
    setAdjustedDates(new Set(rangeAdj.map((a) => a.date)));
  }, [selectedDate, weekDates]);

  useEffect(() => {
    void loadData();
  }, [loadData, dataVersion]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  if (!profile) return null;

  const effectiveTargets = computeEffectiveTargets(profile, dayAdjustments);

  const handleGeneratePlan = async (options?: {
    dates?: string[];
    overrideSuggestions?: string;
    isEditModal?: boolean;
  }) => {
    const targetDates = options?.dates ?? getDateRange(selectedDate, durationDays);
    const activeSuggestion = (options?.overrideSuggestions ?? daySuggestions).trim();

    if (options?.isEditModal) {
      setSavingEdit(true);
    } else {
      setGenerating(true);
    }
    setGenerationStatusPl('Przygotowywanie celów i ograniczeń...');
    try {
      const rangeAdj = await getAdjustmentsInRange(
        targetDates[0],
        targetDates[targetDates.length - 1]
      );

      const daySpecs = targetDates.map((date, idx) => {
        const adjForDate = rangeAdj.filter((a) => a.date === date);
        const eff = computeEffectiveTargets(profile, adjForDate);
        return {
          date,
          targets: {
            kcal: eff.kcal,
            protein: eff.protein,
            carbs: eff.carbs,
            fat: eff.fat,
          },
          adjustmentNote:
            eff.kcalDelta !== 0
              ? `Aktywna korekta: ${formatSignedNumber(eff.kcalDelta, 'kcal')}`
              : undefined,
          // Apply context override to the selected day (index 0 in range)
          daySuggestions: idx === 0 && activeSuggestion ? activeSuggestion : undefined,
        };
      });

      const generated = await generateMealPlan({
        profile,
        days: daySpecs,
        onProgress: (msg) => setGenerationStatusPl(msg),
      });

      setGenerationStatusPl('Zapisywanie jadłospisu w lokalnej bazie...');
      for (let i = 0; i < generated.length; i += 1) {
        const dayPlan = generated[i];
        const spec = daySpecs[i];
        await saveMealPlanDay(
          {
            date: dayPlan.date,
            baseKcal: spec.targets.kcal,
            baseProtein: spec.targets.protein,
            baseCarbs: spec.targets.carbs,
            baseFat: spec.targets.fat,
            notes: dayPlan.notes,
            daySuggestions: spec.daySuggestions ?? '',
          },
          dayPlan.meals
        );
      }

      setGenerationStatusPl('Synchronizacja listy zakupów...');
      let syncNote = '';
      try {
        const synced = await syncShoppingListFromActivePlan(targetDates);
        if (synced) {
          syncNote = ` Lista zakupów zsynchronizowana (${synced.itemCount} poz.).`;
        }
      } catch {
        syncNote = '';
      }

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (options?.isEditModal) {
        setEditModalVisible(false);
      }
      await loadData();
      bumpDataVersion();
      showToast(
        (targetDates.length === 1
          ? `Zapisano jadłospis na ${formatPolishDateCompact(targetDates[0])}.`
          : `Zapisano jadłospis na ${formatPolishDaysWord(targetDates.length)}.`) + syncNote
      );
    } catch (err) {
      Alert.alert(
        'Nie udało się wygenerować planu',
        err instanceof Error ? err.message : 'Wystąpił nieoczekiwany błąd.'
      );
    } finally {
      setGenerating(false);
      setSavingEdit(false);
      setGenerationStatusPl('');
    }
  };

  const handleToggleMeal = async (meal: PlannedMeal) => {
    try {
      if (meal.isConsumed) {
        await unlogPlannedMeal(meal.id);
        showToast(`Cofnięto: ${meal.name}`);
      } else {
        await logPlannedMeal(meal, selectedDate);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showToast(`Zjedzone: ${meal.name}`);
      }
      await loadData();
      bumpDataVersion();
    } catch (err) {
      Alert.alert('Błąd', err instanceof Error ? err.message : 'Nie udało się zmienić statusu.');
    }
  };

  const handleConfirmSwap = async (preferenceHint: string) => {
    if (!swapTarget || !planDay) return;
    setSwapping(true);
    setSwapErrorPl(null);
    try {
      const otherMeals = planDay.meals.filter((m) => m.id !== swapTarget.id);
      const replacement = await swapMeal({
        profile,
        mealToReplace: swapTarget,
        otherMealsToday: otherMeals,
        preferenceHint,
      });
      await updatePlannedMeal(swapTarget.id, replacement);
      let syncNote = '';
      try {
        await syncShoppingListFromActivePlan([selectedDate]);
        syncNote = ' i zsynchronizowano zakupy';
      } catch {
        syncNote = '';
      }
      setSwapTarget(null);
      await loadData();
      bumpDataVersion();
      showToast(`Zamieniono na: ${replacement.name}${syncNote}.`);
    } catch (err) {
      setSwapErrorPl(
        err instanceof Error ? err.message : 'Nie udało się zamienić posiłku.'
      );
    } finally {
      setSwapping(false);
    }
  };

  const handleCreateShoppingForDay = async () => {
    if (!planDay || planDay.meals.length === 0) return;
    setCreatingList(true);
    try {
      const sourcedIngredients = extractSourcedIngredientsFromPlans([planDay]);
      const { items, usedAi } = await aggregateShoppingList({
        sourcedIngredients,
        contextLabel: `Plan na ${formatPolishDateCompact(selectedDate)}`,
      });
      await createShoppingList(
        `Zakupy: ${formatPolishDateCompact(selectedDate)}`,
        formatPolishDateCompact(selectedDate),
        items
      );
      bumpDataVersion();
      showToast(
        usedAi
          ? 'Utworzono listę zakupów pogrupowaną przez AI.'
          : 'Utworzono listę zakupów (tryb lokalny).'
      );
      router.push('/(tabs)/shopping');
    } catch (err) {
      Alert.alert('Błąd', err instanceof Error ? err.message : 'Nie udało się utworzyć listy.');
    } finally {
      setCreatingList(false);
    }
  };

  const handleDeleteAdjustment = async (id: number) => {
    await deleteAdjustment(id);
    await loadData();
    bumpDataVersion();
  };

  const handleSaveManualLog = async (payload: FoodLogSavePayload) => {
    if (foodModalMode === 'edit' && editingLog) {
      await updateFoodLog(editingLog.id, {
        name: payload.name,
        description: payload.description,
        kcal: payload.kcal,
        protein: payload.protein,
        carbs: payload.carbs,
        fat: payload.fat,
        mealType: payload.mealType,
      });
      setFoodModalVisible(false);
      setEditingLog(null);
      await loadData();
      bumpDataVersion();
      showToast('Zaktualizowano dodany posiłek.');
      return;
    }

    const created = await addFoodLog({
      date: selectedDate,
      source: payload.source,
      name: payload.name,
      description: payload.description,
      kcal: payload.kcal,
      protein: payload.protein,
      carbs: payload.carbs,
      fat: payload.fat,
      isOffPlan: true,
      mealType: payload.mealType,
    });
    setFoodModalVisible(false);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await loadData();
    bumpDataVersion();
    showToast(`Dodano posiłek: ${created.name}`);
  };

  const handleDeleteManualLog = (log: FoodLog) => {
    Alert.alert('Usuń wpis', `Czy na pewno chcesz usunąć „${log.name}”?`, [
      { text: 'Anuluj', style: 'cancel' },
      {
        text: 'Usuń',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            await deleteFoodLog(log.id);
            await loadData();
            bumpDataVersion();
            showToast('Usunięto wpis.');
          })();
        },
      },
    ]);
  };

  const dayTotals = useMemo(() => {
    const planTotals = planDay
      ? planDay.meals.reduce(
          (acc, m) => ({
            kcal: acc.kcal + m.kcal,
            protein: acc.protein + m.protein,
            carbs: acc.carbs + m.carbs,
            fat: acc.fat + m.fat,
          }),
          { kcal: 0, protein: 0, carbs: 0, fat: 0 }
        )
      : { kcal: 0, protein: 0, carbs: 0, fat: 0 };

    return manualLogs.reduce(
      (acc, l) => ({
        kcal: acc.kcal + l.kcal,
        protein: acc.protein + l.protein,
        carbs: acc.carbs + l.carbs,
        fat: acc.fat + l.fat,
      }),
      planTotals
    );
  }, [planDay, manualLogs]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View>
          <Text style={[theme.typography.title, { color: theme.colors.text }]}>
            Plan żywieniowy AI
          </Text>
          <Text style={[theme.typography.caption, { color: theme.colors.textMuted, marginTop: 2 }]}>
            Posiłki główne, przekąski, kontekst dnia i auto-sync zakupów
          </Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dayStrip}
        >
          {weekDates.map((dateStr) => {
            const info = formatPolishShortDay(dateStr);
            const isSelected = dateStr === selectedDate;
            const hasPlan = plannedDates.has(dateStr);
            const hasAdj = adjustedDates.has(dateStr);
            return (
              <Pressable
                key={dateStr}
                onPress={() => setSelectedDate(dateStr)}
                style={[
                  styles.dayPill,
                  {
                    backgroundColor: isSelected ? theme.colors.primary : theme.colors.surface,
                    borderColor: isSelected ? theme.colors.primary : theme.colors.border,
                    borderRadius: theme.radii.md,
                  },
                ]}
              >
                <Text
                  style={[
                    theme.typography.micro,
                    { color: isSelected ? theme.colors.textInverse : theme.colors.textMuted },
                  ]}
                >
                  {info.weekday}
                </Text>
                <Text
                  style={[
                    theme.typography.subtitle,
                    { color: isSelected ? theme.colors.textInverse : theme.colors.text },
                  ]}
                >
                  {info.dayNumber}
                </Text>
                <View style={styles.dotsRow}>
                  {hasPlan ? (
                    <View
                      style={[
                        styles.dot,
                        {
                          backgroundColor: isSelected
                            ? theme.colors.textInverse
                            : theme.colors.primary,
                        },
                      ]}
                    />
                  ) : null}
                  {hasAdj ? (
                    <View
                      style={[
                        styles.dot,
                        {
                          backgroundColor: isSelected
                            ? theme.colors.warningSoft
                            : theme.colors.warning,
                        },
                      ]}
                    />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        <Card style={{ gap: 12 }}>
          <View style={styles.generatorHeader}>
            <View style={{ flex: 1 }}>
              <Text style={[theme.typography.bodyStrong, { color: theme.colors.text }]}>
                {formatPolishDateHeader(selectedDate)}
              </Text>
              <Text style={[theme.typography.caption, { color: theme.colors.textSecondary, marginTop: 2 }]}>
                {`Cel: ${effectiveTargets.kcal} kcal  •  B:${effectiveTargets.protein} g  W:${effectiveTargets.carbs} g  T:${effectiveTargets.fat} g`}
              </Text>
            </View>
            {profile.includeSnacks ? (
              <Badge tone="warning" label={`+${profile.snacksPerDay} przek.`} />
            ) : null}
          </View>

          {effectiveTargets.kcalDelta !== 0 ? (
            <Pressable onPress={() => setAdjustmentsModalVisible(true)}>
              <Badge
                tone={effectiveTargets.kcalDelta < 0 ? 'warning' : 'info'}
                label={`Aktywna korekta: ${formatSignedNumber(effectiveTargets.kcalDelta, 'kcal')} (dotknij, aby podejrzeć)`}
              />
            </Pressable>
          ) : null}

          <View style={{ gap: 6 }}>
            <View style={styles.suggestionsLabelRow}>
              <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                Sugestie do planu / kontekst dnia
              </Text>
              {daySuggestions.trim().length > 0 ? (
                <Pressable onPress={() => setDaySuggestions('')}>
                  <Text style={[theme.typography.micro, { color: theme.colors.danger }]}>
                    Wyczyść
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <TextInput
              value={daySuggestions}
              onChangeText={setDaySuggestions}
              placeholder="Np. wieczorem fast food; w ciągu dnia brak czasu na gotowanie..."
              placeholderTextColor={theme.colors.textMuted}
              multiline
              numberOfLines={2}
              textAlignVertical="top"
              style={[
                styles.suggestionsInput,
                {
                  backgroundColor: theme.colors.surfaceMuted,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                  color: theme.colors.text,
                },
              ]}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {DAY_SUGGESTION_CHIPS.map((chip) => (
                <Chip
                  key={chip.label}
                  label={chip.label}
                  selected={daySuggestions.toLowerCase().includes(chip.text.toLowerCase())}
                  onPress={() => setDaySuggestions((prev) => appendSuggestion(prev, chip.text))}
                />
              ))}
            </ScrollView>
          </View>

          <View style={styles.durationRow}>
            {([1, 3, 7] as const).map((d) => (
              <Chip
                key={d}
                label={formatPolishDaysWord(d)}
                selected={durationDays === d}
                onPress={() => setDurationDays(d)}
                style={{ flex: 1, alignItems: 'center' }}
              />
            ))}
          </View>

          <Button
            label={
              durationDays === 1
                ? 'Generuj plan AI na ten dzień'
                : `Generuj plan AI (${formatPolishDaysWord(durationDays)})`
            }
            onPress={() => void handleGeneratePlan()}
            loading={generating}
            icon={<Sparkles size={16} color={theme.colors.textInverse} />}
          />

          {generating && generationStatusPl ? (
            <View style={styles.progressBanner}>
              <ActivityIndicator size="small" color={theme.colors.primary} />
              <Text style={[theme.typography.caption, { color: theme.colors.primary, flex: 1 }]}>
                {generationStatusPl}
              </Text>
            </View>
          ) : null}
        </Card>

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

        {generating && !planDay ? (
          <View style={{ gap: 10 }}>
            <LoadingCardSkeleton />
            <LoadingCardSkeleton />
            <LoadingCardSkeleton />
          </View>
        ) : planDay && planDay.meals.length > 0 ? (
          <View style={{ gap: 12 }}>
            {planDay.daySuggestions ? (
              <View
                style={[
                  styles.activeContextBox,
                  {
                    backgroundColor: theme.colors.infoSoft,
                    borderRadius: theme.radii.md,
                  },
                ]}
              >
                <Text style={[theme.typography.micro, { color: theme.colors.info }]}>
                  Kontekst zastosowany dla tego dnia:
                </Text>
                <Text style={[theme.typography.caption, { color: theme.colors.text, marginTop: 2 }]}>
                  {planDay.daySuggestions}
                </Text>
              </View>
            ) : null}

            <View style={styles.summaryStrip}>
              <View style={{ flex: 1 }}>
                <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                  {`Suma planu: ${dayTotals.kcal} kcal (B:${dayTotals.protein} W:${dayTotals.carbs} T:${dayTotals.fat})`}
                </Text>
                {planDay.notes ? (
                  <Text
                    style={[
                      theme.typography.micro,
                      { color: theme.colors.textMuted, marginTop: 3 },
                    ]}
                  >
                    {planDay.notes}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.planTopActions}>
              <Button
                label="Edytuj plan z sugestią"
                size="sm"
                variant="outline"
                onPress={() => {
                  setEditSuggestionsDraft(planDay.daySuggestions || daySuggestions);
                  setEditModalVisible(true);
                }}
                icon={<Pencil size={14} color={theme.colors.text} />}
                style={{ flex: 1.4 }}
              />
              <Button
                label="Lista zakupów"
                size="sm"
                variant="secondary"
                loading={creatingList}
                onPress={() => void handleCreateShoppingForDay()}
                icon={<ShoppingCart size={14} color={theme.colors.primaryText} />}
                style={{ flex: 1 }}
              />
            </View>

            <Button
              label="+ Dodaj posiłek"
              size="sm"
              variant="ghost"
              onPress={() => {
                setEditingLog(null);
                setFoodModalMode('manual');
                setFoodModalVisible(true);
              }}
              icon={<Plus size={14} color={theme.colors.primary} />}
              style={{ alignSelf: 'flex-start' }}
            />

            {planDay.meals.map((meal) => (
              <Card key={meal.id} style={styles.mealCard}>
                <View style={styles.mealHeader}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={styles.mealMetaRow}>
                      <Badge tone="primary" label={meal.scheduledTime} />
                      <Badge tone="info" label={getMealTypeLabel(meal.mealType)} />
                      {meal.mealType === 'snack' || meal.mealType === 'afternoon_snack'
                        ? meal.snackTags.map((tag) => (
                            <Badge key={tag} tone="warning" label={getSnackTagLabel(tag)} />
                          ))
                        : null}
                      <View style={styles.prepTimeWrap}>
                        <Clock size={12} color={theme.colors.textMuted} />
                        <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                          {`${meal.prepTimeMin} min`}
                        </Text>
                      </View>
                      {meal.isConsumed ? (
                        <Badge
                          tone="primary"
                          icon={<Check size={12} color={theme.colors.primaryText} />}
                          label="Zjedzone"
                        />
                      ) : null}
                    </View>
                    <Text style={[theme.typography.subtitle, { color: theme.colors.text }]}>
                      {meal.name}
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.macroLine,
                    { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radii.md },
                  ]}
                >
                  <Text style={[theme.typography.caption, { color: theme.colors.kcal, fontWeight: '700' }]}>
                    {`${meal.kcal} kcal`}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.protein, fontWeight: '700' }]}>
                    {`B: ${meal.protein} g`}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.carbs, fontWeight: '700' }]}>
                    {`W: ${meal.carbs} g`}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.fat, fontWeight: '700' }]}>
                    {`T: ${meal.fat} g`}
                  </Text>
                </View>

                {meal.equipmentUsed.length > 0 ? (
                  <View style={styles.equipmentWrap}>
                    {meal.equipmentUsed.map((eq, idx) => (
                      <Badge key={`${eq}-${idx}`} tone="neutral" label={eq} />
                    ))}
                  </View>
                ) : null}

                <View style={styles.cardActions}>
                  <Button
                    label={meal.isConsumed ? 'Zjedzono' : 'Zjedzone'}
                    size="sm"
                    variant={meal.isConsumed ? 'secondary' : 'primary'}
                    onPress={() => void handleToggleMeal(meal)}
                    icon={
                      <Check
                        size={14}
                        color={meal.isConsumed ? theme.colors.primaryText : theme.colors.textInverse}
                      />
                    }
                    style={{ flex: 1 }}
                  />
                  <Button
                    label="Zamień"
                    size="sm"
                    variant="outline"
                    onPress={() => {
                      setSwapErrorPl(null);
                      setSwapTarget(meal);
                    }}
                    disabled={meal.isConsumed}
                    icon={<RefreshCw size={14} color={theme.colors.text} />}
                    style={{ flex: 1 }}
                  />
                  <Button
                    label="Przepis"
                    size="sm"
                    variant="outline"
                    onPress={() =>
                      router.push({
                        pathname: '/recipe/[mealId]',
                        params: { mealId: String(meal.id) },
                      })
                    }
                    icon={<BookOpen size={14} color={theme.colors.text} />}
                    style={{ flex: 1 }}
                  />
                </View>
              </Card>
            ))}

            {manualLogs.map((log) => (
              <Card key={`manual-${log.id}`} style={styles.mealCard}>
                <View style={styles.mealHeader}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={styles.mealMetaRow}>
                      <Badge tone="primary" label={formatPolishTime(log.loggedAt)} />
                      {log.mealType ? (
                        <Badge tone="info" label={getMealTypeLabel(log.mealType)} />
                      ) : null}
                      <Badge tone="warning" label="Dodany poza planem" />
                    </View>
                    <Text style={[theme.typography.subtitle, { color: theme.colors.text }]}>
                      {log.name}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Pressable
                      onPress={() => {
                        setEditingLog(log);
                        setFoodModalMode('edit');
                        setFoodModalVisible(true);
                      }}
                      style={[styles.iconActionBtn, { backgroundColor: theme.colors.surfaceMuted }]}
                    >
                      <Pencil size={15} color={theme.colors.textSecondary} />
                    </Pressable>
                    <Pressable
                      onPress={() => handleDeleteManualLog(log)}
                      style={[styles.iconActionBtn, { backgroundColor: theme.colors.dangerSoft }]}
                    >
                      <Trash2 size={15} color={theme.colors.danger} />
                    </Pressable>
                  </View>
                </View>

                <View
                  style={[
                    styles.macroLine,
                    { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radii.md },
                  ]}
                >
                  <Text style={[theme.typography.caption, { color: theme.colors.kcal, fontWeight: '700' }]}>
                    {`${log.kcal} kcal`}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.protein, fontWeight: '700' }]}>
                    {`B: ${log.protein} g`}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.carbs, fontWeight: '700' }]}>
                    {`W: ${log.carbs} g`}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.fat, fontWeight: '700' }]}>
                    {`T: ${log.fat} g`}
                  </Text>
                </View>
              </Card>
            ))}
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            {manualLogs.map((log) => (
              <Card key={`manual-${log.id}`} style={styles.mealCard}>
                <View style={styles.mealHeader}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={styles.mealMetaRow}>
                      <Badge tone="primary" label={formatPolishTime(log.loggedAt)} />
                      {log.mealType ? (
                        <Badge tone="info" label={getMealTypeLabel(log.mealType)} />
                      ) : null}
                      <Badge tone="warning" label="Dodany poza planem" />
                    </View>
                    <Text style={[theme.typography.subtitle, { color: theme.colors.text }]}>
                      {log.name}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Pressable
                      onPress={() => {
                        setEditingLog(log);
                        setFoodModalMode('edit');
                        setFoodModalVisible(true);
                      }}
                      style={[styles.iconActionBtn, { backgroundColor: theme.colors.surfaceMuted }]}
                    >
                      <Pencil size={15} color={theme.colors.textSecondary} />
                    </Pressable>
                    <Pressable
                      onPress={() => handleDeleteManualLog(log)}
                      style={[styles.iconActionBtn, { backgroundColor: theme.colors.dangerSoft }]}
                    >
                      <Trash2 size={15} color={theme.colors.danger} />
                    </Pressable>
                  </View>
                </View>
                <View
                  style={[
                    styles.macroLine,
                    { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radii.md },
                  ]}
                >
                  <Text style={[theme.typography.caption, { color: theme.colors.kcal, fontWeight: '700' }]}>
                    {`${log.kcal} kcal`}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.protein, fontWeight: '700' }]}>
                    {`B: ${log.protein} g`}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.carbs, fontWeight: '700' }]}>
                    {`W: ${log.carbs} g`}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.fat, fontWeight: '700' }]}>
                    {`T: ${log.fat} g`}
                  </Text>
                </View>
              </Card>
            ))}
            <EmptyState
              icon={<CalendarPlus size={26} color={theme.colors.primary} />}
              title="Brak planu na ten dzień"
              description={`Kliknij „Generuj plan AI”, aby stworzyć jadłospis na ${formatPolishDateCompact(
                selectedDate
              )} (z przekąskami i automatyczną listą zakupów).`}
              actionLabel="+ Dodaj posiłek"
              onAction={() => {
                setEditingLog(null);
                setFoodModalMode('manual');
                setFoodModalVisible(true);
              }}
            />
          </View>
        )}
      </ScrollView>

      <Modal
        visible={editModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setEditModalVisible(false)}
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
              <View style={{ flex: 1 }}>
                <Text style={[theme.typography.subtitle, { color: theme.colors.text }]}>
                  Edytuj plan z sugestią
                </Text>
                <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                  {formatPolishDateHeader(selectedDate)}
                </Text>
              </View>
              <Pressable
                onPress={() => setEditModalVisible(false)}
                disabled={savingEdit}
                style={{ padding: 4 }}
              >
                <X size={22} color={theme.colors.textSecondary} />
              </Pressable>
            </View>

            <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
              Wpisz zmianę jako twarde ograniczenie dnia — np. konkretny produkt na śniadanie albo
              wyjście do restauracji. Reszta dnia i lista zakupów przeliczą się automatycznie.
            </Text>

            <TextInput
              value={editSuggestionsDraft}
              onChangeText={setEditSuggestionsDraft}
              placeholder="Np. wieczorem fast food; obiad w restauracji..."
              placeholderTextColor={theme.colors.textMuted}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              editable={!savingEdit}
              style={[
                styles.modalTextArea,
                {
                  backgroundColor: theme.colors.surfaceMuted,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                  color: theme.colors.text,
                },
              ]}
            />

            <View style={styles.chipWrap}>
              {DAY_SUGGESTION_CHIPS.map((chip) => (
                <Chip
                  key={chip.label}
                  label={chip.label}
                  selected={editSuggestionsDraft.toLowerCase().includes(chip.text.toLowerCase())}
                  onPress={() =>
                    setEditSuggestionsDraft((prev) => appendSuggestion(prev, chip.text))
                  }
                />
              ))}
            </View>

            <View style={styles.modalActions}>
              <Button
                label="Anuluj"
                variant="outline"
                onPress={() => setEditModalVisible(false)}
                disabled={savingEdit}
                style={{ flex: 1 }}
              />
              <Button
                label="Przelicz dzień AI"
                onPress={() =>
                  void handleGeneratePlan({
                    dates: [selectedDate],
                    overrideSuggestions: editSuggestionsDraft,
                    isEditModal: true,
                  })
                }
                loading={savingEdit}
                icon={<Sparkles size={15} color={theme.colors.textInverse} />}
                style={{ flex: 1.6 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <SwapMealModal
        visible={Boolean(swapTarget)}
        meal={swapTarget}
        loading={swapping}
        errorPl={swapErrorPl}
        onClose={() => {
          setSwapTarget(null);
          setSwapErrorPl(null);
        }}
        onConfirmSwap={(hint) => void handleConfirmSwap(hint)}
      />

      <AdjustmentsInfoModal
        visible={adjustmentsModalVisible}
        date={selectedDate}
        adjustments={dayAdjustments}
        onClose={() => setAdjustmentsModalVisible(false)}
        onDelete={(id) => void handleDeleteAdjustment(id)}
      />

      <FoodLogModal
        visible={foodModalVisible}
        mode={foodModalMode}
        editingLog={editingLog}
        profile={profile}
        onClose={() => {
          setFoodModalVisible(false);
          setEditingLog(null);
        }}
        onSave={handleSaveManualLog}
      />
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
  dayStrip: {
    gap: 8,
    paddingVertical: 2,
  },
  dayPill: {
    width: 56,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
    gap: 2,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 4,
    height: 6,
    alignItems: 'center',
    marginTop: 2,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 99,
  },
  generatorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  suggestionsLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  suggestionsInput: {
    borderWidth: 1,
    padding: 11,
    minHeight: 62,
    fontSize: 14,
  },
  durationRow: {
    flexDirection: 'row',
    gap: 8,
  },
  progressBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 4,
  },
  toastBox: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  activeContextBox: {
    padding: 12,
  },
  summaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 2,
  },
  planTopActions: {
    flexDirection: 'row',
    gap: 8,
  },
  mealCard: {
    gap: 12,
  },
  mealHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  mealMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  prepTimeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  macroLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  equipmentWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  cardActions: {
    flexDirection: 'row',
    gap: 8,
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    padding: 20,
    paddingBottom: 32,
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTextArea: {
    borderWidth: 1,
    padding: 12,
    minHeight: 88,
    fontSize: 15,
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
  iconActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
