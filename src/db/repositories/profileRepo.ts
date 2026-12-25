import { getDatabase, safeJsonParse } from '@/src/db/database';
import type {
  BodyCompTier,
  BudgetLevel,
  CookingTimePreference,
  DietType,
  GoalType,
  KitchenEquipment,
  Sex,
  SnackTag,
  UserProfile,
  UserProfileInput,
} from '@/src/types/models';

interface UserProfileRow {
  id: number;
  sex: string;
  age: number;
  height_cm: number;
  weight_kg: number;
  body_fat_pct: number | null;
  body_comp_tier: string;
  pal_multiplier: number;
  activity_desc: string;
  goal_type: string;
  target_weight_kg: number;
  goal_pace_kg_per_week: number;
  diet_type: string;
  allergies_json: string;
  favorites_json: string;
  dislikes_json: string;
  meal_count: number;
  meal_times_json: string;
  include_snacks: number | null;
  snacks_per_day: number | null;
  snack_preferences_json: string | null;
  cooking_time: string;
  budget: string;
  equipment_json: string;
  strict_protein_mode: number;
  daily_kcal: number;
  daily_protein: number;
  daily_carbs: number;
  daily_fat: number;
  updated_at: string;
}

function mapRowToProfile(row: UserProfileRow): UserProfile {
  return {
    id: row.id,
    sex: row.sex as Sex,
    age: row.age,
    heightCm: row.height_cm,
    weightKg: row.weight_kg,
    bodyFatPct: row.body_fat_pct,
    bodyCompTier: row.body_comp_tier as BodyCompTier,
    palMultiplier: row.pal_multiplier,
    activityDesc: row.activity_desc,
    goalType: row.goal_type as GoalType,
    targetWeightKg: row.target_weight_kg,
    goalPaceKgPerWeek: row.goal_pace_kg_per_week,
    dietType: row.diet_type as DietType,
    allergies: safeJsonParse<string[]>(row.allergies_json, []),
    favorites: safeJsonParse<string[]>(row.favorites_json, []),
    dislikes: safeJsonParse<string[]>(row.dislikes_json, []),
    mealCount: row.meal_count,
    mealTimes: safeJsonParse<string[]>(row.meal_times_json, []),
    includeSnacks: row.include_snacks !== 0,
    snacksPerDay:
      row.snacks_per_day !== null && Number.isFinite(row.snacks_per_day)
        ? Math.max(0, Math.min(3, Math.round(row.snacks_per_day)))
        : 1,
    snackPreferences: safeJsonParse<SnackTag[]>(
      row.snack_preferences_json,
      ['fit', 'sweet', 'savory']
    ),
    cookingTime: row.cooking_time as CookingTimePreference,
    budget: row.budget as BudgetLevel,
    equipment: safeJsonParse<KitchenEquipment[]>(row.equipment_json, []),
    strictProteinMode: row.strict_protein_mode === 1,
    dailyKcal: row.daily_kcal,
    dailyProtein: row.daily_protein,
    dailyCarbs: row.daily_carbs,
    dailyFat: row.daily_fat,
    updatedAt: row.updated_at,
  };
}

export async function getUserProfile(): Promise<UserProfile | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<UserProfileRow>('SELECT * FROM user_profile WHERE id = 1;');
  if (!row) return null;
  const profile = mapRowToProfile(row);
  if (profile.dietType === 'custom') {
    const customLabel = await getAppSetting('custom_diet_label');
    if (customLabel) profile.customDietLabel = customLabel;
  }
  return profile;
}

export async function upsertUserProfile(input: UserProfileInput): Promise<UserProfile> {
  const db = await getDatabase();
  const updatedAt = new Date().toISOString();

  await db.runAsync(
    `INSERT INTO user_profile (
      id, sex, age, height_cm, weight_kg, body_fat_pct, body_comp_tier,
      pal_multiplier, activity_desc, goal_type, target_weight_kg, goal_pace_kg_per_week,
      diet_type, allergies_json, favorites_json, dislikes_json,
      meal_count, meal_times_json, include_snacks, snacks_per_day, snack_preferences_json,
      cooking_time, budget, equipment_json,
      strict_protein_mode, daily_kcal, daily_protein, daily_carbs, daily_fat, updated_at
    ) VALUES (
      1, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?, ?, ?
    )
    ON CONFLICT(id) DO UPDATE SET
      sex = excluded.sex,
      age = excluded.age,
      height_cm = excluded.height_cm,
      weight_kg = excluded.weight_kg,
      body_fat_pct = excluded.body_fat_pct,
      body_comp_tier = excluded.body_comp_tier,
      pal_multiplier = excluded.pal_multiplier,
      activity_desc = excluded.activity_desc,
      goal_type = excluded.goal_type,
      target_weight_kg = excluded.target_weight_kg,
      goal_pace_kg_per_week = excluded.goal_pace_kg_per_week,
      diet_type = excluded.diet_type,
      allergies_json = excluded.allergies_json,
      favorites_json = excluded.favorites_json,
      dislikes_json = excluded.dislikes_json,
      meal_count = excluded.meal_count,
      meal_times_json = excluded.meal_times_json,
      include_snacks = excluded.include_snacks,
      snacks_per_day = excluded.snacks_per_day,
      snack_preferences_json = excluded.snack_preferences_json,
      cooking_time = excluded.cooking_time,
      budget = excluded.budget,
      equipment_json = excluded.equipment_json,
      strict_protein_mode = excluded.strict_protein_mode,
      daily_kcal = excluded.daily_kcal,
      daily_protein = excluded.daily_protein,
      daily_carbs = excluded.daily_carbs,
      daily_fat = excluded.daily_fat,
      updated_at = excluded.updated_at;`,
    [
      input.sex,
      Math.round(input.age),
      input.heightCm,
      input.weightKg,
      input.bodyFatPct,
      input.bodyCompTier,
      input.palMultiplier,
      input.activityDesc,
      input.goalType,
      input.targetWeightKg,
      input.goalPaceKgPerWeek,
      input.dietType,
      JSON.stringify(input.allergies),
      JSON.stringify(input.favorites),
      JSON.stringify(input.dislikes),
      Math.round(input.mealCount),
      JSON.stringify(input.mealTimes),
      input.includeSnacks ? 1 : 0,
      input.includeSnacks ? Math.max(1, Math.min(3, Math.round(input.snacksPerDay || 1))) : 0,
      JSON.stringify(
        input.snackPreferences.length > 0 ? input.snackPreferences : ['fit', 'sweet', 'savory']
      ),
      input.cookingTime,
      input.budget,
      JSON.stringify(input.equipment),
      input.strictProteinMode ? 1 : 0,
      Math.round(input.dailyKcal),
      Math.round(input.dailyProtein),
      Math.round(input.dailyCarbs),
      Math.round(input.dailyFat),
      updatedAt,
    ]
  );

  if (input.dietType === 'custom' && input.customDietLabel) {
    await setAppSetting('custom_diet_label', input.customDietLabel.trim());
  }

  return {
    id: 1,
    ...input,
    updatedAt,
  };
}

export async function getAppSetting(key: string): Promise<string | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ?;',
    [key]
  );
  return row ? row.value : null;
}

export async function setAppSetting(key: string, value: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO app_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
    [key, value]
  );
}
