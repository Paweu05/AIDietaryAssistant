import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  BookOpen,
  CalendarPlus,
  Check,
  Clock,
  RefreshCw,
  ShoppingCart,
  Sparkles,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdjustmentsInfoModal } from '@/src/components/AdjustmentsInfoModal';
import { SwapMealModal } from '@/src/components/SwapMealModal';
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  LoadingCardSkeleton,
} from '@/src/components/ui';
import { useApp } from '@/src/context/AppContext';
import { useTheme } from '@/src/context/ThemeContext';
import {
  deleteAdjustment,
  getAdjustmentsByDate,
  getAdjustmentsInRange,
} from '@/src/db/repositories/adjustmentRepo';
import { logPlannedMeal, unlogPlannedMeal } from '@/src/db/repositories/foodLogRepo';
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
import type {
  DailyAdjustment,
  IngredientItem,
  MealPlanDayWithMeals,
  PlannedMeal,
} from '@/src/types/models';
import {
  formatPolishDateCompact,
  formatPolishDateHeader,
  formatPolishDaysWord,
  formatPolishShortDay,
  formatSignedNumber,
  getDateRange,
  getTodayDateStr,
} from '@/src/utils/date';
import { computeEffectiveTargets } from '@/src/utils/nutrition';

export default function PlanScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { profile, dataVersion, bumpDataVersion } = useApp();

  const todayStr = getTodayDateStr();
  const weekDates = useMemo(() => getDateRange(todayStr, 7), [todayStr]);

  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [durationDays, setDurationDays] = useState<1 | 3 | 7>(1);
  const [planDay, setPlanDay] = useState<MealPlanDayWithMeals | null>(null);
  const [dayAdjustments, setDayAdjustments] = useState<DailyAdjustment[]>([]);
  const [plannedDates, setPlannedDates] = useState<Set<string>>(new Set());
  const [adjustedDates, setAdjustedDates] = useState<Set<string>>(new Set());

  const [refreshing, setRefreshing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generationStatusPl, setGenerationStatusPl] = useState('');
  const [creatingList, setCreatingList] = useState(false);
  const [toastPl, setToastPl] = useState<string | null>(null);

  const [swapTarget, setSwapTarget] = useState<PlannedMeal | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [swapErrorPl, setSwapErrorPl] = useState<string | null>(null);
  const [adjustmentsModalVisible, setAdjustmentsModalVisible] = useState(false);

  const showToast = useCallback((message: string) => {
    setToastPl(message);
    setTimeout(() => setToastPl((curr) => (curr === message ? null : curr)), 3500);
  }, []);

  const loadData = useCallback(async () => {
    const [loadedDay, loadedAdj, datesWithPlans, rangeAdj] = await Promise.all([
      getMealPlanDayWithMeals(selectedDate),
      getAdjustmentsByDate(selectedDate),
      getDatesWithPlans(weekDates),
      getAdjustmentsInRange(weekDates[0], weekDates[weekDates.length - 1]),
    ]);
    setPlanDay(loadedDay);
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

  const handleGeneratePlan = async () => {
    const targetDates = getDateRange(selectedDate, durationDays);
    setGenerating(true);
    setGenerationStatusPl('Przygotowywanie celów i ograniczeń...');
    try {
      const rangeAdj = await getAdjustmentsInRange(
        targetDates[0],
        targetDates[targetDates.length - 1]
      );

      const daySpecs = targetDates.map((date) => {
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
          },
          dayPlan.meals
        );
      }

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await loadData();
      bumpDataVersion();
      showToast(
        durationDays === 1
          ? `Wygenerowano jadłospis na ${formatPolishDateCompact(selectedDate)}.`
          : `Wygenerowano jadłospis na ${formatPolishDaysWord(durationDays)}.`
      );
    } catch (err) {
      Alert.alert(
        'Nie udało się wygenerować planu',
        err instanceof Error ? err.message : 'Wystąpił nieoczekiwany błąd.'
      );
    } finally {
      setGenerating(false);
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
      setSwapTarget(null);
      await loadData();
      bumpDataVersion();
      showToast(`Zamieniono na: ${replacement.name}`);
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
      const allIngredients: IngredientItem[] = planDay.meals.flatMap((m) => m.ingredients);
      const { items, usedAi } = await aggregateShoppingList({
        ingredients: allIngredients,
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

  const dayTotals = useMemo(() => {
    if (!planDay) return { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    return planDay.meals.reduce(
      (acc, m) => ({
        kcal: acc.kcal + m.kcal,
        protein: acc.protein + m.protein,
        carbs: acc.carbs + m.carbs,
        fat: acc.fat + m.fat,
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 }
    );
  }, [planDay]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View>
          <Text style={[theme.typography.title, { color: theme.colors.text }]}>
            Plan żywieniowy AI
          </Text>
          <Text style={[theme.typography.caption, { color: theme.colors.textMuted, marginTop: 2 }]}>
            Dopasowany do Twoich makro, alergii, budżetu i sprzętu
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
          </View>

          {effectiveTargets.kcalDelta !== 0 ? (
            <Pressable onPress={() => setAdjustmentsModalVisible(true)}>
              <Badge
                tone={effectiveTargets.kcalDelta < 0 ? 'warning' : 'info'}
                label={`Aktywna korekta: ${formatSignedNumber(effectiveTargets.kcalDelta, 'kcal')} (dotknij, aby podejrzeć)`}
              />
            </Pressable>
          ) : null}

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
              <Button
                label="Zakupy"
                size="sm"
                variant="secondary"
                loading={creatingList}
                onPress={() => void handleCreateShoppingForDay()}
                icon={<ShoppingCart size={14} color={theme.colors.primaryText} />}
              />
            </View>

            {planDay.meals.map((meal) => (
              <Card key={meal.id} style={styles.mealCard}>
                <View style={styles.mealHeader}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={styles.mealMetaRow}>
                      <Badge tone="primary" label={meal.scheduledTime} />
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
          </View>
        ) : (
          <EmptyState
            icon={<CalendarPlus size={26} color={theme.colors.primary} />}
            title="Brak planu na ten dzień"
            description={`Kliknij „Generuj plan AI”, aby stworzyć ${profile.mealCount} dopasowane posiłki na ${formatPolishDateCompact(
              selectedDate
            )} (lub od razu na 3 / 7 dni).`}
          />
        )}
      </ScrollView>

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
  summaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 2,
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
    gap: 8,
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
});
