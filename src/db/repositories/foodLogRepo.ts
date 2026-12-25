import { normalizeMealType } from '@/src/constants/options';
import { getDatabase } from '@/src/db/database';
import type { FoodLog, FoodLogSource, MealType, PlannedMeal } from '@/src/types/models';

interface FoodLogRow {
  id: number;
  date: string;
  logged_at: string;
  source: string;
  name: string;
  description: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  is_off_plan: number;
  planned_meal_id: number | null;
  meal_type: string | null;
}

function mapFoodLog(row: FoodLogRow): FoodLog {
  return {
    id: row.id,
    date: row.date,
    loggedAt: row.logged_at,
    source: row.source as FoodLogSource,
    name: row.name,
    description: row.description,
    kcal: row.kcal,
    protein: row.protein,
    carbs: row.carbs,
    fat: row.fat,
    isOffPlan: row.is_off_plan === 1,
    plannedMealId: row.planned_meal_id,
    mealType: normalizeMealType(row.meal_type),
  };
}

export async function getFoodLogsByDate(date: string): Promise<FoodLog[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<FoodLogRow>(
    'SELECT * FROM food_logs WHERE date = ? ORDER BY logged_at DESC, id DESC;',
    [date]
  );
  return rows.map(mapFoodLog);
}

export interface AddFoodLogInput {
  date: string;
  source: FoodLogSource;
  name: string;
  description?: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  isOffPlan: boolean;
  plannedMealId?: number | null;
  mealType?: MealType | null;
}

export async function addFoodLog(input: AddFoodLogInput): Promise<FoodLog> {
  const db = await getDatabase();
  const loggedAt = new Date().toISOString();
  const normalizedType = normalizeMealType(input.mealType);
  const result = await db.runAsync(
    `INSERT INTO food_logs (
      date, logged_at, source, name, description,
      kcal, protein, carbs, fat, is_off_plan, planned_meal_id, meal_type
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      input.date,
      loggedAt,
      input.source,
      input.name.trim(),
      (input.description ?? '').trim(),
      Math.max(0, Math.round(input.kcal)),
      Math.max(0, Math.round(input.protein)),
      Math.max(0, Math.round(input.carbs)),
      Math.max(0, Math.round(input.fat)),
      input.isOffPlan ? 1 : 0,
      input.plannedMealId ?? null,
      normalizedType,
    ]
  );

  return {
    id: Number(result.lastInsertRowId),
    date: input.date,
    loggedAt,
    source: input.source,
    name: input.name.trim(),
    description: (input.description ?? '').trim(),
    kcal: Math.max(0, Math.round(input.kcal)),
    protein: Math.max(0, Math.round(input.protein)),
    carbs: Math.max(0, Math.round(input.carbs)),
    fat: Math.max(0, Math.round(input.fat)),
    isOffPlan: input.isOffPlan,
    plannedMealId: input.plannedMealId ?? null,
    mealType: normalizedType,
  };
}

export async function logPlannedMeal(meal: PlannedMeal, date: string): Promise<FoodLog> {
  const db = await getDatabase();
  const loggedAt = new Date().toISOString();
  let insertedLogId = 0;

  await db.withExclusiveTransactionAsync(async (txn) => {
    const existing = await txn.getFirstAsync<{ is_consumed: number; consumed_log_id: number | null }>(
      'SELECT is_consumed, consumed_log_id FROM planned_meals WHERE id = ?;',
      [meal.id]
    );
    if (existing && existing.is_consumed === 1 && existing.consumed_log_id) {
      insertedLogId = existing.consumed_log_id;
      return;
    }

    const res = await txn.runAsync(
      `INSERT INTO food_logs (
        date, logged_at, source, name, description,
        kcal, protein, carbs, fat, is_off_plan, planned_meal_id, meal_type
      ) VALUES (?, ?, 'plan', ?, ?, ?, ?, ?, ?, 0, ?, ?);`,
      [
        date,
        loggedAt,
        meal.name,
        `Z planu dnia (${meal.scheduledTime})`,
        Math.round(meal.kcal),
        Math.round(meal.protein),
        Math.round(meal.carbs),
        Math.round(meal.fat),
        meal.id,
        normalizeMealType(meal.mealType),
      ]
    );
    insertedLogId = Number(res.lastInsertRowId);

    await txn.runAsync(
      'UPDATE planned_meals SET is_consumed = 1, consumed_log_id = ? WHERE id = ?;',
      [insertedLogId, meal.id]
    );
  });

  const saved = await db.getFirstAsync<FoodLogRow>('SELECT * FROM food_logs WHERE id = ?;', [
    insertedLogId,
  ]);
  if (!saved) {
    throw new Error('Nie udało się zapisać posiłku z planu.');
  }
  return mapFoodLog(saved);
}

export async function unlogPlannedMeal(mealId: number): Promise<void> {
  const db = await getDatabase();
  await db.withExclusiveTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync<{ consumed_log_id: number | null }>(
      'SELECT consumed_log_id FROM planned_meals WHERE id = ?;',
      [mealId]
    );
    await txn.runAsync(
      'UPDATE planned_meals SET is_consumed = 0, consumed_log_id = NULL WHERE id = ?;',
      [mealId]
    );
    if (row?.consumed_log_id) {
      await txn.runAsync('DELETE FROM food_logs WHERE id = ?;', [row.consumed_log_id]);
    }
  });
}

export async function updateFoodLog(
  id: number,
  updates: {
    name: string;
    description: string;
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    mealType?: MealType | null;
  }
): Promise<FoodLog> {
  const db = await getDatabase();
  const hasMealType = updates.mealType !== undefined;
  if (hasMealType) {
    await db.runAsync(
      `UPDATE food_logs
       SET name = ?, description = ?, kcal = ?, protein = ?, carbs = ?, fat = ?, meal_type = ?
       WHERE id = ?;`,
      [
        updates.name.trim(),
        updates.description.trim(),
        Math.max(0, Math.round(updates.kcal)),
        Math.max(0, Math.round(updates.protein)),
        Math.max(0, Math.round(updates.carbs)),
        Math.max(0, Math.round(updates.fat)),
        normalizeMealType(updates.mealType),
        id,
      ]
    );
  } else {
    await db.runAsync(
      `UPDATE food_logs
       SET name = ?, description = ?, kcal = ?, protein = ?, carbs = ?, fat = ?
       WHERE id = ?;`,
      [
        updates.name.trim(),
        updates.description.trim(),
        Math.max(0, Math.round(updates.kcal)),
        Math.max(0, Math.round(updates.protein)),
        Math.max(0, Math.round(updates.carbs)),
        Math.max(0, Math.round(updates.fat)),
        id,
      ]
    );
  }

  const row = await db.getFirstAsync<FoodLogRow>('SELECT * FROM food_logs WHERE id = ?;', [id]);
  if (!row) {
    throw new Error('Nie znaleziono zaktualizowanego wpisu.');
  }
  return mapFoodLog(row);
}

export async function deleteFoodLog(id: number): Promise<void> {
  const db = await getDatabase();
  await db.withExclusiveTransactionAsync(async (txn) => {
    const log = await txn.getFirstAsync<{ planned_meal_id: number | null }>(
      'SELECT planned_meal_id FROM food_logs WHERE id = ?;',
      [id]
    );
    if (log?.planned_meal_id) {
      await txn.runAsync(
        'UPDATE planned_meals SET is_consumed = 0, consumed_log_id = NULL WHERE id = ?;',
        [log.planned_meal_id]
      );
    }
    await txn.runAsync(
      'UPDATE planned_meals SET is_consumed = 0, consumed_log_id = NULL WHERE consumed_log_id = ?;',
      [id]
    );
    await txn.runAsync('DELETE FROM food_logs WHERE id = ?;', [id]);
  });
}
