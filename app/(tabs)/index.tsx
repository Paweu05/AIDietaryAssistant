import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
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
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  ImageIcon,
  Pencil,
  ShieldCheck,
  Sparkles,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdaptiveReactionModal } from '@/src/components/AdaptiveReactionModal';
import { AdjustmentsInfoModal } from '@/src/components/AdjustmentsInfoModal';
import { CalorieRing } from '@/src/components/CalorieRing';
import {
  FoodLogModal,
  type FoodLogModalMode,
  type FoodLogSavePayload,
} from '@/src/components/FoodLogModal';
import { Badge, Button, Card, EmptyState, SectionHeader } from '@/src/components/ui';
import { useApp } from '@/src/context/AppContext';
import { useTheme } from '@/src/context/ThemeContext';
import { deleteAdjustment, getAdjustmentsByDate } from '@/src/db/repositories/adjustmentRepo';
import {
  addFoodLog,
  deleteFoodLog,
  getFoodLogsByDate,
  logPlannedMeal,
  unlogPlannedMeal,
  updateFoodLog,
} from '@/src/db/repositories/foodLogRepo';
import { getMealPlanDayWithMeals } from '@/src/db/repositories/mealPlanRepo';
import type {
  AdaptiveReactionContext,
  DailyAdjustment,
  FoodLog,
  MealPlanDayWithMeals,
  PlannedMeal,
} from '@/src/types/models';
import {
  addDays,
  formatPolishDateHeader,
  formatPolishTime,
  formatSignedNumber,
  getTodayDateStr,
} from '@/src/utils/date';
import { computeEffectiveTargets, shouldTriggerAdaptiveReaction } from '@/src/utils/nutrition';

export default function TodayScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { profile, dataVersion, bumpDataVersion, hasApiKey } = useApp();

  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayDateStr());
  const [planDay, setPlanDay] = useState<MealPlanDayWithMeals | null>(null);
  const [logs, setLogs] = useState<FoodLog[]>([]);
  const [adjustments, setAdjustments] = useState<DailyAdjustment[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [toastPl, setToastPl] = useState<string | null>(null);

  // Modals
  const [logModalVisible, setLogModalVisible] = useState(false);
  const [logModalMode, setLogModalMode] = useState<FoodLogModalMode>('text');
  const [editingLog, setEditingLog] = useState<FoodLog | null>(null);
  const [reactionContext, setReactionContext] = useState<AdaptiveReactionContext | null>(null);
  const [adjustmentsModalVisible, setAdjustmentsModalVisible] = useState(false);

  const showToast = useCallback((message: string) => {
    setToastPl(message);
    setTimeout(() => setToastPl((curr) => (curr === message ? null : curr)), 3500);
  }, []);

  const loadDay = useCallback(async () => {
    const [loadedPlan, loadedLogs, loadedAdj] = await Promise.all([
      getMealPlanDayWithMeals(selectedDate),
      getFoodLogsByDate(selectedDate),
      getAdjustmentsByDate(selectedDate),
    ]);
    setPlanDay(loadedPlan);
    setLogs(loadedLogs);
    setAdjustments(loadedAdj);
  }, [selectedDate]);

  useEffect(() => {
    void loadDay();
  }, [loadDay, dataVersion]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadDay();
    setRefreshing(false);
  };

  const effectiveTargets = useMemo(() => {
    if (!profile) return null;
    return computeEffectiveTargets(profile, adjustments);
  }, [profile, adjustments]);

  const consumed = useMemo(() => {
    return logs.reduce(
      (acc, l) => ({
        kcal: acc.kcal + l.kcal,
        protein: acc.protein + l.protein,
        carbs: acc.carbs + l.carbs,
        fat: acc.fat + l.fat,
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 }
    );
  }, [logs]);

  if (!profile || !effectiveTargets) {
    return null;
  }

  const todayStr = getTodayDateStr();
  const isToday = selectedDate === todayStr;

  const openLogModal = (mode: FoodLogModalMode, log: FoodLog | null = null) => {
    setEditingLog(log);
    setLogModalMode(mode);
    setLogModalVisible(true);
  };

  const handleTogglePlannedMeal = async (meal: PlannedMeal) => {
    try {
      if (meal.isConsumed) {
        await unlogPlannedMeal(meal.id);
        showToast(`Cofnięto posiłek: ${meal.name}`);
      } else {
        await logPlannedMeal(meal, selectedDate);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showToast(`Zapisano posiłek: ${meal.name}`);
      }
      await loadDay();
      bumpDataVersion();
    } catch (err) {
      Alert.alert('Błąd', err instanceof Error ? err.message : 'Nie udało się zapisać posiłku.');
    }
  };

  const handleSaveFoodLog = async (payload: FoodLogSavePayload) => {
    if (logModalMode === 'edit' && editingLog) {
      const updated = await updateFoodLog(editingLog.id, {
        name: payload.name,
        description: payload.description,
        kcal: payload.kcal,
        protein: payload.protein,
        carbs: payload.carbs,
        fat: payload.fat,
      });

      const deltaKcal = updated.kcal - editingLog.kcal;
      const deltaProtein = updated.protein - editingLog.protein;
      const deltaCarbs = updated.carbs - editingLog.carbs;
      const deltaFat = updated.fat - editingLog.fat;

      setLogModalVisible(false);
      setEditingLog(null);
      await loadDay();
      bumpDataVersion();
      showToast('Zaktualizowano wpis w dzienniku.');

      if (shouldTriggerAdaptiveReaction(deltaKcal, deltaProtein, deltaCarbs, deltaFat)) {
        setReactionContext({
          date: selectedDate,
          logId: updated.id,
          logName: updated.name,
          deviationKcal: deltaKcal,
          deviationProtein: deltaProtein,
          deviationCarbs: deltaCarbs,
          deviationFat: deltaFat,
          mode: 'edited_log',
        });
      }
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
    });

    setLogModalVisible(false);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await loadDay();
    bumpDataVersion();
    showToast(`Dodano posiłek: ${created.name}`);

    // Trigger adaptive reaction whenever off-plan meal creates a meaningful kcal/macro shift
    if (
      shouldTriggerAdaptiveReaction(
        created.kcal,
        created.protein,
        created.carbs,
        created.fat
      )
    ) {
      setReactionContext({
        date: selectedDate,
        logId: created.id,
        logName: created.name,
        deviationKcal: created.kcal,
        deviationProtein: created.protein,
        deviationCarbs: created.carbs,
        deviationFat: created.fat,
        mode: 'off_plan_log',
      });
    }
  };

  const handleDeleteLog = (log: FoodLog) => {
    Alert.alert('Usuń wpis', `Czy na pewno chcesz usunąć „${log.name}”?`, [
      { text: 'Anuluj', style: 'cancel' },
      {
        text: 'Usuń',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            await deleteFoodLog(log.id);
            await loadDay();
            bumpDataVersion();
            showToast('Usunięto wpis z dziennika.');
          })();
        },
      },
    ]);
  };

  const handleDeleteAdjustment = async (id: number) => {
    await deleteAdjustment(id);
    await loadDay();
    bumpDataVersion();
    showToast('Usunięto korektę z tego dnia.');
  };

  const getSourceLabel = (source: FoodLog['source']) => {
    if (source === 'plan') return 'Z planu';
    if (source === 'photo') return 'Zdjęcie AI';
    return 'Wpis tekstowy';
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.dateBar}>
          <Pressable
            onPress={() => setSelectedDate((d) => addDays(d, -1))}
            style={[
              styles.dateArrow,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <ChevronLeft size={20} color={theme.colors.text} />
          </Pressable>
          <View style={{ alignItems: 'center', flex: 1 }}>
            <Text style={[theme.typography.subtitle, { color: theme.colors.text }]}>
              {formatPolishDateHeader(selectedDate)}
            </Text>
            {!isToday ? (
              <Pressable onPress={() => setSelectedDate(todayStr)}>
                <Text style={[theme.typography.micro, { color: theme.colors.primary, marginTop: 2 }]}>
                  Wróć do dzisiaj
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Pressable
            onPress={() => setSelectedDate((d) => addDays(d, 1))}
            style={[
              styles.dateArrow,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <ChevronRight size={20} color={theme.colors.text} />
          </Pressable>
        </View>

        {!hasApiKey ? (
          <Pressable
            onPress={() => router.push('/(tabs)/profile')}
            style={[
              styles.banner,
              { backgroundColor: theme.colors.warningSoft, borderRadius: theme.radii.md },
            ]}
          >
            <Text style={[theme.typography.caption, { color: theme.colors.warning, flex: 1 }]}>
              Dodaj swój klucz API Gemini w zakładce Profil, aby włączyć generowanie planów i
              analizę zdjęć.
            </Text>
          </Pressable>
        ) : null}

        {toastPl ? (
          <View
            style={[
              styles.banner,
              { backgroundColor: theme.colors.primarySoft, borderRadius: theme.radii.md },
            ]}
          >
            <Text style={[theme.typography.caption, { color: theme.colors.primaryText, flex: 1 }]}>
              {toastPl}
            </Text>
          </View>
        ) : null}

        <Card style={{ gap: 12 }}>
          <CalorieRing
            consumedKcal={consumed.kcal}
            targetKcal={effectiveTargets.kcal}
            consumedProtein={consumed.protein}
            targetProtein={effectiveTargets.protein}
            consumedCarbs={consumed.carbs}
            targetCarbs={effectiveTargets.carbs}
            consumedFat={consumed.fat}
            targetFat={effectiveTargets.fat}
          />

          <View style={styles.badgesRow}>
            {effectiveTargets.kcalDelta !== 0 ? (
              <Pressable onPress={() => setAdjustmentsModalVisible(true)}>
                <Badge
                  tone={effectiveTargets.kcalDelta < 0 ? 'warning' : 'info'}
                  label={`Korekta z poprzednich dni: ${formatSignedNumber(
                    effectiveTargets.kcalDelta,
                    'kcal'
                  )}`}
                />
              </Pressable>
            ) : null}

            {profile.strictProteinMode ? (
              <Badge
                tone="primary"
                icon={<ShieldCheck size={13} color={theme.colors.primaryText} />}
                label="Ochrona białka (Redukcja)"
              />
            ) : null}
          </View>
        </Card>

        <View style={{ gap: 8 }}>
          <SectionHeader title="Szybkie dodawanie" subtitle="Zapisz posiłek w kilka sekund" />
          <View style={styles.quickLogRow}>
            <Pressable
              onPress={() => openLogModal('text')}
              style={[
                styles.quickTile,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.lg,
                },
              ]}
            >
              <View style={[styles.quickIcon, { backgroundColor: theme.colors.primarySoft }]}>
                <Sparkles size={20} color={theme.colors.primary} />
              </View>
              <Text style={[theme.typography.caption, { color: theme.colors.text, fontWeight: '700' }]}>
                Opisz posiłek
              </Text>
            </Pressable>

            <Pressable
              onPress={() => openLogModal('photo_camera')}
              style={[
                styles.quickTile,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.lg,
                },
              ]}
            >
              <View style={[styles.quickIcon, { backgroundColor: theme.colors.infoSoft }]}>
                <Camera size={20} color={theme.colors.info} />
              </View>
              <Text style={[theme.typography.caption, { color: theme.colors.text, fontWeight: '700' }]}>
                Zrób zdjęcie
              </Text>
            </Pressable>

            <Pressable
              onPress={() => openLogModal('photo_gallery')}
              style={[
                styles.quickTile,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.lg,
                },
              ]}
            >
              <View style={[styles.quickIcon, { backgroundColor: theme.colors.carbsSoft }]}>
                <ImageIcon size={20} color={theme.colors.carbs} />
              </View>
              <Text style={[theme.typography.caption, { color: theme.colors.text, fontWeight: '700' }]}>
                Z galerii
              </Text>
            </Pressable>
          </View>
        </View>

        <View>
          <SectionHeader
            title="Posiłki z planu"
            subtitle={
              planDay
                ? `Odznacz jednym kliknięciem (${planDay.meals.filter((m) => m.isConsumed).length}/${planDay.meals.length})`
                : 'Brak wygenerowanego planu na ten dzień'
            }
            right={
              <Button
                label="Plan"
                size="sm"
                variant="ghost"
                onPress={() => router.push('/(tabs)/plan')}
              />
            }
          />

          {planDay && planDay.meals.length > 0 ? (
            <View style={{ gap: 10 }}>
              {planDay.meals.map((meal) => (
                <Card key={meal.id} style={styles.mealCard}>
                  <View style={styles.mealTopRow}>
                    <Pressable
                      onPress={() => void handleTogglePlannedMeal(meal)}
                      style={[
                        styles.checkCircle,
                        {
                          backgroundColor: meal.isConsumed
                            ? theme.colors.primary
                            : theme.colors.surfaceMuted,
                          borderColor: meal.isConsumed
                            ? theme.colors.primary
                            : theme.colors.borderStrong,
                        },
                      ]}
                    >
                      {meal.isConsumed ? (
                        <Check size={16} color={theme.colors.textInverse} strokeWidth={3} />
                      ) : null}
                    </Pressable>

                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/recipe/[mealId]',
                          params: { mealId: String(meal.id) },
                        })
                      }
                      style={{ flex: 1 }}
                    >
                      <Text style={[theme.typography.micro, { color: theme.colors.primary }]}>
                        {`${meal.scheduledTime}  •  ${meal.prepTimeMin} min`}
                      </Text>
                      <Text
                        style={[
                          theme.typography.bodyStrong,
                          {
                            color: meal.isConsumed ? theme.colors.textMuted : theme.colors.text,
                            textDecorationLine: meal.isConsumed ? 'line-through' : 'none',
                            marginTop: 1,
                          },
                        ]}
                      >
                        {meal.name}
                      </Text>
                      <Text style={[theme.typography.caption, { color: theme.colors.textSecondary, marginTop: 2 }]}>
                        {`${meal.kcal} kcal  •  B:${meal.protein} g  W:${meal.carbs} g  T:${meal.fat} g`}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/recipe/[mealId]',
                          params: { mealId: String(meal.id) },
                        })
                      }
                      style={[styles.smallIconBtn, { backgroundColor: theme.colors.surfaceMuted }]}
                    >
                      <BookOpen size={17} color={theme.colors.textSecondary} />
                    </Pressable>
                  </View>
                </Card>
              ))}
            </View>
          ) : (
            <EmptyState
              icon={<UtensilsCrossed size={24} color={theme.colors.primary} />}
              title="Nie masz jeszcze planu na ten dzień"
              description="Wygeneruj spersonalizowany jadłospis w zakładce Plan albo dodaj zjedzone posiłki opisem lub zdjęciem."
              actionLabel="Przejdź do zakładki Plan"
              onAction={() => router.push('/(tabs)/plan')}
            />
          )}
        </View>

        <View>
          <SectionHeader
            title="Zjedzone dzisiaj"
            subtitle={
              logs.length > 0 ? `${logs.length} wpis(ów) w dzienniku` : 'Jeszcze nic nie zapisano'
            }
            right={
              <Button
                label="+ Ręcznie"
                size="sm"
                variant="ghost"
                onPress={() => openLogModal('manual')}
              />
            }
          />

          {logs.length > 0 ? (
            <View style={{ gap: 10 }}>
              {logs.map((log) => (
                <Card key={log.id} style={styles.logCard}>
                  <View style={styles.logTop}>
                    <View style={{ flex: 1, gap: 3 }}>
                      <View style={styles.logMetaRow}>
                        <Badge
                          tone={log.isOffPlan ? 'warning' : 'primary'}
                          label={getSourceLabel(log.source)}
                        />
                        {log.isOffPlan ? <Badge tone="neutral" label="Poza planem" /> : null}
                        <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                          {formatPolishTime(log.loggedAt)}
                        </Text>
                      </View>
                      <Text style={[theme.typography.bodyStrong, { color: theme.colors.text, marginTop: 2 }]}>
                        {log.name}
                      </Text>
                      {log.description ? (
                        <Text
                          style={[theme.typography.caption, { color: theme.colors.textMuted }]}
                          numberOfLines={2}
                        >
                          {log.description}
                        </Text>
                      ) : null}
                      <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                        {`${log.kcal} kcal  •  B:${log.protein} g  W:${log.carbs} g  T:${log.fat} g`}
                      </Text>
                    </View>

                    <View style={styles.logActions}>
                      <Pressable
                        onPress={() => openLogModal('edit', log)}
                        style={[styles.smallIconBtn, { backgroundColor: theme.colors.surfaceMuted }]}
                      >
                        <Pencil size={15} color={theme.colors.textSecondary} />
                      </Pressable>
                      <Pressable
                        onPress={() => handleDeleteLog(log)}
                        style={[styles.smallIconBtn, { backgroundColor: theme.colors.dangerSoft }]}
                      >
                        <Trash2 size={15} color={theme.colors.danger} />
                      </Pressable>
                    </View>
                  </View>
                </Card>
              ))}
            </View>
          ) : (
            <Card>
              <Text style={[theme.typography.caption, { color: theme.colors.textMuted, textAlign: 'center' }]}>
                Zapisane posiłki pojawią się tutaj razem z czasem dodania i makroskładnikami.
              </Text>
            </Card>
          )}
        </View>
      </ScrollView>

      <FoodLogModal
        visible={logModalVisible}
        mode={logModalMode}
        editingLog={editingLog}
        profile={profile}
        onClose={() => {
          setLogModalVisible(false);
          setEditingLog(null);
        }}
        onSave={handleSaveFoodLog}
      />

      <AdaptiveReactionModal
        visible={Boolean(reactionContext)}
        context={reactionContext}
        profile={profile}
        effectiveTargets={effectiveTargets}
        todayLogs={logs}
        todayMeals={planDay?.meals ?? []}
        onClose={() => setReactionContext(null)}
        onApplied={(msg) => {
          setReactionContext(null);
          void loadDay();
          bumpDataVersion();
          showToast(msg);
        }}
      />

      <AdjustmentsInfoModal
        visible={adjustmentsModalVisible}
        date={selectedDate}
        adjustments={adjustments}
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
    gap: 16,
  },
  dateBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  dateArrow: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  banner: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  quickLogRow: {
    flexDirection: 'row',
    gap: 10,
  },
  quickTile: {
    flex: 1,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 8,
  },
  quickIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealCard: {
    padding: 14,
  },
  mealTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  checkCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logCard: {
    padding: 14,
  },
  logTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  logMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  logActions: {
    gap: 8,
  },
});
