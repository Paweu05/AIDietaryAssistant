import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import {
  AlertTriangle,
  Calculator,
  Moon,
  Save,
  ShieldCheck,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiKeyCard } from '@/src/components/ApiKeyCard';
import {
  ActivityAndGoalSection,
  BiometricsSection,
  DietPreferencesSection,
  LogisticsSection,
  type ProfileFormState,
} from '@/src/components/ProfileFormSections';
import { Button, Card, Chip, LabeledInput, SectionHeader } from '@/src/components/ui';
import { THEME_MODE_OPTIONS } from '@/src/constants/options';
import { useApp } from '@/src/context/AppContext';
import { useTheme } from '@/src/context/ThemeContext';
import type { UserProfile } from '@/src/types/models';
import { calculateNutritionTargets } from '@/src/utils/nutrition';

function profileToFormState(profile: UserProfile): ProfileFormState {
  return {
    sex: profile.sex,
    ageText: String(profile.age),
    heightText: String(profile.heightCm),
    weightText: String(profile.weightKg),
    bodyFatText: profile.bodyFatPct !== null ? String(profile.bodyFatPct) : '',
    bodyCompTier: profile.bodyCompTier,
    palMultiplier: profile.palMultiplier,
    activityDesc: profile.activityDesc,
    goalType: profile.goalType,
    targetWeightText: String(profile.targetWeightKg),
    goalPaceKgPerWeek: profile.goalPaceKgPerWeek,
    dietType: profile.dietType,
    customDietLabel: profile.customDietLabel ?? '',
    allergies: [...profile.allergies],
    favorites: [...profile.favorites],
    dislikes: [...profile.dislikes],
    mealCount: profile.mealCount,
    mealTimes: [...profile.mealTimes],
    includeSnacks: profile.includeSnacks,
    snacksPerDay: profile.snacksPerDay,
    snackPreferences:
      profile.snackPreferences.length > 0
        ? [...profile.snackPreferences]
        : ['fit', 'sweet', 'savory'],
    cookingTime: profile.cookingTime,
    budget: profile.budget,
    equipment: [...profile.equipment],
    strictProteinMode: profile.strictProteinMode,
    dailyKcalText: String(profile.dailyKcal),
    dailyProteinText: String(profile.dailyProtein),
    dailyCarbsText: String(profile.dailyCarbs),
    dailyFatText: String(profile.dailyFat),
  };
}

function parseOptionalNumber(raw: string): number | null {
  const clean = raw.replace(',', '.').trim();
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

export default function ProfileScreen() {
  const { theme, themeMode, setThemeMode } = useTheme();
  const { profile, saveProfile } = useApp();

  const [form, setForm] = useState<ProfileFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [calcExplanationPl, setCalcExplanationPl] = useState<string | null>(null);
  const [calcWarningPl, setCalcWarningPl] = useState<string | null>(null);

  useEffect(() => {
    if (profile && !form) {
      setForm(profileToFormState(profile));
    }
  }, [profile, form]);

  if (!profile || !form) return null;

  const patchForm = (patch: Partial<ProfileFormState>) => {
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const handleRecalculate = () => {
    const age = parseOptionalNumber(form.ageText) ?? profile.age;
    const heightCm = parseOptionalNumber(form.heightText) ?? profile.heightCm;
    const weightKg = parseOptionalNumber(form.weightText) ?? profile.weightKg;
    const bodyFatPct = parseOptionalNumber(form.bodyFatText);

    const calc = calculateNutritionTargets({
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

    patchForm({
      dailyKcalText: String(calc.dailyKcal),
      dailyProteinText: String(calc.dailyProtein),
      dailyCarbsText: String(calc.dailyCarbs),
      dailyFatText: String(calc.dailyFat),
      strictProteinMode: calc.strictProteinMode,
    });
    setCalcExplanationPl(calc.explanationPl);
    setCalcWarningPl(calc.safetyWarningPl);
  };

  const handleSave = async () => {
    const age = parseOptionalNumber(form.ageText);
    const heightCm = parseOptionalNumber(form.heightText);
    const weightKg = parseOptionalNumber(form.weightText);
    const targetWeightKg = parseOptionalNumber(form.targetWeightText);
    const dailyKcal = parseOptionalNumber(form.dailyKcalText);
    const dailyProtein = parseOptionalNumber(form.dailyProteinText);
    const dailyCarbs = parseOptionalNumber(form.dailyCarbsText);
    const dailyFat = parseOptionalNumber(form.dailyFatText);

    if (!age || age < 14 || age > 100) {
      Alert.alert('Niepoprawne dane', 'Podaj prawidłowy wiek (14–100 lat).');
      return;
    }
    if (!heightCm || heightCm < 120 || heightCm > 235) {
      Alert.alert('Niepoprawne dane', 'Podaj prawidłowy wzrost (120–235 cm).');
      return;
    }
    if (!weightKg || weightKg < 35 || weightKg > 250) {
      Alert.alert('Niepoprawne dane', 'Podaj prawidłową wagę (35–250 kg).');
      return;
    }
    if (form.equipment.length === 0) {
      Alert.alert('Niepoprawne dane', 'Wybierz przynajmniej jeden sprzęt kuchenny.');
      return;
    }
    if (!dailyKcal || dailyKcal < 800) {
      Alert.alert('Niepoprawne dane', 'Dzienna liczba kalorii musi wynosić co najmniej 800 kcal.');
      return;
    }

    setSaving(true);
    try {
      await saveProfile({
        sex: form.sex,
        age,
        heightCm,
        weightKg,
        bodyFatPct: parseOptionalNumber(form.bodyFatText),
        bodyCompTier: form.bodyCompTier,
        palMultiplier: form.palMultiplier,
        activityDesc: form.activityDesc.trim(),
        goalType: form.goalType,
        targetWeightKg: targetWeightKg ?? weightKg,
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
        dailyKcal: Math.round(dailyKcal),
        dailyProtein: Math.max(0, Math.round(dailyProtein ?? 0)),
        dailyCarbs: Math.max(0, Math.round(dailyCarbs ?? 0)),
        dailyFat: Math.max(0, Math.round(dailyFat ?? 0)),
      });
      Alert.alert('Zapisano', 'Twój profil i cele dzienne zostały zaktualizowane lokalnie.');
    } catch (err) {
      Alert.alert('Błąd', err instanceof Error ? err.message : 'Nie udało się zapisać zmian.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View>
            <Text style={[theme.typography.title, { color: theme.colors.text }]}>
              Profil i ustawienia
            </Text>
            <Text style={[theme.typography.caption, { color: theme.colors.textMuted, marginTop: 2 }]}>
              100% lokalnych danych w SQLite • zero chmury
            </Text>
          </View>

          <ApiKeyCard />

          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Moon size={18} color={theme.colors.primary} />
              <Text style={[theme.typography.subtitle, { color: theme.colors.text }]}>
                Wygląd aplikacji
              </Text>
            </View>
            <View style={styles.row}>
              {THEME_MODE_OPTIONS.map((opt) => (
                <Chip
                  key={opt.value}
                  label={opt.label}
                  selected={themeMode === opt.value}
                  onPress={() => void setThemeMode(opt.value)}
                  style={{ flex: 1, alignItems: 'center' }}
                />
              ))}
            </View>
          </Card>

          <Card style={{ gap: 12 }}>
            <SectionHeader
              title="Cele dzienne (Kcal i makro)"
              subtitle="Przelicz automatycznie lub wpisz własne wartości"
            />

            <Button
              label="Przelicz cele automatycznie"
              variant="secondary"
              size="sm"
              onPress={handleRecalculate}
              icon={<Calculator size={15} color={theme.colors.primaryText} />}
            />

            {calcExplanationPl ? (
              <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                {calcExplanationPl}
              </Text>
            ) : null}

            {calcWarningPl ? (
              <View
                style={[
                  styles.warningBox,
                  { backgroundColor: theme.colors.warningSoft, borderRadius: theme.radii.md },
                ]}
              >
                <AlertTriangle size={16} color={theme.colors.warning} />
                <Text style={[theme.typography.caption, { color: theme.colors.warning, flex: 1 }]}>
                  {calcWarningPl}
                </Text>
              </View>
            ) : null}

            <View style={styles.row}>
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
            <View style={styles.row}>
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

            <View style={styles.switchRow}>
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <ShieldCheck size={18} color={theme.colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={[theme.typography.bodyStrong, { color: theme.colors.text }]}>
                    Ścisła ochrona białka
                  </Text>
                  <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                    Zalecane podczas redukcji tkanki tłuszczowej
                  </Text>
                </View>
              </View>
              <Switch
                value={form.strictProteinMode}
                onValueChange={(val) => patchForm({ strictProteinMode: val })}
                trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
              />
            </View>
          </Card>

          <Card>
            <SectionHeader title="Biometria i skład sylwetki" />
            <BiometricsSection state={form} onChange={patchForm} />
          </Card>

          <Card>
            <SectionHeader title="Aktywność i cel" />
            <ActivityAndGoalSection state={form} onChange={patchForm} />
          </Card>

          <Card>
            <SectionHeader title="Dieta, alergie i preferencje" />
            <DietPreferencesSection state={form} onChange={patchForm} />
          </Card>

          <Card>
            <SectionHeader title="Logistyka i sprzęt kuchenny" />
            <LogisticsSection state={form} onChange={patchForm} />
          </Card>

          <Button
            label="Zapisz zmiany w profilu"
            size="lg"
            loading={saving}
            onPress={() => void handleSave()}
            icon={<Save size={18} color={theme.colors.textInverse} />}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 36,
    gap: 14,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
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
});
