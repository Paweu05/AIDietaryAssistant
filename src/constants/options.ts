import type {
  BodyCompTier,
  BudgetLevel,
  CookingTimePreference,
  DietType,
  GoalType,
  KitchenEquipment,
  Sex,
  ShoppingCategory,
  ThemeMode,
} from '@/src/types/models';

export const SEX_OPTIONS: { value: Sex; label: string }[] = [
  { value: 'female', label: 'Kobieta' },
  { value: 'male', label: 'Mężczyzna' },
];

export interface BodyCompTierMeta {
  value: BodyCompTier;
  label: string;
  description: string;
  maleRangeLabel: string;
  femaleRangeLabel: string;
  maleMidBf: number;
  femaleMidBf: number;
}

export const BODY_COMP_TIERS: BodyCompTierMeta[] = [
  {
    value: 'very_lean',
    label: 'Bardzo niski BF / wysportowana',
    description: 'Wyraźnie widoczne mięśnie, minimalna tkanka tłuszczowa',
    maleRangeLabel: '8–12%',
    femaleRangeLabel: '15–19%',
    maleMidBf: 10,
    femaleMidBf: 17,
  },
  {
    value: 'lean_athletic',
    label: 'Szczupła / atletyczna',
    description: 'Zarys sylwetki, dobra definicja mięśni',
    maleRangeLabel: '13–17%',
    femaleRangeLabel: '20–24%',
    maleMidBf: 15,
    femaleMidBf: 22,
  },
  {
    value: 'average',
    label: 'Średni poziom',
    description: 'Naturalna, przeciętna budowa ciała',
    maleRangeLabel: '18–23%',
    femaleRangeLabel: '25–30%',
    maleMidBf: 20,
    femaleMidBf: 27,
  },
  {
    value: 'slight_overweight',
    label: 'Lekka nadwaga',
    description: 'Widoczna dodatkowa tkanka tłuszczowa w okolicy brzucha / bioder',
    maleRangeLabel: '24–29%',
    femaleRangeLabel: '31–36%',
    maleMidBf: 26,
    femaleMidBf: 33,
  },
  {
    value: 'high_bf',
    label: 'Wysoki poziom tkanki tłuszczowej',
    description: 'Znaczny zapas tkanki tłuszczowej, duży potencjał redukcji',
    maleRangeLabel: '30%+',
    femaleRangeLabel: '37%+',
    maleMidBf: 34,
    femaleMidBf: 41,
  },
];

export interface ActivityPreset {
  pal: number;
  label: string;
  description: string;
}

export const ACTIVITY_PRESETS: ActivityPreset[] = [
  {
    pal: 1.2,
    label: 'Siedzący tryb życia',
    description: 'Praca biurowa, brak regularnych treningów',
  },
  {
    pal: 1.375,
    label: 'Lekka aktywność',
    description: '1–2 treningi lub spacery 3 razy w tygodniu',
  },
  {
    pal: 1.55,
    label: 'Umiarkowana aktywność',
    description: '3–4 treningi tygodniowo, umiarkowana liczba kroków',
  },
  {
    pal: 1.725,
    label: 'Wysoka aktywność',
    description: '5–6 intensywnych treningów w tygodniu lub praca fizyczna',
  },
  {
    pal: 1.9,
    label: 'Bardzo wysoka aktywność',
    description: 'Codzienne ciężkie treningi lub wymagająca praca fizyczna',
  },
];

export const GOAL_OPTIONS: {
  value: GoalType;
  label: string;
  description: string;
  defaultPace: number;
}[] = [
  {
    value: 'cut',
    label: 'Redukcja',
    description: 'Spalanie tłuszczu z wysokim priorytetem białka',
    defaultPace: -0.5,
  },
  {
    value: 'recomp',
    label: 'Rekompozycja',
    description: 'Jednoczesna poprawa sylwetki przy stabilnej wadze',
    defaultPace: 0,
  },
  {
    value: 'maintain',
    label: 'Utrzymanie',
    description: 'Utrzymanie obecnej masy ciała i energii',
    defaultPace: 0,
  },
  {
    value: 'bulk',
    label: 'Masa',
    description: 'Budowa mięśni z większą pulą węglowodanów',
    defaultPace: 0.25,
  },
];

export const GOAL_PACES_BY_GOAL: Record<GoalType, { value: number; label: string }[]> = {
  cut: [
    { value: -0.25, label: '-0,25 kg/tydz. (łagodna)' },
    { value: -0.5, label: '-0,5 kg/tydz. (optymalna)' },
    { value: -0.75, label: '-0,75 kg/tydz. (szybka)' },
    { value: -1.0, label: '-1,0 kg/tydz. (intensywna)' },
  ],
  recomp: [
    { value: -0.1, label: '-0,1 kg/tydz. (lekki deficyt)' },
    { value: 0, label: '0 kg/tydz. (rekompozycja / zero)' },
  ],
  maintain: [{ value: 0, label: '0 kg/tydz. (utrzymanie)' }],
  bulk: [
    { value: 0.15, label: '+0,15 kg/tydz. (bardzo czysta)' },
    { value: 0.25, label: '+0,25 kg/tydz. (optymalna)' },
    { value: 0.4, label: '+0,4 kg/tydz. (szybsza)' },
    { value: 0.5, label: '+0,5 kg/tydz. (agresywna)' },
  ],
};

export const DIET_TYPE_OPTIONS: { value: DietType; label: string }[] = [
  { value: 'standard', label: 'Standardowa' },
  { value: 'high_protein', label: 'Wysokobiałkowa' },
  { value: 'vegetarian', label: 'Wegetariańska' },
  { value: 'vegan', label: 'Wegańska' },
  { value: 'keto', label: 'Keto / Low-carb' },
  { value: 'mediterranean', label: 'Śródziemnomorska' },
  { value: 'custom', label: 'Własna' },
];

export const COMMON_ALLERGIES = [
  'Laktoza',
  'Gluten',
  'Orzechy',
  'Orzeszki ziemne',
  'Jaja',
  'Soja',
  'Ryby',
  'Skorupiaki',
  'Sezam',
];

export const COMMON_FAVORITE_FOODS = [
  'Skyr',
  'Kurczak',
  'Łosoś',
  'Jaja',
  'Płatki owsiane',
  'Awokado',
  'Ryż jaśminowy',
  'Ziemniaki',
  'Borówki',
  'Twaróg',
  'Tofu',
  'Makaron pełnoziarnisty',
];

export const COMMON_DISLIKED_FOODS = [
  'Brukselka',
  'Wątróbka',
  'Oliwki',
  'Kolendra',
  'Tuńczyk',
  'Szpinak',
  'Brokuły',
  'Kaszanka',
];

export const COOKING_TIME_OPTIONS: {
  value: CookingTimePreference;
  label: string;
  description: string;
}[] = [
  {
    value: 'quick_15',
    label: 'Szybkie (do 15 min)',
    description: 'Minimalne gotowanie, proste składniki',
  },
  {
    value: 'medium_30',
    label: 'Średnie (do 30 min)',
    description: 'Balans między smakiem a czasem',
  },
  {
    value: 'unlimited',
    label: 'Bez limitu',
    description: 'Pełne przepisy kulinarne i pieczenie',
  },
];

export const BUDGET_OPTIONS: {
  value: BudgetLevel;
  label: string;
  description: string;
}[] = [
  {
    value: 'economy',
    label: 'Ekonomiczny',
    description: 'Codzienne, przystępne produkty z popularnych marketów',
  },
  {
    value: 'medium',
    label: 'Średni',
    description: 'Dobra jakość bez zbędnego przepłacania',
  },
  {
    value: 'premium',
    label: 'Premium',
    description: 'Swobodny wybór ryb, orzechów, owoców jagodowych i eko',
  },
];

export const KITCHEN_EQUIPMENT_OPTIONS: {
  value: KitchenEquipment;
  label: string;
}[] = [
  { value: 'stove_pan', label: 'Kuchenka / patelnia' },
  { value: 'oven', label: 'Piekarnik' },
  { value: 'air_fryer', label: 'Air fryer' },
  { value: 'blender', label: 'Blender' },
  { value: 'microwave', label: 'Mikrofalówka' },
  { value: 'grill_toaster', label: 'Opiekacz / grill' },
  { value: 'steamer', label: 'Parowar' },
];

export const THEME_MODE_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'Systemowy' },
  { value: 'light', label: 'Jasny' },
  { value: 'dark', label: 'Ciemny' },
];

export const SHOPPING_CATEGORIES: ShoppingCategory[] = [
  'Warzywa i owoce',
  'Mięso i ryby',
  'Nabiał i jaja',
  'Produkty sypkie i pieczywo',
  'Tłuszcze i przyprawy',
  'Inne',
];

export const ROLLOVER_DAY_CHIPS = [1, 2, 3, 5, 7];

export const SWAP_PREFERENCE_CHIPS = [
  'Na słodko',
  'Na słono',
  'Bardziej sycące',
  'Szybsze (do 10 min)',
  'Na zimno',
  'Mniej składników',
];

export const TEXT_LOG_EXAMPLES = [
  '2 jajka na miękko, bułka grahamka i 10 g masła',
  'kebab na cienkim z kurczakiem i sosem czosnkowym',
  'skyr naturalny 150 g, banan i garść orzechów włoskich',
  'kawałek sernika i cappuccino na mleku owsianym',
];

export const LABEL_MAPS = {
  sex: Object.fromEntries(SEX_OPTIONS.map((o) => [o.value, o.label])) as Record<Sex, string>,
  goal: Object.fromEntries(GOAL_OPTIONS.map((o) => [o.value, o.label])) as Record<GoalType, string>,
  diet: Object.fromEntries(DIET_TYPE_OPTIONS.map((o) => [o.value, o.label])) as Record<
    DietType,
    string
  >,
  cookingTime: Object.fromEntries(COOKING_TIME_OPTIONS.map((o) => [o.value, o.label])) as Record<
    CookingTimePreference,
    string
  >,
  budget: Object.fromEntries(BUDGET_OPTIONS.map((o) => [o.value, o.label])) as Record<
    BudgetLevel,
    string
  >,
  equipment: Object.fromEntries(KITCHEN_EQUIPMENT_OPTIONS.map((o) => [o.value, o.label])) as Record<
    KitchenEquipment,
    string
  >,
};

export function getEquipmentLabel(key: string): string {
  return (LABEL_MAPS.equipment as Record<string, string>)[key] ?? key;
}

export function getGoalLabel(goalType: GoalType): string {
  return LABEL_MAPS.goal[goalType];
}

export function getDietLabel(dietType: DietType, customLabel?: string): string {
  if (dietType === 'custom' && customLabel?.trim()) {
    return customLabel.trim();
  }
  return LABEL_MAPS.diet[dietType];
}
