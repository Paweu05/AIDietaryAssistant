import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { Chip, LabeledInput, TagInput } from '@/src/components/ui';
import {
  ACTIVITY_PRESETS,
  BODY_COMP_TIERS,
  BUDGET_OPTIONS,
  buildMealSlotPlan,
  COMMON_ALLERGIES,
  COMMON_DISLIKED_FOODS,
  COMMON_FAVORITE_FOODS,
  COOKING_TIME_OPTIONS,
  DIET_TYPE_OPTIONS,
  GOAL_OPTIONS,
  GOAL_PACES_BY_GOAL,
  KITCHEN_EQUIPMENT_OPTIONS,
  SEX_OPTIONS,
  SNACK_TAG_OPTIONS,
} from '@/src/constants/options';
import { useTheme } from '@/src/context/ThemeContext';
import type {
  BodyCompTier,
  BudgetLevel,
  CookingTimePreference,
  DietType,
  GoalType,
  KitchenEquipment,
  Sex,
  SnackTag,
} from '@/src/types/models';
import { defaultMealTimesForCount } from '@/src/utils/date';
import { estimateBodyFatFromTier } from '@/src/utils/nutrition';

export interface ProfileFormState {
  sex: Sex;
  ageText: string;
  heightText: string;
  weightText: string;
  bodyFatText: string;
  bodyCompTier: BodyCompTier;
  palMultiplier: number;
  activityDesc: string;
  goalType: GoalType;
  targetWeightText: string;
  goalPaceKgPerWeek: number;
  dietType: DietType;
  customDietLabel: string;
  allergies: string[];
  favorites: string[];
  dislikes: string[];
  mealCount: number;
  mealTimes: string[];
  includeSnacks: boolean;
  snacksPerDay: number;
  snackPreferences: SnackTag[];
  cookingTime: CookingTimePreference;
  budget: BudgetLevel;
  equipment: KitchenEquipment[];
  strictProteinMode: boolean;
  dailyKcalText: string;
  dailyProteinText: string;
  dailyCarbsText: string;
  dailyFatText: string;
}

export function BiometricsSection({
  state,
  onChange,
}: {
  state: ProfileFormState;
  onChange: (patch: Partial<ProfileFormState>) => void;
}) {
  const { theme } = useTheme();
  return (
    <View style={styles.sectionGap}>
      <View>
        <Text style={[theme.typography.caption, { color: theme.colors.textSecondary, marginBottom: 8 }]}>
          Płeć biologiczna
        </Text>
        <View style={styles.row}>
          {SEX_OPTIONS.map((opt) => (
            <Chip
              key={opt.value}
              label={opt.label}
              selected={state.sex === opt.value}
              onPress={() => onChange({ sex: opt.value })}
              style={{ flex: 1, alignItems: 'center' }}
            />
          ))}
        </View>
      </View>

      <View style={styles.row}>
        <LabeledInput
          label="Wiek (lata)"
          value={state.ageText}
          onChangeText={(v) => onChange({ ageText: v.replace(/[^0-9]/g, '') })}
          keyboardType="number-pad"
          containerStyle={{ flex: 1 }}
        />
        <LabeledInput
          label="Wzrost (cm)"
          value={state.heightText}
          onChangeText={(v) => onChange({ heightText: v.replace(/[^0-9.,]/g, '') })}
          keyboardType="decimal-pad"
          containerStyle={{ flex: 1 }}
        />
      </View>

      <View style={styles.row}>
        <LabeledInput
          label="Aktualna waga (kg)"
          value={state.weightText}
          onChangeText={(v) => onChange({ weightText: v.replace(/[^0-9.,]/g, '') })}
          keyboardType="decimal-pad"
          containerStyle={{ flex: 1 }}
        />
        <LabeledInput
          label="% tkanki tłuszczowej (opcj.)"
          value={state.bodyFatText}
          onChangeText={(v) => onChange({ bodyFatText: v.replace(/[^0-9.,]/g, '') })}
          keyboardType="decimal-pad"
          placeholder={`np. ${estimateBodyFatFromTier(state.sex, state.bodyCompTier)}`}
          hint="Puste = szacunek z poziomu"
          containerStyle={{ flex: 1 }}
        />
      </View>

      <View style={{ gap: 8 }}>
        <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
          Przybliżony skład sylwetki
        </Text>
        {BODY_COMP_TIERS.map((tier) => {
          const selected = state.bodyCompTier === tier.value;
          const rangeLabel = state.sex === 'male' ? tier.maleRangeLabel : tier.femaleRangeLabel;
          return (
            <Pressable
              key={tier.value}
              onPress={() => onChange({ bodyCompTier: tier.value })}
              style={[
                styles.optionCard,
                {
                  backgroundColor: selected ? theme.colors.primarySoft : theme.colors.surfaceMuted,
                  borderColor: selected ? theme.colors.primary : theme.colors.border,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <View style={styles.optionHeader}>
                <Text
                  style={[
                    theme.typography.bodyStrong,
                    { color: selected ? theme.colors.primaryText : theme.colors.text, flex: 1 },
                  ]}
                >
                  {tier.label}
                </Text>
                <Text
                  style={[
                    theme.typography.caption,
                    { color: selected ? theme.colors.primaryText : theme.colors.textMuted },
                  ]}
                >
                  {rangeLabel}
                </Text>
              </View>
              <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                {tier.description}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function ActivityAndGoalSection({
  state,
  onChange,
}: {
  state: ProfileFormState;
  onChange: (patch: Partial<ProfileFormState>) => void;
}) {
  const { theme } = useTheme();
  const paceOptions = GOAL_PACES_BY_GOAL[state.goalType];

  return (
    <View style={styles.sectionGap}>
      <View style={{ gap: 8 }}>
        <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
          Poziom aktywności (współczynnik PAL)
        </Text>
        {ACTIVITY_PRESETS.map((preset) => {
          const selected = Math.abs(state.palMultiplier - preset.pal) < 0.01;
          return (
            <Pressable
              key={preset.pal}
              onPress={() =>
                onChange({ palMultiplier: preset.pal, activityDesc: preset.description })
              }
              style={[
                styles.optionCard,
                {
                  backgroundColor: selected ? theme.colors.primarySoft : theme.colors.surfaceMuted,
                  borderColor: selected ? theme.colors.primary : theme.colors.border,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <View style={styles.optionHeader}>
                <Text
                  style={[
                    theme.typography.bodyStrong,
                    { color: selected ? theme.colors.primaryText : theme.colors.text, flex: 1 },
                  ]}
                >
                  {preset.label}
                </Text>
                <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                  {`PAL ${preset.pal}`}
                </Text>
              </View>
              <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                {preset.description}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <LabeledInput
        label="Opis treningów (opcjonalnie)"
        value={state.activityDesc}
        onChangeText={(v) => onChange({ activityDesc: v })}
        placeholder="Np. 3x siłownia, 2x bieganie, ok. 8000 kroków"
      />

      <View style={{ gap: 8 }}>
        <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
          Twój główny cel
        </Text>
        <View style={styles.grid2}>
          {GOAL_OPTIONS.map((goal) => {
            const selected = state.goalType === goal.value;
            return (
              <Pressable
                key={goal.value}
                onPress={() =>
                  onChange({
                    goalType: goal.value,
                    goalPaceKgPerWeek: goal.defaultPace,
                    strictProteinMode: goal.value === 'cut',
                  })
                }
                style={[
                  styles.goalTile,
                  {
                    backgroundColor: selected ? theme.colors.primarySoft : theme.colors.surfaceMuted,
                    borderColor: selected ? theme.colors.primary : theme.colors.border,
                    borderRadius: theme.radii.md,
                  },
                ]}
              >
                <Text
                  style={[
                    theme.typography.bodyStrong,
                    { color: selected ? theme.colors.primaryText : theme.colors.text },
                  ]}
                >
                  {goal.label}
                </Text>
                <Text
                  style={[
                    theme.typography.micro,
                    { color: theme.colors.textSecondary, marginTop: 3 },
                  ]}
                >
                  {goal.description}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <LabeledInput
        label="Cel wagi (kg)"
        value={state.targetWeightText}
        onChangeText={(v) => onChange({ targetWeightText: v.replace(/[^0-9.,]/g, '') })}
        keyboardType="decimal-pad"
      />

      <View style={{ gap: 8 }}>
        <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
          Tempo celu
        </Text>
        <View style={styles.chipWrap}>
          {paceOptions.map((pace) => (
            <Chip
              key={pace.value}
              label={pace.label}
              selected={Math.abs(state.goalPaceKgPerWeek - pace.value) < 0.01}
              onPress={() => onChange({ goalPaceKgPerWeek: pace.value })}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

export function DietPreferencesSection({
  state,
  onChange,
}: {
  state: ProfileFormState;
  onChange: (patch: Partial<ProfileFormState>) => void;
}) {
  const { theme } = useTheme();
  return (
    <View style={styles.sectionGap}>
      <View style={{ gap: 8 }}>
        <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
          Typ diety
        </Text>
        <View style={styles.chipWrap}>
          {DIET_TYPE_OPTIONS.map((diet) => (
            <Chip
              key={diet.value}
              label={diet.label}
              selected={state.dietType === diet.value}
              onPress={() => onChange({ dietType: diet.value })}
            />
          ))}
        </View>
        {state.dietType === 'custom' ? (
          <LabeledInput
            label="Opisz własny styl diety"
            value={state.customDietLabel}
            onChangeText={(v) => onChange({ customDietLabel: v })}
            placeholder="Np. bez nabiału krowiego, z niskim IG"
          />
        ) : null}
      </View>

      <TagInput
        label="Alergie i nietolerancje (bezwzględne wykluczenie)"
        tags={state.allergies}
        onChange={(allergies) => onChange({ allergies })}
        suggestions={COMMON_ALLERGIES}
        placeholder="Dodaj inną alergię..."
      />

      <TagInput
        label="Ulubione produkty (AI będzie je preferować)"
        tags={state.favorites}
        onChange={(favorites) => onChange({ favorites })}
        suggestions={COMMON_FAVORITE_FOODS}
        placeholder="Dodaj ulubiony produkt..."
      />

      <TagInput
        label="Produkty nielubiane / wykluczone"
        tags={state.dislikes}
        onChange={(dislikes) => onChange({ dislikes })}
        suggestions={COMMON_DISLIKED_FOODS}
        placeholder="Dodaj nielubiany produkt..."
      />
    </View>
  );
}

export function LogisticsSection({
  state,
  onChange,
}: {
  state: ProfileFormState;
  onChange: (patch: Partial<ProfileFormState>) => void;
}) {
  const { theme } = useTheme();

  const toggleEquipment = (eq: KitchenEquipment) => {
    const exists = state.equipment.includes(eq);
    const next = exists
      ? state.equipment.filter((item) => item !== eq)
      : [...state.equipment, eq];
    onChange({ equipment: next });
  };

  const toggleSnackPref = (tag: SnackTag) => {
    const exists = state.snackPreferences.includes(tag);
    if (exists && state.snackPreferences.length <= 1) return;
    const next = exists
      ? state.snackPreferences.filter((item) => item !== tag)
      : [...state.snackPreferences, tag];
    onChange({ snackPreferences: next });
  };

  const slotPreview = buildMealSlotPlan({
    mealCount: state.mealCount,
    mealTimes: state.mealTimes,
    includeSnacks: state.includeSnacks,
    snacksPerDay: state.snacksPerDay,
  });

  return (
    <View style={styles.sectionGap}>
      <View style={styles.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={[theme.typography.bodyStrong, { color: theme.colors.text }]}>
            Uwzględniaj przekąski w planie
          </Text>
          <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
            Np. skyr, kabanosy, orzechy, owoce lub gorzka czekolada
          </Text>
        </View>
        <Switch
          value={state.includeSnacks}
          onValueChange={(enabled) => {
            if (enabled) {
              const nextSnacks = state.snacksPerDay > 0 ? state.snacksPerDay : 1;
              const nextCount = 3 + nextSnacks;
              onChange({
                includeSnacks: true,
                snacksPerDay: nextSnacks,
                mealCount: nextCount,
                mealTimes: defaultMealTimesForCount(nextCount),
              });
            } else {
              onChange({
                includeSnacks: false,
                snacksPerDay: 0,
                mealCount: 3,
                mealTimes: defaultMealTimesForCount(3),
              });
            }
          }}
          trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
        />
      </View>

      {state.includeSnacks ? (
        <>
          <View style={{ gap: 8 }}>
            <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
              Liczba przekąsek dziennie (poza 3 głównymi posiłkami)
            </Text>
            <View style={styles.row}>
              {[1, 2, 3].map((cnt) => (
                <Chip
                  key={cnt}
                  label={cnt === 1 ? '1 przekąska' : `${cnt} przekąski`}
                  selected={state.snacksPerDay === cnt}
                  onPress={() => {
                    const nextTotal = 3 + cnt;
                    onChange({
                      snacksPerDay: cnt,
                      mealCount: nextTotal,
                      mealTimes: defaultMealTimesForCount(nextTotal),
                    });
                  }}
                  style={{ flex: 1, alignItems: 'center' }}
                />
              ))}
            </View>
          </View>

          <View style={{ gap: 8 }}>
            <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
              Preferowany styl przekąsek
            </Text>
            <View style={styles.chipWrap}>
              {SNACK_TAG_OPTIONS.map((opt) => (
                <Chip
                  key={opt.value}
                  label={opt.shortLabel}
                  selected={state.snackPreferences.includes(opt.value)}
                  onPress={() => toggleSnackPref(opt.value)}
                />
              ))}
            </View>
          </View>
        </>
      ) : (
        <View style={{ gap: 8 }}>
          <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
            Liczba posiłków dziennie (bez przekąsek)
          </Text>
          <View style={styles.row}>
            {[3, 4].map((cnt) => (
              <Chip
                key={cnt}
                label={`${cnt} posiłki`}
                selected={state.mealCount === cnt}
                onPress={() =>
                  onChange({
                    mealCount: cnt,
                    mealTimes: defaultMealTimesForCount(cnt),
                  })
                }
                style={{ flex: 1, alignItems: 'center' }}
              />
            ))}
          </View>
        </View>
      )}

      <View style={{ gap: 8 }}>
        <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
          Preferowane pory posiłków (HH:MM)
        </Text>
        <View style={styles.timeGrid}>
          {slotPreview.map((slot, idx) => (
            <LabeledInput
              key={`slot-time-${idx}`}
              label={`${idx + 1}. ${slot.labelPl}`}
              value={state.mealTimes[idx] ?? slot.scheduledTime}
              onChangeText={(txt) => {
                const next = slotPreview.map((s, i) => state.mealTimes[i] ?? s.scheduledTime);
                next[idx] = txt;
                onChange({ mealTimes: next });
              }}
              placeholder={slot.scheduledTime}
              maxLength={5}
              containerStyle={{ width: '48%' }}
            />
          ))}
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
          Czas na gotowanie dziennie
        </Text>
        {COOKING_TIME_OPTIONS.map((opt) => {
          const selected = state.cookingTime === opt.value;
          return (
            <Pressable
              key={opt.value}
              onPress={() => onChange({ cookingTime: opt.value })}
              style={[
                styles.optionCard,
                {
                  backgroundColor: selected ? theme.colors.primarySoft : theme.colors.surfaceMuted,
                  borderColor: selected ? theme.colors.primary : theme.colors.border,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <Text
                style={[
                  theme.typography.bodyStrong,
                  { color: selected ? theme.colors.primaryText : theme.colors.text },
                ]}
              >
                {opt.label}
              </Text>
              <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                {opt.description}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={{ gap: 8 }}>
        <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
          Budżet na zakupy
        </Text>
        <View style={styles.row}>
          {BUDGET_OPTIONS.map((opt) => (
            <Chip
              key={opt.value}
              label={opt.label}
              selected={state.budget === opt.value}
              onPress={() => onChange({ budget: opt.value })}
              style={{ flex: 1, alignItems: 'center' }}
            />
          ))}
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
          Dostępny sprzęt kuchenny (AI użyje tylko wybranego)
        </Text>
        <View style={styles.chipWrap}>
          {KITCHEN_EQUIPMENT_OPTIONS.map((eq) => (
            <Chip
              key={eq.value}
              label={eq.label}
              selected={state.equipment.includes(eq.value)}
              onPress={() => toggleEquipment(eq.value)}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    gap: 16,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  grid2: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  goalTile: {
    width: '48.5%',
    borderWidth: 1,
    padding: 12,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionCard: {
    borderWidth: 1,
    padding: 12,
    gap: 2,
  },
  optionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  timeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
});
