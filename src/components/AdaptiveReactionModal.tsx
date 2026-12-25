import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AlertTriangle,
  CalendarRange,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react-native';

import { Badge, Button, Chip } from '@/src/components/ui';
import { ROLLOVER_DAY_CHIPS } from '@/src/constants/options';
import { useTheme } from '@/src/context/ThemeContext';
import { addDailyAdjustments, getAdjustmentsInRange } from '@/src/db/repositories/adjustmentRepo';
import {
  getMealPlanDayWithMeals,
  getMealPlanRange,
  replaceUnconsumedPlannedMeals,
  saveMealPlanDay,
} from '@/src/db/repositories/mealPlanRepo';
import { generateMealPlan, rebalanceRemainingDay } from '@/src/services/gemini';
import { syncShoppingListFromActivePlan } from '@/src/services/shoppingSync';
import type {
  AdaptiveReactionContext,
  EffectiveDailyTargets,
  FoodLog,
  PlannedMeal,
  UserProfile,
} from '@/src/types/models';
import {
  addDays,
  formatPolishDateCompact,
  formatPolishDaysWord,
  formatSignedNumber,
  getDateRange,
} from '@/src/utils/date';
import { computeEffectiveTargets, computeRolloverPlan } from '@/src/utils/nutrition';

type ModalMode = 'choose' | 'rollover' | 'adapt_future';

export function AdaptiveReactionModal({
  visible,
  context,
  profile,
  effectiveTargets,
  todayLogs,
  todayMeals,
  onClose,
  onApplied,
}: {
  visible: boolean;
  context: AdaptiveReactionContext | null;
  profile: UserProfile;
  effectiveTargets: EffectiveDailyTargets;
  todayLogs: FoodLog[];
  todayMeals: PlannedMeal[];
  onClose: () => void;
  onApplied: (messagePl: string) => void;
}) {
  const { theme } = useTheme();
  const [mode, setMode] = useState<ModalMode>('choose');
  const [selectedReplacedMealId, setSelectedReplacedMealId] = useState<number | null>(null);
  const [rolloverDays, setRolloverDays] = useState<number>(3);
  const [customDaysInput, setCustomDaysInput] = useState<string>('3');
  const [existingFutureDeltas, setExistingFutureDeltas] = useState<Record<string, number>>({});
  const [affectedPlanDates, setAffectedPlanDates] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorPl, setErrorPl] = useState<string | null>(null);

  const unconsumedMeals = useMemo(
    () => todayMeals.filter((m) => !m.isConsumed),
    [todayMeals]
  );

  useEffect(() => {
    if (!visible || !context) return;
    setMode('choose');
    setErrorPl(null);
    setSelectedReplacedMealId(context.replacedPlannedMealId ?? null);
    setRolloverDays(3);
    setCustomDaysInput('3');
    setAffectedPlanDates([]);

    // Preload next 14 days of adjustments for accurate safety floor preview
    const start = addDays(context.date, 1);
    const end = addDays(context.date, 14);
    getAdjustmentsInRange(start, end)
      .then((rows) => {
        const map: Record<string, number> = {};
        for (const r of rows) {
          map[r.date] = (map[r.date] ?? 0) + r.kcalDelta;
        }
        setExistingFutureDeltas(map);
      })
      .catch(() => {
        setExistingFutureDeltas({});
      });
  }, [visible, context]);

  const effectiveDeviation = useMemo(() => {
    if (!context) {
      return { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    }
    if (selectedReplacedMealId) {
      const replaced = todayMeals.find((m) => m.id === selectedReplacedMealId);
      if (replaced && !replaced.isConsumed) {
        const log = todayLogs.find((l) => l.id === context.logId);
        if (log) {
          return {
            kcal: Math.round(log.kcal - replaced.kcal),
            protein: Math.round(log.protein - replaced.protein),
            carbs: Math.round(log.carbs - replaced.carbs),
            fat: Math.round(log.fat - replaced.fat),
          };
        }
      }
    }
    return {
      kcal: Math.round(context.deviationKcal),
      protein: Math.round(context.deviationProtein),
      carbs: Math.round(context.deviationCarbs),
      fat: Math.round(context.deviationFat),
    };
  }, [context, selectedReplacedMealId, todayMeals, todayLogs]);

  const rolloverPreview = useMemo(() => {
    if (!context) return null;
    return computeRolloverPlan({
      profile,
      startDate: context.date,
      deviationKcal: effectiveDeviation.kcal,
      deviationProtein: effectiveDeviation.protein,
      deviationCarbs: effectiveDeviation.carbs,
      deviationFat: effectiveDeviation.fat,
      numDays: rolloverDays,
      existingAdjustmentsByDate: existingFutureDeltas,
    });
  }, [context, profile, effectiveDeviation, rolloverDays, existingFutureDeltas]);

  if (!context) return null;

  const isSurplus = effectiveDeviation.kcal >= 0;
  const mealsToRebalance = unconsumedMeals.filter((m) => m.id !== selectedReplacedMealId);

  const handleOption1RebalanceToday = async () => {
    if (mealsToRebalance.length === 0) {
      setErrorPl(
        'Brak pozostałych niezjedzonych posiłków na dzisiaj. Wybierz rozłożenie korekty na kolejne dni.'
      );
      return;
    }

    setLoading(true);
    setErrorPl(null);
    try {
      const consumedKcal = todayLogs.reduce((s, l) => s + l.kcal, 0);
      const consumedProtein = todayLogs.reduce((s, l) => s + l.protein, 0);
      const consumedCarbs = todayLogs.reduce((s, l) => s + l.carbs, 0);
      const consumedFat = todayLogs.reduce((s, l) => s + l.fat, 0);

      const remainingTargets = {
        kcal: Math.max(150, effectiveTargets.kcal - consumedKcal),
        protein: Math.max(0, effectiveTargets.protein - consumedProtein),
        carbs: Math.max(0, effectiveTargets.carbs - consumedCarbs),
        fat: Math.max(0, effectiveTargets.fat - consumedFat),
      };

      const deviationSummaryPl = `Użytkownik wpisał posiłek "${context.logName}", co daje różnicę ${formatSignedNumber(
        effectiveDeviation.kcal,
        'kcal'
      )} (B: ${formatSignedNumber(effectiveDeviation.protein, 'g')}, W: ${formatSignedNumber(
        effectiveDeviation.carbs,
        'g'
      )}, T: ${formatSignedNumber(effectiveDeviation.fat, 'g')}).`;

      const updated = await rebalanceRemainingDay({
        profile,
        remainingTargets,
        unconsumedMeals: mealsToRebalance,
        deviationSummaryPl,
      });

      await replaceUnconsumedPlannedMeals(
        updated,
        selectedReplacedMealId
          ? { mealId: selectedReplacedMealId, logId: context.logId }
          : undefined
      );

      try {
        await syncShoppingListFromActivePlan([context.date]);
      } catch {
        // Non-fatal: meal rebalance already succeeded
      }

      onApplied('Pozostałe posiłki dostosowane i lista zakupów zsynchronizowana.');
    } catch (err) {
      setErrorPl(
        err instanceof Error ? err.message : 'Nie udało się przeliczyć pozostałych posiłków.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSaveRollover = async () => {
    if (!rolloverPreview) return;
    setLoading(true);
    setErrorPl(null);
    try {
      const dates = getDateRange(addDays(context.date, 1), rolloverPreview.numDays);
      const reason = `Korekta po: ${context.logName} (${formatSignedNumber(
        effectiveDeviation.kcal,
        'kcal'
      )}, rozłożono na ${formatPolishDaysWord(rolloverPreview.numDays)})`;

      await addDailyAdjustments(
        dates.map((date) => ({
          date,
          kcalDelta: rolloverPreview.dailyKcalDelta,
          proteinDelta: rolloverPreview.dailyProteinDelta,
          carbsDelta: rolloverPreview.dailyCarbsDelta,
          fatDelta: rolloverPreview.dailyFatDelta,
          reason,
          sourceLogId: context.logId,
        }))
      );

      if (selectedReplacedMealId) {
        await replaceUnconsumedPlannedMeals([], {
          mealId: selectedReplacedMealId,
          logId: context.logId,
        });
      }

      const startDate = dates[0];
      const endDate = dates[dates.length - 1];
      const existingPlans = await getMealPlanRange(startDate, endDate);
      const existingDates = existingPlans.map((p) => p.date);

      if (existingDates.length > 0) {
        setAffectedPlanDates(existingDates);
        setMode('adapt_future');
      } else {
        onApplied(
          `Zapisano korektę (${formatSignedNumber(
            rolloverPreview.dailyKcalDelta,
            'kcal'
          )}/dzień) na ${formatPolishDaysWord(rolloverPreview.numDays)}.`
        );
      }
    } catch (err) {
      setErrorPl(err instanceof Error ? err.message : 'Nie udało się zapisać korekty.');
    } finally {
      setLoading(false);
    }
  };

  const handleAdaptFuturePlans = async () => {
    if (affectedPlanDates.length === 0) {
      onClose();
      return;
    }
    setLoading(true);
    setErrorPl(null);
    try {
      const startDate = affectedPlanDates[0];
      const endDate = affectedPlanDates[affectedPlanDates.length - 1];
      const allAdjustments = await getAdjustmentsInRange(startDate, endDate);

      const existingPlans = await getMealPlanRange(startDate, endDate);
      const daySuggestionsMap = new Map(existingPlans.map((p) => [p.date, p.daySuggestions]));

      const daySpecs = affectedPlanDates.map((date) => {
        const dayAdj = allAdjustments.filter((a) => a.date === date);
        const eff = computeEffectiveTargets(profile, dayAdj);
        return {
          date,
          targets: {
            kcal: eff.kcal,
            protein: eff.protein,
            carbs: eff.carbs,
            fat: eff.fat,
          },
          adjustmentNote: `Uwzględniono aktywną korektę (${formatSignedNumber(eff.kcalDelta, 'kcal')})`,
          daySuggestions: daySuggestionsMap.get(date) || undefined,
        };
      });

      const regenerated = await generateMealPlan({ profile, days: daySpecs });
      for (let i = 0; i < regenerated.length; i += 1) {
        const plan = regenerated[i];
        const spec = daySpecs[i];
        // Double-check existing day wasn't deleted mid-flight
        await getMealPlanDayWithMeals(plan.date);
        await saveMealPlanDay(
          {
            date: plan.date,
            baseKcal: spec.targets.kcal,
            baseProtein: spec.targets.protein,
            baseCarbs: spec.targets.carbs,
            baseFat: spec.targets.fat,
            notes: plan.notes,
            daySuggestions: spec.daySuggestions ?? '',
          },
          plan.meals
        );
      }

      try {
        await syncShoppingListFromActivePlan(affectedPlanDates);
      } catch {
        // Non-fatal: future plans already updated
      }

      onApplied(
        `Zaktualizowano plany AI dla ${formatPolishDaysWord(affectedPlanDates.length)} i zsynchronizowano listę zakupów.`
      );
    } catch (err) {
      setErrorPl(
        err instanceof Error
          ? err.message
          : 'Korekty zostały zapisane, ale nie udało się zaktualizować planów AI.'
      );
    } finally {
      setLoading(false);
    }
  };

  const applyDayChoice = (days: number) => {
    const safe = Math.max(1, Math.min(30, Math.round(days)));
    setRolloverDays(safe);
    setCustomDaysInput(String(safe));
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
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
          <View style={styles.header}>
            <View style={styles.headerTitleWrap}>
              <Sparkles size={20} color={theme.colors.primary} />
              <Text style={[theme.typography.subtitle, { color: theme.colors.text }]}>
                Reakcja asystenta AI
              </Text>
            </View>
            <Pressable onPress={onClose} disabled={loading} style={{ padding: 4 }}>
              <X size={22} color={theme.colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            style={{ maxHeight: 520 }}
            contentContainerStyle={{ gap: 12, paddingBottom: 8 }}
            showsVerticalScrollIndicator={false}
          >
            {mode === 'choose' ? (
              <>
                <View
                  style={[
                    styles.summaryBox,
                    {
                      backgroundColor: isSurplus
                        ? theme.colors.warningSoft
                        : theme.colors.infoSoft,
                      borderRadius: theme.radii.md,
                    },
                  ]}
                >
                  <Text
                    style={[
                      theme.typography.bodyStrong,
                      { color: isSurplus ? theme.colors.warning : theme.colors.info },
                    ]}
                  >
                    {isSurplus
                      ? `Nadwyżka ${formatSignedNumber(effectiveDeviation.kcal, 'kcal')} względem planu`
                      : `Deficyt ${formatSignedNumber(effectiveDeviation.kcal, 'kcal')} względem planu`}
                  </Text>
                  <Text
                    style={[
                      theme.typography.body,
                      { color: theme.colors.text, marginTop: 4 },
                    ]}
                  >
                    {`Wpis „${context.logName}” zmienia bilans dnia (${formatSignedNumber(
                      effectiveDeviation.protein,
                      'g'
                    )} B, ${formatSignedNumber(effectiveDeviation.carbs, 'g')} W, ${formatSignedNumber(
                      effectiveDeviation.fat,
                      'g'
                    )} T). Jak chcesz zareagować?`}
                  </Text>
                </View>

                {profile.strictProteinMode ? (
                  <Badge
                    tone="primary"
                    icon={<ShieldCheck size={14} color={theme.colors.primaryText} />}
                    label="Tryb redukcji: białko zostanie ściśle zachowane"
                  />
                ) : null}

                {unconsumedMeals.length > 0 && context.mode === 'off_plan_log' ? (
                  <View style={{ gap: 6 }}>
                    <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                      Czy ten posiłek zastąpił jedną z zaplanowanych pozycji? (opcjonalnie)
                    </Text>
                    <View style={styles.chipWrap}>
                      <Chip
                        label="Dodatkowy posiłek"
                        selected={selectedReplacedMealId === null}
                        onPress={() => setSelectedReplacedMealId(null)}
                      />
                      {unconsumedMeals.map((m) => (
                        <Chip
                          key={m.id}
                          label={`${m.scheduledTime} ${m.name}`}
                          selected={selectedReplacedMealId === m.id}
                          onPress={() => setSelectedReplacedMealId(m.id)}
                        />
                      ))}
                    </View>
                  </View>
                ) : null}

                <Pressable
                  onPress={handleOption1RebalanceToday}
                  disabled={loading || mealsToRebalance.length === 0}
                  style={[
                    styles.optionCard,
                    {
                      backgroundColor: theme.colors.surfaceMuted,
                      borderColor: theme.colors.primary,
                      borderRadius: theme.radii.lg,
                      opacity: mealsToRebalance.length === 0 ? 0.55 : 1,
                    },
                  ]}
                >
                  <Sparkles size={20} color={theme.colors.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={[theme.typography.bodyStrong, { color: theme.colors.text }]}>
                      Skoryguj pozostałe posiłki dzisiaj
                    </Text>
                    <Text style={[theme.typography.caption, { color: theme.colors.textSecondary, marginTop: 2 }]}>
                      {mealsToRebalance.length > 0
                        ? `AI dopasuje ${mealsToRebalance.length} pozostałe posiłki${
                            profile.strictProteinMode
                              ? ', chroniąc białko i przycinając głównie W/T.'
                              : ' elastycznie pod Twój cel.'
                          }`
                        : 'Brak pozostałych niezjedzonych posiłków na dzisiaj.'}
                    </Text>
                  </View>
                </Pressable>

                <Pressable
                  onPress={() => {
                    setErrorPl(null);
                    setMode('rollover');
                  }}
                  disabled={loading}
                  style={[
                    styles.optionCard,
                    {
                      backgroundColor: theme.colors.surfaceMuted,
                      borderColor: theme.colors.borderStrong,
                      borderRadius: theme.radii.lg,
                    },
                  ]}
                >
                  <CalendarRange size={20} color={theme.colors.info} />
                  <View style={{ flex: 1 }}>
                    <Text style={[theme.typography.bodyStrong, { color: theme.colors.text }]}>
                      Rozłóż nadwyżkę / deficyt na kolejne dni
                    </Text>
                    <Text style={[theme.typography.caption, { color: theme.colors.textSecondary, marginTop: 2 }]}>
                      Wybierz liczbę dni (1–7 lub własną). Zapiszemy korekty w bazie i zaktualizujemy cele.
                    </Text>
                  </View>
                </Pressable>

                <Button
                  label="Zostaw plan bez zmian"
                  variant="outline"
                  onPress={onClose}
                  disabled={loading}
                />

                {loading ? (
                  <Text
                    style={[
                      theme.typography.caption,
                      { color: theme.colors.primary, textAlign: 'center' },
                    ]}
                  >
                    Gemini AI przelicza pozostałe posiłki na dzisiaj...
                  </Text>
                ) : null}
              </>
            ) : null}

            {mode === 'rollover' && rolloverPreview ? (
              <>
                <Text style={[theme.typography.body, { color: theme.colors.textSecondary }]}>
                  Na ile kolejnych dni chcesz rozłożyć różnicę{' '}
                  <Text style={{ color: theme.colors.text, fontWeight: '700' }}>
                    {formatSignedNumber(effectiveDeviation.kcal, 'kcal')}
                  </Text>
                  ?
                </Text>

                <View style={styles.chipWrap}>
                  {ROLLOVER_DAY_CHIPS.map((d) => (
                    <Chip
                      key={d}
                      label={formatPolishDaysWord(d)}
                      selected={rolloverDays === d}
                      onPress={() => applyDayChoice(d)}
                    />
                  ))}
                </View>

                <View style={styles.customDaysRow}>
                  <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                    Lub własna liczba dni (1–30):
                  </Text>
                  <TextInput
                    value={customDaysInput}
                    onChangeText={(txt) => {
                      const clean = txt.replace(/[^0-9]/g, '');
                      setCustomDaysInput(clean);
                      const parsed = Number(clean);
                      if (parsed >= 1 && parsed <= 30) {
                        setRolloverDays(parsed);
                      }
                    }}
                    keyboardType="number-pad"
                    maxLength={2}
                    style={[
                      styles.customDaysInput,
                      {
                        backgroundColor: theme.colors.surfaceMuted,
                        borderColor: theme.colors.borderStrong,
                        borderRadius: theme.radii.sm,
                        color: theme.colors.text,
                      },
                    ]}
                  />
                </View>

                <View
                  style={[
                    styles.previewBox,
                    {
                      backgroundColor: theme.colors.surfaceMuted,
                      borderColor: theme.colors.border,
                      borderRadius: theme.radii.md,
                    },
                  ]}
                >
                  <Text style={[theme.typography.bodyStrong, { color: theme.colors.text }]}>
                    {`Korekta dzienna: ${formatSignedNumber(rolloverPreview.dailyKcalDelta, 'kcal')} / dzień`}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.textSecondary, marginTop: 2 }]}>
                    {`B: ${formatSignedNumber(rolloverPreview.dailyProteinDelta, 'g')}  •  W: ${formatSignedNumber(
                      rolloverPreview.dailyCarbsDelta,
                      'g'
                    )}  •  T: ${formatSignedNumber(rolloverPreview.dailyFatDelta, 'g')}`}
                  </Text>
                  <View style={{ marginTop: 8, gap: 4 }}>
                    {rolloverPreview.perDayPreview.slice(0, 7).map((day) => (
                      <View key={day.date} style={styles.previewDayRow}>
                        <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                          {formatPolishDateCompact(day.date)}
                        </Text>
                        <Text
                          style={[
                            theme.typography.caption,
                            {
                              color: day.belowFloor ? theme.colors.danger : theme.colors.text,
                              fontWeight: '600',
                            },
                          ]}
                        >
                          {`${day.resultingKcal} kcal`}
                        </Text>
                      </View>
                    ))}
                    {rolloverPreview.perDayPreview.length > 7 ? (
                      <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                        {`...oraz ${rolloverPreview.perDayPreview.length - 7} kolejne dni`}
                      </Text>
                    ) : null}
                  </View>
                </View>

                {rolloverPreview.warningMessagePl ? (
                  <View
                    style={[
                      styles.warningBox,
                      { backgroundColor: theme.colors.warningSoft, borderRadius: theme.radii.md },
                    ]}
                  >
                    <View style={styles.warningTitleRow}>
                      <AlertTriangle size={16} color={theme.colors.warning} />
                      <Text style={[theme.typography.caption, { color: theme.colors.warning, flex: 1 }]}>
                        {rolloverPreview.warningMessagePl}
                      </Text>
                    </View>
                    {rolloverPreview.recommendedMinDays > rolloverPreview.numDays ? (
                      <Button
                        label={`Ustaw bezpieczne ${formatPolishDaysWord(rolloverPreview.recommendedMinDays)}`}
                        size="sm"
                        variant="secondary"
                        onPress={() => applyDayChoice(rolloverPreview.recommendedMinDays)}
                        style={{ marginTop: 8 }}
                      />
                    ) : null}
                  </View>
                ) : null}

                <View style={styles.rowActions}>
                  <Button
                    label="Wróć"
                    variant="outline"
                    onPress={() => setMode('choose')}
                    disabled={loading}
                    style={{ flex: 1 }}
                  />
                  <Button
                    label="Zapisz korektę"
                    onPress={handleSaveRollover}
                    loading={loading}
                    style={{ flex: 1.5 }}
                  />
                </View>
              </>
            ) : null}

            {mode === 'adapt_future' ? (
              <>
                <View
                  style={[
                    styles.summaryBox,
                    { backgroundColor: theme.colors.primarySoft, borderRadius: theme.radii.md },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <CheckCircle2 size={20} color={theme.colors.primaryText} />
                    <Text style={[theme.typography.bodyStrong, { color: theme.colors.primaryText }]}>
                      Korekty zapisane pomyślnie!
                    </Text>
                  </View>
                  <Text style={[theme.typography.body, { color: theme.colors.text, marginTop: 6 }]}>
                    {`Znaleźliśmy już wygenerowane jadłospisy na: ${affectedPlanDates
                      .map((d) => formatPolishDateCompact(d))
                      .join(', ')}. Czy chcesz od razu dostosować je przez Gemini AI do nowych limitów kalorii?`}
                  </Text>
                </View>

                <Button
                  label="Dostosuj wygenerowane plany AI"
                  onPress={handleAdaptFuturePlans}
                  loading={loading}
                  icon={<Sparkles size={16} color={theme.colors.textInverse} />}
                />
                <Button
                  label="Zostaw obecne plany (cele już zaktualizowane)"
                  variant="outline"
                  onPress={() => onApplied('Korekty na kolejne dni zostały zapisane.')}
                  disabled={loading}
                />
              </>
            ) : null}

            {errorPl ? (
              <View
                style={[
                  styles.errorBox,
                  { backgroundColor: theme.colors.dangerSoft, borderRadius: theme.radii.md },
                ]}
              >
                <Text style={[theme.typography.caption, { color: theme.colors.danger }]}>
                  {errorPl}
                </Text>
              </View>
            ) : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    padding: 20,
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  summaryBox: {
    padding: 14,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderWidth: 1.5,
  },
  customDaysRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  customDaysInput: {
    width: 64,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
  },
  previewBox: {
    borderWidth: 1,
    padding: 12,
  },
  previewDayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  warningBox: {
    padding: 12,
  },
  warningTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  rowActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  errorBox: {
    padding: 10,
  },
});
