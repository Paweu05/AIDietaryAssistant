import { getMealPlanRange } from '@/src/db/repositories/mealPlanRepo';
import {
  AUTO_SHOPPING_LIST_SOURCE_KEY,
  syncAutoShoppingList,
} from '@/src/db/repositories/shoppingRepo';
import { aggregateShoppingList } from '@/src/services/gemini';
import type {
  MealPlanDayWithMeals,
  PlannedMeal,
  ShoppingList,
  SourcedIngredientInput,
} from '@/src/types/models';
import { addDays, formatPolishDateRange, getTodayDateStr } from '@/src/utils/date';

export { AUTO_SHOPPING_LIST_SOURCE_KEY };

export interface AutoSyncResult {
  list: ShoppingList;
  itemCount: number;
  usedAi: boolean;
}

export function extractSourcedIngredientsFromMeal(
  meal: PlannedMeal,
  date: string
): SourcedIngredientInput[] {
  return meal.ingredients.map((ingredient) => ({
    ingredient,
    source: {
      mealId: meal.id,
      date,
      mealType: meal.mealType,
      mealName: meal.name,
      amount: ingredient.amount,
      unit: ingredient.unit,
      grams: ingredient.grams,
    },
  }));
}

export function extractSourcedIngredientsFromPlans(
  plans: MealPlanDayWithMeals[]
): SourcedIngredientInput[] {
  return plans.flatMap((day) =>
    day.meals.flatMap((meal) => extractSourcedIngredientsFromMeal(meal, day.date))
  );
}

export async function syncShoppingListFromActivePlan(
  affectedDates?: string[]
): Promise<AutoSyncResult | null> {
  const today = getTodayDateStr();
  const validAffected = (affectedDates ?? []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));

  let startDate = today;
  let endDate = addDays(today, 13);

  for (const date of validAffected) {
    if (date < startDate) startDate = date;
    if (date > endDate) endDate = date;
  }

  const plans = await getMealPlanRange(startDate, endDate);
  if (plans.length === 0) {
    return null;
  }

  const sourcedIngredients = extractSourcedIngredientsFromPlans(plans);
  const rangeLabel = formatPolishDateRange(plans[0].date, plans[plans.length - 1].date);

  if (sourcedIngredients.length === 0) {
    const list = await syncAutoShoppingList(rangeLabel, []);
    return { list, itemCount: 0, usedAi: false };
  }

  const { items, usedAi } = await aggregateShoppingList({
    sourcedIngredients,
    contextLabel: `Aktywny plan żywieniowy (${rangeLabel})`,
  });

  const list = await syncAutoShoppingList(rangeLabel, items);
  return { list, itemCount: items.length, usedAi };
}
