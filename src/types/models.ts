export type Sex = 'female' | 'male';

export type BodyCompTier =
  | 'very_lean'
  | 'lean_athletic'
  | 'average'
  | 'slight_overweight'
  | 'high_bf';

export type GoalType = 'cut' | 'recomp' | 'maintain' | 'bulk';

export type DietType =
  | 'standard'
  | 'high_protein'
  | 'vegetarian'
  | 'vegan'
  | 'keto'
  | 'mediterranean'
  | 'custom';

export type CookingTimePreference = 'quick_15' | 'medium_30' | 'unlimited';

export type BudgetLevel = 'economy' | 'medium' | 'premium';

export type KitchenEquipment =
  | 'stove_pan'
  | 'oven'
  | 'air_fryer'
  | 'blender'
  | 'microwave'
  | 'grill_toaster'
  | 'steamer';

export type ThemeMode = 'system' | 'light' | 'dark';

export type ShoppingCategory =
  | 'Warzywa i owoce'
  | 'Mięso i ryby'
  | 'Nabiał i jaja'
  | 'Produkty sypkie i pieczywo'
  | 'Tłuszcze i przyprawy'
  | 'Inne';

export type FoodLogSource = 'plan' | 'text' | 'photo';

export type MealType =
  | 'breakfast'
  | 'second_breakfast'
  | 'lunch'
  | 'afternoon_snack'
  | 'dinner'
  | 'snack';

export type SnackTag = 'sweet' | 'savory' | 'fit';

export interface MacroTargets {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface UserProfile {
  id: number;
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  bodyFatPct: number | null;
  bodyCompTier: BodyCompTier;
  palMultiplier: number;
  activityDesc: string;
  goalType: GoalType;
  targetWeightKg: number;
  goalPaceKgPerWeek: number;
  dietType: DietType;
  customDietLabel?: string;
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
  dailyKcal: number;
  dailyProtein: number;
  dailyCarbs: number;
  dailyFat: number;
  updatedAt: string;
}

export type UserProfileInput = Omit<UserProfile, 'id' | 'updatedAt'>;

export interface IngredientItem {
  name: string;
  amount: number;
  unit: string;
  grams: number;
}

export interface MealPlanDay {
  id: number;
  date: string; // YYYY-MM-DD
  baseKcal: number;
  baseProtein: number;
  baseCarbs: number;
  baseFat: number;
  notes: string;
  daySuggestions: string;
}

export interface PlannedMeal {
  id: number;
  planDayId: number;
  slotIndex: number;
  scheduledTime: string;
  mealType: MealType;
  snackTags: SnackTag[];
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  prepTimeMin: number;
  equipmentUsed: string[];
  ingredients: IngredientItem[];
  instructions: string[];
  isConsumed: boolean;
  consumedLogId: number | null;
}

export interface MealPlanDayWithMeals extends MealPlanDay {
  meals: PlannedMeal[];
}

export interface FoodLog {
  id: number;
  date: string; // YYYY-MM-DD
  loggedAt: string; // ISO string
  source: FoodLogSource;
  name: string;
  description: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  isOffPlan: boolean;
  plannedMealId: number | null;
  mealType?: MealType | null;
}

export interface DailyAdjustment {
  id: number;
  date: string; // YYYY-MM-DD
  kcalDelta: number;
  proteinDelta: number;
  carbsDelta: number;
  fatDelta: number;
  reason: string;
  sourceLogId: number | null;
  createdAt: string;
}

export interface ShoppingList {
  id: number;
  title: string;
  dateRangeLabel: string;
  createdAt: string;
  sourceKey: string | null;
  totalItems: number;
  checkedItems: number;
}

export interface ShoppingItemSource {
  mealId: number;
  date: string; // YYYY-MM-DD
  mealType: MealType;
  mealName: string;
  amount: number;
  unit: string;
  grams: number;
}

export interface SourcedIngredientInput {
  ingredient: IngredientItem;
  source: ShoppingItemSource;
}

export interface ShoppingItem {
  id: number;
  listId: number;
  name: string;
  quantityText: string;
  category: ShoppingCategory;
  isChecked: boolean;
  isManual: boolean;
  sources: ShoppingItemSource[];
}

export interface EffectiveDailyTargets extends MacroTargets {
  baseKcal: number;
  baseProtein: number;
  baseCarbs: number;
  baseFat: number;
  kcalDelta: number;
  proteinDelta: number;
  carbsDelta: number;
  fatDelta: number;
  adjustments: DailyAdjustment[];
}

export interface NutritionCalculationResult {
  bmr: number;
  bmrFormula: 'katch_mcardle' | 'mifflin_st_jeor';
  tdee: number;
  dailyDelta: number;
  dailyKcal: number;
  dailyProtein: number;
  dailyCarbs: number;
  dailyFat: number;
  strictProteinMode: boolean;
  proteinPerKg: number;
  fatPerKg: number;
  carbsPerKg: number;
  safetyFloorKcal: number;
  hitSafetyFloor: boolean;
  safetyWarningPl: string | null;
  explanationPl: string;
}

export interface RolloverDayPreview {
  date: string;
  baseKcal: number;
  existingDeltaKcal: number;
  newDeltaKcal: number;
  resultingKcal: number;
  belowFloor: boolean;
}

export interface RolloverPlanResult {
  numDays: number;
  dailyKcalDelta: number;
  dailyProteinDelta: number;
  dailyCarbsDelta: number;
  dailyFatDelta: number;
  safetyFloorKcal: number;
  hasSafetyWarning: boolean;
  recommendedMinDays: number;
  warningMessagePl: string | null;
  perDayPreview: RolloverDayPreview[];
}

export interface ParsedFoodPer100 {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface ParsedFoodItem {
  name: string;
  grams: number;
  unit?: 'g' | 'ml';
  portionGramsOrMl?: number;
  per100?: ParsedFoodPer100;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface ParsedFoodResult {
  name: string;
  description: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  confidence: 'wysoka' | 'średnia' | 'niska';
  items: ParsedFoodItem[];
  notesPl?: string;
}

export interface GeneratedPlannedMeal {
  slotIndex: number;
  scheduledTime: string;
  mealType: MealType;
  snackTags: SnackTag[];
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  prepTimeMin: number;
  equipmentUsed: string[];
  ingredients: IngredientItem[];
  instructions: string[];
}

export interface GeneratedDayPlan {
  date: string;
  notes: string;
  meals: GeneratedPlannedMeal[];
}

export interface AggregatedShoppingItemInput {
  name: string;
  quantityText: string;
  category: ShoppingCategory;
  sources?: ShoppingItemSource[];
}

export interface AdaptiveReactionContext {
  date: string;
  logId: number;
  logName: string;
  deviationKcal: number;
  deviationProtein: number;
  deviationCarbs: number;
  deviationFat: number;
  replacedPlannedMealId?: number | null;
  mode: 'off_plan_log' | 'edited_log';
}
