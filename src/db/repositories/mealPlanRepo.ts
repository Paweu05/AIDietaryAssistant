import { inferMealTypeFromSlot, normalizeMealType } from '@/src/constants/options';
import { getDatabase, safeJsonParse } from '@/src/db/database';
import type {
  GeneratedPlannedMeal,
  IngredientItem,
  MealPlanDayWithMeals,
  PlannedMeal,
  SnackTag,
} from '@/src/types/models';

interface MealPlanDayRow {
  id: number;
  date: string;
  base_kcal: number;
  base_protein: number;
  base_carbs: number;
  base_fat: number;
  notes: string;
  day_suggestions: string | null;
}

interface PlannedMealRow {
  id: number;
  plan_day_id: number;
  slot_index: number;
  scheduled_time: string;
  meal_type: string | null;
  snack_tags_json: string | null;
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  prep_time_min: number;
  equipment_used_json: string;
  ingredients_json: string;
  instructions_json: string;
  is_consumed: number;
  consumed_log_id: number | null;
}

function mapPlannedMeal(
  row: PlannedMealRow,
  indexInDay: number,
  totalInDay: number
): PlannedMeal {
  return {
    id: row.id,
    planDayId: row.plan_day_id,
    slotIndex: row.slot_index,
    scheduledTime: row.scheduled_time,
    mealType:
      normalizeMealType(row.meal_type) ??
      inferMealTypeFromSlot(indexInDay, totalInDay, row.scheduled_time),
    snackTags: safeJsonParse<SnackTag[]>(row.snack_tags_json, []),
    name: row.name,
    kcal: row.kcal,
    protein: row.protein,
    carbs: row.carbs,
    fat: row.fat,
    prepTimeMin: row.prep_time_min,
    equipmentUsed: safeJsonParse<string[]>(row.equipment_used_json, []),
    ingredients: safeJsonParse<IngredientItem[]>(row.ingredients_json, []),
    instructions: safeJsonParse<string[]>(row.instructions_json, []),
    isConsumed: row.is_consumed === 1,
    consumedLogId: row.consumed_log_id,
  };
}

export async function getMealPlanDayWithMeals(date: string): Promise<MealPlanDayWithMeals | null> {
  const db = await getDatabase();
  const day = await db.getFirstAsync<MealPlanDayRow>(
    'SELECT * FROM meal_plan_days WHERE date = ?;',
    [date]
  );
  if (!day) return null;

  const meals = await db.getAllAsync<PlannedMealRow>(
    'SELECT * FROM planned_meals WHERE plan_day_id = ? ORDER BY slot_index ASC, scheduled_time ASC;',
    [day.id]
  );

  return {
    id: day.id,
    date: day.date,
    baseKcal: day.base_kcal,
    baseProtein: day.base_protein,
    baseCarbs: day.base_carbs,
    baseFat: day.base_fat,
    notes: day.notes,
    daySuggestions: day.day_suggestions ?? '',
    meals: meals.map((m, idx) => mapPlannedMeal(m, idx, meals.length)),
  };
}

export async function getMealPlanRange(
  startDate: string,
  endDate: string
): Promise<MealPlanDayWithMeals[]> {
  const db = await getDatabase();
  const days = await db.getAllAsync<MealPlanDayRow>(
    'SELECT * FROM meal_plan_days WHERE date >= ? AND date <= ? ORDER BY date ASC;',
    [startDate, endDate]
  );
  if (days.length === 0) return [];

  const result: MealPlanDayWithMeals[] = [];
  for (const day of days) {
    const meals = await db.getAllAsync<PlannedMealRow>(
      'SELECT * FROM planned_meals WHERE plan_day_id = ? ORDER BY slot_index ASC, scheduled_time ASC;',
      [day.id]
    );
    result.push({
      id: day.id,
      date: day.date,
      baseKcal: day.base_kcal,
      baseProtein: day.base_protein,
      baseCarbs: day.base_carbs,
      baseFat: day.base_fat,
      notes: day.notes,
      daySuggestions: day.day_suggestions ?? '',
      meals: meals.map((m, idx) => mapPlannedMeal(m, idx, meals.length)),
    });
  }
  return result;
}

export async function getPlannedMealById(
  mealId: number
): Promise<{ meal: PlannedMeal; date: string } | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<PlannedMealRow & { plan_date: string }>(
    `SELECT pm.*, mpd.date AS plan_date
     FROM planned_meals pm
     INNER JOIN meal_plan_days mpd ON pm.plan_day_id = mpd.id
     WHERE pm.id = ?;`,
    [mealId]
  );
  if (!row) return null;
  const countRow = await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM planned_meals WHERE plan_day_id = ?;',
    [row.plan_day_id]
  );
  const totalInDay = Math.max(1, countRow?.cnt ?? 1);
  return {
    meal: mapPlannedMeal(row, row.slot_index, totalInDay),
    date: row.plan_date,
  };
}

export async function getDatesWithPlans(dates: string[]): Promise<Set<string>> {
  if (dates.length === 0) return new Set();
  const db = await getDatabase();
  const placeholders = dates.map(() => '?').join(', ');
  const rows = await db.getAllAsync<{ date: string }>(
    `SELECT date FROM meal_plan_days WHERE date IN (${placeholders});`,
    dates
  );
  return new Set(rows.map((r) => r.date));
}

export async function saveMealPlanDay(
  day: {
    date: string;
    baseKcal: number;
    baseProtein: number;
    baseCarbs: number;
    baseFat: number;
    notes: string;
    daySuggestions?: string;
  },
  meals: GeneratedPlannedMeal[]
): Promise<MealPlanDayWithMeals> {
  const db = await getDatabase();
  let savedDayId = 0;

  await db.withExclusiveTransactionAsync(async (txn) => {
    const existing = await txn.getFirstAsync<{ id: number }>(
      'SELECT id FROM meal_plan_days WHERE date = ?;',
      [day.date]
    );

    if (existing) {
      // Unlink food logs so past consumed logs remain intact even if plan is regenerated
      await txn.runAsync(
        `UPDATE food_logs
         SET planned_meal_id = NULL
         WHERE planned_meal_id IN (SELECT id FROM planned_meals WHERE plan_day_id = ?);`,
        [existing.id]
      );
      await txn.runAsync('DELETE FROM meal_plan_days WHERE id = ?;', [existing.id]);
    }

    const insertDay = await txn.runAsync(
      `INSERT INTO meal_plan_days (
        date, base_kcal, base_protein, base_carbs, base_fat, notes, day_suggestions
      ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
      [
        day.date,
        Math.round(day.baseKcal),
        Math.round(day.baseProtein),
        Math.round(day.baseCarbs),
        Math.round(day.baseFat),
        day.notes,
        (day.daySuggestions ?? '').trim(),
      ]
    );
    savedDayId = Number(insertDay.lastInsertRowId);

    for (let i = 0; i < meals.length; i += 1) {
      const meal = meals[i];
      await txn.runAsync(
        `INSERT INTO planned_meals (
          plan_day_id, slot_index, scheduled_time, meal_type, snack_tags_json,
          name, kcal, protein, carbs, fat,
          prep_time_min, equipment_used_json, ingredients_json, instructions_json,
          is_consumed, consumed_log_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL);`,
        [
          savedDayId,
          meal.slotIndex ?? i,
          meal.scheduledTime,
          normalizeMealType(meal.mealType) ??
            inferMealTypeFromSlot(meal.slotIndex ?? i, meals.length, meal.scheduledTime),
          JSON.stringify(meal.snackTags ?? []),
          meal.name,
          Math.round(meal.kcal),
          Math.round(meal.protein),
          Math.round(meal.carbs),
          Math.round(meal.fat),
          Math.max(0, Math.round(meal.prepTimeMin || 15)),
          JSON.stringify(meal.equipmentUsed ?? []),
          JSON.stringify(meal.ingredients ?? []),
          JSON.stringify(meal.instructions ?? []),
        ]
      );
    }
  });

  const saved = await getMealPlanDayWithMeals(day.date);
  if (!saved) {
    throw new Error('Nie udało się odczytać zapisanego planu posiłków.');
  }
  return saved;
}

export async function updatePlannedMeal(
  mealId: number,
  meal: GeneratedPlannedMeal
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE planned_meals
     SET meal_type = ?,
         snack_tags_json = ?,
         name = ?,
         kcal = ?,
         protein = ?,
         carbs = ?,
         fat = ?,
         prep_time_min = ?,
         equipment_used_json = ?,
         ingredients_json = ?,
         instructions_json = ?
     WHERE id = ?;`,
    [
      normalizeMealType(meal.mealType) ??
        inferMealTypeFromSlot(meal.slotIndex, 1, meal.scheduledTime),
      JSON.stringify(meal.snackTags ?? []),
      meal.name,
      Math.round(meal.kcal),
      Math.round(meal.protein),
      Math.round(meal.carbs),
      Math.round(meal.fat),
      Math.max(0, Math.round(meal.prepTimeMin || 15)),
      JSON.stringify(meal.equipmentUsed ?? []),
      JSON.stringify(meal.ingredients ?? []),
      JSON.stringify(meal.instructions ?? []),
      mealId,
    ]
  );
}

export async function replaceUnconsumedPlannedMeals(
  updates: { mealId: number; meal: GeneratedPlannedMeal }[],
  skippedMealLogLink?: { mealId: number; logId: number }
): Promise<void> {
  const db = await getDatabase();
  await db.withExclusiveTransactionAsync(async (txn) => {
    if (skippedMealLogLink) {
      await txn.runAsync(
        'UPDATE planned_meals SET is_consumed = 1, consumed_log_id = ? WHERE id = ?;',
        [skippedMealLogLink.logId, skippedMealLogLink.mealId]
      );
      await txn.runAsync('UPDATE food_logs SET planned_meal_id = ? WHERE id = ?;', [
        skippedMealLogLink.mealId,
        skippedMealLogLink.logId,
      ]);
    }

    for (const item of updates) {
      const m = item.meal;
      await txn.runAsync(
        `UPDATE planned_meals
         SET meal_type = ?,
             snack_tags_json = ?,
             name = ?,
             kcal = ?,
             protein = ?,
             carbs = ?,
             fat = ?,
             prep_time_min = ?,
             equipment_used_json = ?,
             ingredients_json = ?,
             instructions_json = ?
         WHERE id = ? AND is_consumed = 0;`,
        [
          normalizeMealType(m.mealType) ??
            inferMealTypeFromSlot(m.slotIndex, 1, m.scheduledTime),
          JSON.stringify(m.snackTags ?? []),
          m.name,
          Math.round(m.kcal),
          Math.round(m.protein),
          Math.round(m.carbs),
          Math.round(m.fat),
          Math.max(0, Math.round(m.prepTimeMin || 15)),
          JSON.stringify(m.equipmentUsed ?? []),
          JSON.stringify(m.ingredients ?? []),
          JSON.stringify(m.instructions ?? []),
          item.mealId,
        ]
      );
    }
  });
}
