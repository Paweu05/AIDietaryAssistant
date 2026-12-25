import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { AlertTriangle, CheckCircle2, ShieldCheck, Sparkles } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiKeyCard } from '@/src/components/ApiKeyCard';
import {
  ActivityAndGoalSection,
  BiometricsSection,
  DietPreferencesSection,
  LogisticsSection,
  type ProfileFormState,
} from '@/src/components/ProfileFormSections';
import { Button, Card, LabeledInput } from '@/src/components/ui';
import { useApp } from '@/src/context/AppContext';
import { useTheme } from '@/src/context/ThemeContext';
import { defaultMealTimesForCount } from '@/src/utils/date';
import { calculateNutritionTargets } from '@/src/utils/nutrition';

const STEP_META = [
  {
    title: 'Klucz API Gemini',
    subtitle: 'Prywatne połączenie AI bezpośrednio z Twojego telefonu. Możesz też pominąć i dodać później.',
  },
  {
    title: 'Biometria i sylwetka',
    subtitle: 'Na podstawie tych danych obliczymy zapotrzebowanie BMR oraz priorytet białka.',
  },
  {
    title: 'Aktywność i cel',
    subtitle: 'Wybierz tempo zmian — silnik dobierze odpowiedni deficyt lub nadwyżkę kalorii.',
  },
  {
    title: 'Dieta i preferencje',
    subtitle: 'Alergie oraz produkty wykluczone są bezwzględnie przestrzegane przez AI.',
  },
  {
    title: 'Logistyka, kuchnia i cele',
    subtitle: 'Wybierz sprzęt, którym dysponujesz, i zatwierdź wyliczone cele dzienne.',
  },
];

function parseOptionalNumber(raw: string): number | null {
  const clean = raw.replace(',', '.').trim();
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

export default function OnboardingScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { saveProfile } = useApp();

  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [errorPl, setErrorPl] = useState<string | null>(null);
  const [manualOverride, setManualOverride] = useState(false);

  const [form, setForm] = useState<ProfileFormState>({
    sex: 'male',
    ageText: '28',
    heightText: '180',
    weightText: '82',
    bodyFatText: '',
    bodyCompTier: 'average',
    palMultiplier: 1.55,
    activityDesc: '3–4 treningi tygodniowo, umiarkowana liczba kroków',
    goalType: 'cut',
    targetWeightText: '76',
    goalPaceKgPerWeek: -0.5,
    dietType: 'standard',
    customDietLabel: '',
    allergies: [],
    favorites: ['Skyr', 'Kurczak', 'Jaja'],
    dislikes: [],
    mealCount: 4,
    mealTimes: defaultMealTimesForCount(4),
    includeSnacks: true,
    snacksPerDay: 1,
    snackPreferences: ['fit', 'sweet', 'savory'],
    cookingTime: 'medium_30',
    budget: 'medium',
    equipment: ['stove_pan', 'oven'],
    strictProteinMode: true,
    dailyKcalText: '',
    dailyProteinText: '',
    dailyCarbsText: '',
    dailyFatText: '',
  });

  const patchForm = (patch: Partial<ProfileFormState>) => {
    setForm((prev) => ({ ...prev, ...patch }));
  };

  const calculation = useMemo(() => {
    const age = parseOptionalNumber(form.ageText) ?? 28;
    const heightCm = parseOptionalNumber(form.heightText) ?? 175;
    const weightKg = parseOptionalNumber(form.weightText) ?? 75;
    const bodyFatPct = parseOptionalNumber(form.bodyFatText);

    return calculateNutritionTargets({
      sex: form.sex,
      age,
      heightCm,
      weightKg,
      bodyFatPct,
      bodyCompTier: form.bodyCompTier,
      palMultiplier: form.palMultiplier,
      goalType: form.goalType,
      goalPaceKgPerWeek: form.goalPaceKgPerWeek,
      dietType: form.dietType,
    });
  }, [
    form.sex,
    form.ageText,
    form.heightText,
    form.weightText,
    form.bodyFatText,
    form.bodyCompTier,
    form.palMultiplier,
    form.goalType,
    form.goalPaceKgPerWeek,
    form.dietType,
  ]);

  const validateCurrentStep = (): string | null => {
    if (step === 1) {
      const age = parseOptionalNumber(form.ageText);
      const height = parseOptionalNumber(form.heightText);
      const weight = parseOptionalNumber(form.weightText);
      if (!age || age < 14 || age > 100) return 'Podaj prawidłowy wiek (14–100 lat).';
      if (!height || height < 120 || height > 235) return 'Podaj prawidłowy wzrost (120–235 cm).';
      if (!weight || weight < 35 || weight > 250) return 'Podaj prawidłową wagę (35–250 kg).';
    }
    if (step === 2) {
      const target = parseOptionalNumber(form.targetWeightText);
      if (!target || target < 35 || target > 250) return 'Podaj prawidłowy cel wagi (35–250 kg).';
    }
    if (step === 4 && form.equipment.length === 0) {
      return 'Wybierz przynajmniej jeden sprzęt kuchenny.';
    }
    return null;
  };

  const handleNext = () => {
    const err = validateCurrentStep();
    if (err) {
      setErrorPl(err);
      return;
    }
    setErrorPl(null);
    if (step === 3 && !manualOverride) {
      patchForm({
        dailyKcalText: String(calculation.dailyKcal),
        dailyProteinText: String(calculation.dailyProtein),
        dailyCarbsText: String(calculation.dailyCarbs),
        dailyFatText: String(calculation.dailyFat),
        strictProteinMode: calculation.strictProteinMode,
      });
    }
    setStep((prev) => Math.min(STEP_META.length - 1, prev + 1));
  };

  const handleFinish = async () => {
    const err = validateCurrentStep();
    if (err) {
      setErrorPl(err);
      return;
    }

    setSaving(true);
    setErrorPl(null);
    try {
      const age = parseOptionalNumber(form.ageText) ?? 28;
      const heightCm = parseOptionalNumber(form.heightText) ?? 175;
      const weightKg = parseOptionalNumber(form.weightText) ?? 75;
      const bodyFatPct = parseOptionalNumber(form.bodyFatText);
      const targetWeightKg = parseOptionalNumber(form.targetWeightText) ?? weightKg;

      const finalKcal = manualOverride
        ? Math.max(800, Math.round(parseOptionalNumber(form.dailyKcalText) ?? calculation.dailyKcal))
        : calculation.dailyKcal;
      const finalProtein = manualOverride
        ? Math.max(0, Math.round(parseOptionalNumber(form.dailyProteinText) ?? calculation.dailyProtein))
        : calculation.dailyProtein;
      const finalCarbs = manualOverride
        ? Math.max(0, Math.round(parseOptionalNumber(form.dailyCarbsText) ?? calculation.dailyCarbs))
        : calculation.dailyCarbs;
      const finalFat = manualOverride
        ? Math.max(0, Math.round(parseOptionalNumber(form.dailyFatText) ?? calculation.dailyFat))
        : calculation.dailyFat;

      await saveProfile({
        sex: form.sex,
        age,
        heightCm,
        weightKg,
        bodyFatPct,
        bodyCompTier: form.bodyCompTier,
        palMultiplier: form.palMultiplier,
        activityDesc: form.activityDesc.trim(),
        goalType: form.goalType,
        targetWeightKg,
        goalPaceKgPerWeek: form.goalPaceKgPerWeek,
        dietType: form.dietType,
        customDietLabel: form.dietType === 'custom' ? form.customDietLabel.trim() : undefined,
        allergies: form.allergies,
        favorites: form.favorites,
        dislikes: form.dislikes,
        mealCount: form.mealCount,
        mealTimes: form.mealTimes.map((t) => t.trim() || '12:00'),
        includeSnacks: form.includeSnacks,
        snacksPerDay: form.includeSnacks ? form.snacksPerDay : 0,
        snackPreferences: form.snackPreferences,
        cookingTime: form.cookingTime,
        budget: form.budget,
        equipment: form.equipment,
        strictProteinMode: form.strictProteinMode,
        dailyKcal: finalKcal,
        dailyProtein: finalProtein,
        dailyCarbs: finalCarbs,
        dailyFat: finalFat,
      });

      router.replace('/(tabs)');
    } catch (saveErr) {
      setErrorPl(
        saveErr instanceof Error ? saveErr.message : 'Nie udało się zapisać profilu.'
      );
    } finally {
      setSaving(false);
    }
  };

  const currentMeta = STEP_META[step];
  const progressPct = ((step + 1) / STEP_META.length) * 100;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topBar}>
          <View style={styles.topTitleRow}>
            <Sparkles size={18} color={theme.colors.primary} />
            <Text style={[theme.typography.caption, { color: theme.colors.primary, fontWeight: '700' }]}>
              {`Krok ${step + 1} z ${STEP_META.length}`}
            </Text>
          </View>
          <View style={[styles.progressTrack, { backgroundColor: theme.colors.surfaceMuted }]}>
            <View
              style={[
                styles.progressFill,
                { width: `${progressPct}%`, backgroundColor: theme.colors.primary },
              ]}
            />
          </View>
          <Text style={[theme.typography.title, { color: theme.colors.text, marginTop: 12 }]}>
            {currentMeta.title}
          </Text>
          <Text style={[theme.typography.body, { color: theme.colors.textSecondary, marginTop: 4 }]}>
            {currentMeta.subtitle}
          </Text>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {step === 0 ? (
            <View style={{ gap: 12 }}>
              <ApiKeyCard />
              <Card>
                <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                  Wszystkie Twoje dane (profil, jadłospisy, dziennik i listy zakupów) są zapisywane
                  wyłącznie w lokalnej bazie SQLite na tym urządzeniu. Nie zakładamy żadnego konta.
                </Text>
              </Card>
            </View>
          ) : null}

          {step === 1 ? (
            <Card>
              <BiometricsSection state={form} onChange={patchForm} />
            </Card>
          ) : null}

          {step === 2 ? (
            <Card>
              <ActivityAndGoalSection state={form} onChange={patchForm} />
            </Card>
          ) : null}

          {step === 3 ? (
            <Card>
              <DietPreferencesSection state={form} onChange={patchForm} />
            </Card>
          ) : null}

          {step === 4 ? (
            <View style={{ gap: 14 }}>
              <Card>
                <LogisticsSection state={form} onChange={patchForm} />
              </Card>

              <Card style={{ gap: 12 }}>
                <View style={styles.summaryHeader}>
                  <CheckCircle2 size={20} color={theme.colors.primary} />
                  <Text style={[theme.typography.subtitle, { color: theme.colors.text }]}>
                    Twoje obliczone cele dzienne
                  </Text>
                </View>

                <View style={styles.targetsGrid}>
                  <View
                    style={[
                      styles.targetPill,
                      { backgroundColor: theme.colors.kcalSoft, borderRadius: theme.radii.md },
                    ]}
                  >
                    <Text style={[theme.typography.micro, { color: theme.colors.kcal }]}>
                      Kalorie
                    </Text>
                    <Text style={[theme.typography.title, { color: theme.colors.text }]}>
                      {calculation.dailyKcal}
                    </Text>
                    <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                      kcal / dzień
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.targetPill,
                      { backgroundColor: theme.colors.proteinSoft, borderRadius: theme.radii.md },
                    ]}
                  >
                    <Text style={[theme.typography.micro, { color: theme.colors.protein }]}>
                      Białko
                    </Text>
                    <Text style={[theme.typography.title, { color: theme.colors.text }]}>
                      {calculation.dailyProtein}g
                    </Text>
                    <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                      {`${calculation.proteinPerKg} g/kg`}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.targetPill,
                      { backgroundColor: theme.colors.carbsSoft, borderRadius: theme.radii.md },
                    ]}
                  >
                    <Text style={[theme.typography.micro, { color: theme.colors.carbs }]}>
                      Węgle
                    </Text>
                    <Text style={[theme.typography.title, { color: theme.colors.text }]}>
                      {calculation.dailyCarbs}g
                    </Text>
                    <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                      {`${calculation.carbsPerKg} g/kg`}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.targetPill,
                      { backgroundColor: theme.colors.fatSoft, borderRadius: theme.radii.md },
                    ]}
                  >
                    <Text style={[theme.typography.micro, { color: theme.colors.fat }]}>
                      Tłuszcze
                    </Text>
                    <Text style={[theme.typography.title, { color: theme.colors.text }]}>
                      {calculation.dailyFat}g
                    </Text>
                    <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                      {`${calculation.fatPerKg} g/kg`}
                    </Text>
                  </View>
                </View>

                <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                  {calculation.explanationPl}
                </Text>

                {calculation.safetyWarningPl ? (
                  <View
                    style={[
                      styles.warningBox,
                      { backgroundColor: theme.colors.warningSoft, borderRadius: theme.radii.md },
                    ]}
                  >
                    <AlertTriangle size={16} color={theme.colors.warning} />
                    <Text style={[theme.typography.caption, { color: theme.colors.warning, flex: 1 }]}>
                      {calculation.safetyWarningPl}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.switchRow}>
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <ShieldCheck size={18} color={theme.colors.primary} />
                    <View style={{ flex: 1 }}>
                      <Text style={[theme.typography.bodyStrong, { color: theme.colors.text }]}>
                        Ścisła ochrona białka
                      </Text>
                      <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                        Przy korektach AI ucina głównie węglowodany i tłuszcze
                      </Text>
                    </View>
                  </View>
                  <Switch
                    value={form.strictProteinMode}
                    onValueChange={(val) => patchForm({ strictProteinMode: val })}
                    trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
                  />
                </View>

                <View style={styles.switchRow}>
                  <Text style={[theme.typography.bodyStrong, { color: theme.colors.text }]}>
                    Dostosuj cele ręcznie
                  </Text>
                  <Switch
                    value={manualOverride}
                    onValueChange={(val) => {
                      setManualOverride(val);
                      if (val && !form.dailyKcalText) {
                        patchForm({
                          dailyKcalText: String(calculation.dailyKcal),
                          dailyProteinText: String(calculation.dailyProtein),
                          dailyCarbsText: String(calculation.dailyCarbs),
                          dailyFatText: String(calculation.dailyFat),
                        });
                      }
                    }}
                    trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
                  />
                </View>

                {manualOverride ? (
                  <View style={{ gap: 10 }}>
                    <View style={styles.row2}>
                      <LabeledInput
                        label="Kcal / dzień"
                        value={form.dailyKcalText}
                        onChangeText={(v) => patchForm({ dailyKcalText: v.replace(/[^0-9]/g, '') })}
                        keyboardType="number-pad"
                        containerStyle={{ flex: 1 }}
                      />
                      <LabeledInput
                        label="Białko (g)"
                        value={form.dailyProteinText}
                        onChangeText={(v) => patchForm({ dailyProteinText: v.replace(/[^0-9]/g, '') })}
                        keyboardType="number-pad"
                        containerStyle={{ flex: 1 }}
                      />
                    </View>
                    <View style={styles.row2}>
                      <LabeledInput
                        label="Węglowodany (g)"
                        value={form.dailyCarbsText}
                        onChangeText={(v) => patchForm({ dailyCarbsText: v.replace(/[^0-9]/g, '') })}
                        keyboardType="number-pad"
                        containerStyle={{ flex: 1 }}
                      />
                      <LabeledInput
                        label="Tłuszcze (g)"
                        value={form.dailyFatText}
                        onChangeText={(v) => patchForm({ dailyFatText: v.replace(/[^0-9]/g, '') })}
                        keyboardType="number-pad"
                        containerStyle={{ flex: 1 }}
                      />
                    </View>
                  </View>
                ) : null}
              </Card>
            </View>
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

        <View
          style={[
            styles.footer,
            {
              backgroundColor: theme.colors.surface,
              borderTopColor: theme.colors.border,
            },
          ]}
        >
          {step > 0 ? (
            <Button
              label="Wstecz"
              variant="outline"
              onPress={() => {
                setErrorPl(null);
                setStep((s) => Math.max(0, s - 1));
              }}
              disabled={saving}
              style={{ flex: 1 }}
            />
          ) : null}
          {step < STEP_META.length - 1 ? (
            <Button
              label={step === 0 ? 'Dalej (lub pomiń)' : 'Dalej'}
              onPress={handleNext}
              style={{ flex: 1.6 }}
            />
          ) : (
            <Button
              label="Zapisz i uruchom aplikację"
              onPress={handleFinish}
              loading={saving}
              style={{ flex: 1.8 }}
            />
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  topBar: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
  },
  topTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: 6,
    borderRadius: 999,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 12,
  },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  targetsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  targetPill: {
    width: '48.5%',
    padding: 12,
    alignItems: 'center',
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 4,
  },
  row2: {
    flexDirection: 'row',
    gap: 10,
  },
  errorBox: {
    padding: 12,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
  },
});
