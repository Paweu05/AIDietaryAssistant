import { BODY_COMP_TIERS } from '@/src/constants/options';
import type {
  AggregatedShoppingItemInput,
  BodyCompTier,
  DailyAdjustment,
  DietType,
  EffectiveDailyTargets,
  GoalType,
  IngredientItem,
  NutritionCalculationResult,
  RolloverDayPreview,
  RolloverPlanResult,
  Sex,
  ShoppingCategory,
  ShoppingItemSource,
  SourcedIngredientInput,
  UserProfile,
} from '@/src/types/models';
import { addDays, formatPolishDaysWord } from '@/src/utils/date';

export function getSafetyFloorKcal(sex: Sex): number {
  return sex === 'female' ? 1200 : 1500;
}

export function estimateBodyFatFromTier(sex: Sex, tier: BodyCompTier): number {
  const found = BODY_COMP_TIERS.find((item) => item.value === tier) ?? BODY_COMP_TIERS[2];
  return sex === 'male' ? found.maleMidBf : found.femaleMidBf;
}

export interface BmrInput {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  bodyFatPct: number | null;
}

export function calculateBMR(input: BmrInput): {
  bmr: number;
  formula: 'katch_mcardle' | 'mifflin_st_jeor';
} {
  const weight = Math.max(30, input.weightKg);
  const height = Math.max(120, input.heightCm);
  const age = Math.max(14, input.age);

  if (input.bodyFatPct !== null && Number.isFinite(input.bodyFatPct) && input.bodyFatPct >= 5 && input.bodyFatPct <= 60) {
    const leanBodyMass = weight * (1 - input.bodyFatPct / 100);
    const bmr = 370 + 21.6 * leanBodyMass;
    return { bmr: Math.round(bmr), formula: 'katch_mcardle' };
  }

  const base = 10 * weight + 6.25 * height - 5 * age;
  const bmr = input.sex === 'male' ? base + 5 : base - 161;
  return { bmr: Math.round(bmr), formula: 'mifflin_st_jeor' };
}

export interface NutritionCalculationInput {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  bodyFatPct: number | null;
  bodyCompTier: BodyCompTier;
  palMultiplier: number;
  goalType: GoalType;
  goalPaceKgPerWeek: number;
  dietType: DietType;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function calculateNutritionTargets(
  input: NutritionCalculationInput
): NutritionCalculationResult {
  const effectiveBf =
    input.bodyFatPct !== null && Number.isFinite(input.bodyFatPct)
      ? input.bodyFatPct
      : estimateBodyFatFromTier(input.sex, input.bodyCompTier);

  const { bmr, formula } = calculateBMR({
    sex: input.sex,
    age: input.age,
    heightCm: input.heightCm,
    weightKg: input.weightKg,
    bodyFatPct: input.bodyFatPct ?? effectiveBf,
  });

  const tdee = Math.round(bmr * clamp(input.palMultiplier, 1.1, 2.3));
  const dailyDelta = Math.round((input.goalPaceKgPerWeek * 7700) / 7);
  const safetyFloorKcal = getSafetyFloorKcal(input.sex);
  const rawTargetKcal = tdee + dailyDelta;
  const hitSafetyFloor = rawTargetKcal < safetyFloorKcal;
  const targetKcal = Math.max(safetyFloorKcal, rawTargetKcal);

  const weight = Math.max(30, input.weightKg);
  const isKeto = input.dietType === 'keto';
  const isHighProteinDiet = input.dietType === 'high_protein';

  let proteinPerKg = 1.85;
  let fatPerKg = 0.85;
  let strictProteinMode = false;

  if (input.goalType === 'cut') {
    strictProteinMode = true;
    // Leaner individuals need higher g/kg protein to protect lean mass in a deficit.
    const bfBaseline = input.sex === 'male' ? 12 : 20;
    const bfSpan = 18;
    const ratio = clamp((effectiveBf - bfBaseline) / bfSpan, 0, 1);
    proteinPerKg = 2.35 - ratio * 0.35; // scales smoothly 2.35 -> 2.0 g/kg
    if (isHighProteinDiet) {
      proteinPerKg = Math.min(2.4, proteinPerKg + 0.05);
    }
    proteinPerKg = clamp(proteinPerKg, 2.0, 2.4);
    fatPerKg = 0.75; // hormonal health floor ~0.7-0.8 g/kg
  } else if (input.goalType === 'bulk') {
    strictProteinMode = false;
    proteinPerKg = isHighProteinDiet ? 1.8 : 1.7;
    const targetFatFromPct = (targetKcal * 0.26) / 9 / weight;
    fatPerKg = clamp(targetFatFromPct, 0.85, 1.25);
  } else if (input.goalType === 'recomp') {
    strictProteinMode = false;
    proteinPerKg = isHighProteinDiet ? 2.1 : 2.0;
    fatPerKg = 0.85;
  } else {
    // maintain
    strictProteinMode = false;
    proteinPerKg = isHighProteinDiet ? 2.0 : 1.85;
    fatPerKg = 0.85;
  }

  let dailyProtein = Math.round(weight * proteinPerKg);
  let dailyFat = Math.max(Math.round(weight * 0.7), Math.round(weight * fatPerKg));
  let dailyCarbs = 0;

  if (isKeto) {
    dailyCarbs = 35;
    const remainingForFat = targetKcal - dailyProtein * 4 - dailyCarbs * 4;
    dailyFat = Math.max(Math.round(weight * 0.8), Math.round(remainingForFat / 9));
  } else {
    const remainingForCarbs = targetKcal - dailyProtein * 4 - dailyFat * 9;
    if (remainingForCarbs < 0) {
      // Ensure non-negative carbs without violating strict protein priority on cut
      const minCarbs = 30;
      const availableForFat = targetKcal - dailyProtein * 4 - minCarbs * 4;
      dailyFat = Math.max(Math.round(weight * 0.65), Math.round(availableForFat / 9));
      const adjustedRemaining = targetKcal - dailyProtein * 4 - dailyFat * 9;
      dailyCarbs = Math.max(0, Math.round(adjustedRemaining / 4));
    } else {
      dailyCarbs = Math.round(remainingForCarbs / 4);
    }
  }

  let reconciledKcal = dailyProtein * 4 + dailyCarbs * 4 + dailyFat * 9;
  if (hitSafetyFloor && reconciledKcal < safetyFloorKcal) {
    dailyCarbs += Math.ceil((safetyFloorKcal - reconciledKcal) / 4);
    reconciledKcal = dailyProtein * 4 + dailyCarbs * 4 + dailyFat * 9;
  }
  let safetyWarningPl: string | null = null;
  if (hitSafetyFloor) {
    safetyWarningPl = `Obliczony cel (${rawTargetKcal} kcal) był poniżej bezpiecznego minimum (${safetyFloorKcal} kcal), dlatego został automatycznie podniesiony. Rozważ łagodniejsze tempo redukcji.`;
  } else if (reconciledKcal < bmr) {
    safetyWarningPl = `Cel dzienny (${reconciledKcal} kcal) jest niższy niż Twoje BMR (${bmr} kcal). Przy dłuższym okresie warto rozważyć wolniejsze tempo (${input.goalPaceKgPerWeek + 0.25} kg/tydz.).`;
  }

  const formulaLabel =
    formula === 'katch_mcardle' ? 'Katch-McArdle (z uwzględnieniem % BF)' : 'Mifflin-St Jeor';

  const goalSummaryPl =
    input.goalType === 'cut'
      ? `Tryb redukcji: włączono ścisłą ochronę białka (${(dailyProtein / weight).toFixed(1)} g/kg), tłuszcze ustawiono na zdrowe minimum (${(dailyFat / weight).toFixed(2)} g/kg), a pozostałą pulę przydzielono do węglowodanów.`
      : input.goalType === 'bulk'
        ? `Tryb budowy masy: umiarkowana ilość białka (${(dailyProtein / weight).toFixed(1)} g/kg) oraz wysoki udział węglowodanów i zdrowych tłuszczów ułatwiają trening i realizację nadwyżki.`
        : input.goalType === 'recomp'
          ? `Tryb rekompozycji: podwyższone białko (${(dailyProtein / weight).toFixed(1)} g/kg) wspiera jednoczesną ochronę mięśni i poprawę składu sylwetki.`
          : `Tryb utrzymania: zbilansowany podział makroskładników (${(dailyProtein / weight).toFixed(1)} g/kg białka) pod stabilną energię w ciągu dnia.`;

  const explanationPl = `BMR (${formulaLabel}): ${bmr} kcal • TDEE (PAL ${input.palMultiplier}): ${tdee} kcal. ${goalSummaryPl}${
    isKeto ? ' Zastosowano limit węglowodanów dla diety keto / low-carb (ok. 35 g).' : ''
  }`;

  return {
    bmr,
    bmrFormula: formula,
    tdee,
    dailyDelta,
    dailyKcal: reconciledKcal,
    dailyProtein,
    dailyCarbs,
    dailyFat,
    strictProteinMode,
    proteinPerKg: Number((dailyProtein / weight).toFixed(2)),
    fatPerKg: Number((dailyFat / weight).toFixed(2)),
    carbsPerKg: Number((dailyCarbs / weight).toFixed(2)),
    safetyFloorKcal,
    hitSafetyFloor,
    safetyWarningPl,
    explanationPl,
  };
}

export function computeEffectiveTargets(
  profile: UserProfile,
  adjustments: DailyAdjustment[]
): EffectiveDailyTargets {
  const kcalDelta = adjustments.reduce((sum, item) => sum + item.kcalDelta, 0);
  const proteinDelta = adjustments.reduce((sum, item) => sum + item.proteinDelta, 0);
  const carbsDelta = adjustments.reduce((sum, item) => sum + item.carbsDelta, 0);
  const fatDelta = adjustments.reduce((sum, item) => sum + item.fatDelta, 0);

  return {
    baseKcal: profile.dailyKcal,
    baseProtein: profile.dailyProtein,
    baseCarbs: profile.dailyCarbs,
    baseFat: profile.dailyFat,
    kcalDelta: Math.round(kcalDelta),
    proteinDelta: Math.round(proteinDelta),
    carbsDelta: Math.round(carbsDelta),
    fatDelta: Math.round(fatDelta),
    kcal: Math.max(800, Math.round(profile.dailyKcal + kcalDelta)),
    protein: Math.max(0, Math.round(profile.dailyProtein + proteinDelta)),
    carbs: Math.max(0, Math.round(profile.dailyCarbs + carbsDelta)),
    fat: Math.max(0, Math.round(profile.dailyFat + fatDelta)),
    adjustments,
  };
}

export interface RolloverPlanInput {
  profile: UserProfile;
  startDate: string; // today YYYY-MM-DD (rollover starts tomorrow)
  deviationKcal: number; // positive = surplus, negative = deficit
  deviationProtein: number;
  deviationCarbs: number;
  deviationFat: number;
  numDays: number;
  existingAdjustmentsByDate: Record<string, number>; // existing kcal delta per YYYY-MM-DD
}

export function computeRolloverPlan(input: RolloverPlanInput): RolloverPlanResult {
  const numDays = Math.max(1, Math.min(30, Math.round(input.numDays)));
  const dailyKcalDelta = Math.round(-input.deviationKcal / numDays);

  let dailyProteinDelta = 0;
  let dailyCarbsDelta = 0;
  let dailyFatDelta = 0;

  if (dailyKcalDelta < 0) {
    // Trimming calories in future days
    const kcalToCut = Math.abs(dailyKcalDelta);
    if (input.profile.strictProteinMode) {
      // Strictly preserve daily protein on cutting
      dailyProteinDelta = 0;
      const fatShareKcal = kcalToCut * 0.3;
      const maxFatCut = Math.max(0, input.profile.dailyFat - Math.round(input.profile.weightKg * 0.65));
      dailyFatDelta = -Math.min(maxFatCut, Math.round(fatShareKcal / 9));
      const remainingKcalToCut = Math.max(0, kcalToCut - Math.abs(dailyFatDelta) * 9);
      dailyCarbsDelta = -Math.round(remainingKcalToCut / 4);
    } else {
      dailyProteinDelta = 0;
      const fatShareKcal = kcalToCut * 0.32;
      dailyFatDelta = -Math.round(fatShareKcal / 9);
      const remainingKcalToCut = Math.max(0, kcalToCut - Math.abs(dailyFatDelta) * 9);
      dailyCarbsDelta = -Math.round(remainingKcalToCut / 4);
    }
  } else if (dailyKcalDelta > 0) {
    // Adding back a deficit in future days
    const kcalToAdd = dailyKcalDelta;
    if (input.profile.strictProteinMode && input.deviationProtein < -10) {
      dailyProteinDelta = Math.min(25, Math.round(-input.deviationProtein / numDays));
    }
    const remaining = Math.max(0, kcalToAdd - dailyProteinDelta * 4);
    dailyFatDelta = Math.round((remaining * 0.25) / 9);
    const carbsRemaining = Math.max(0, remaining - dailyFatDelta * 9);
    dailyCarbsDelta = Math.round(carbsRemaining / 4);
  }

  const { bmr } = calculateBMR({
    sex: input.profile.sex,
    age: input.profile.age,
    heightCm: input.profile.heightCm,
    weightKg: input.profile.weightKg,
    bodyFatPct:
      input.profile.bodyFatPct ??
      estimateBodyFatFromTier(input.profile.sex, input.profile.bodyCompTier),
  });
  const sexFloor = getSafetyFloorKcal(input.profile.sex);
  const safetyFloorKcal = Math.max(sexFloor, bmr);

  const perDayPreview: RolloverDayPreview[] = [];
  let hasSafetyWarning = false;

  for (let i = 1; i <= numDays; i += 1) {
    const date = addDays(input.startDate, i);
    const existingDeltaKcal = input.existingAdjustmentsByDate[date] ?? 0;
    const resultingKcal = Math.round(input.profile.dailyKcal + existingDeltaKcal + dailyKcalDelta);
    const belowFloor = resultingKcal < safetyFloorKcal;
    if (belowFloor) hasSafetyWarning = true;
    perDayPreview.push({
      date,
      baseKcal: input.profile.dailyKcal,
      existingDeltaKcal,
      newDeltaKcal: dailyKcalDelta,
      resultingKcal,
      belowFloor,
    });
  }

  let recommendedMinDays = numDays;
  if (hasSafetyWarning && dailyKcalDelta < 0) {
    const maxSafeCutPerDay = Math.max(50, input.profile.dailyKcal - sexFloor);
    recommendedMinDays = Math.min(
      14,
      Math.max(numDays + 1, Math.ceil(Math.abs(input.deviationKcal) / maxSafeCutPerDay))
    );
  }

  let warningMessagePl: string | null = null;
  if (hasSafetyWarning) {
    const minResult = Math.min(...perDayPreview.map((d) => d.resultingKcal));
    const hitsHardFloor = minResult < sexFloor;
    warningMessagePl = hitsHardFloor
      ? `Uwaga: przy rozłożeniu na ${formatPolishDaysWord(numDays)} dzienny limit spadnie do ${minResult} kcal (poniżej bezpiecznego minimum ${sexFloor} kcal). Zalecamy rozłożenie na co najmniej ${formatPolishDaysWord(recommendedMinDays)}.`
      : `Uwaga: dzienny limit spadnie do ${minResult} kcal, czyli poniżej Twojego BMR (${bmr} kcal). Możesz bezpiecznie rozłożyć korektę na ${formatPolishDaysWord(recommendedMinDays)}.`;
  }

  return {
    numDays,
    dailyKcalDelta,
    dailyProteinDelta,
    dailyCarbsDelta,
    dailyFatDelta,
    safetyFloorKcal,
    hasSafetyWarning,
    recommendedMinDays,
    warningMessagePl,
    perDayPreview,
  };
}

export function shouldTriggerAdaptiveReaction(
  deviationKcal: number,
  deviationProtein: number,
  deviationCarbs: number,
  deviationFat: number
): boolean {
  return (
    Math.abs(deviationKcal) >= 100 ||
    Math.abs(deviationProtein) >= 18 ||
    Math.abs(deviationCarbs) >= 28 ||
    Math.abs(deviationFat) >= 12
  );
}

const CATEGORY_KEYWORDS: { category: ShoppingCategory; keywords: string[] }[] = [
  {
    category: 'Mięso i ryby',
    keywords: [
      'kurczak',
      'indyk',
      'wołow',
      'wieprz',
      'łosoś',
      'tuńczyk',
      'dorsz',
      'pstrąg',
      'krewet',
      'ryb',
      'szynk',
      'polędwic',
      'mięs',
      'boczek',
      'kabanos',
      'makrel',
    ],
  },
  {
    category: 'Nabiał i jaja',
    keywords: [
      'skyr',
      'jogurt',
      'twaróg',
      'ser',
      'mozzarell',
      'feta',
      'parmezan',
      'mleko',
      'kefir',
      'maślank',
      'śmietan',
      'jajk',
      'jajo',
      'jaja',
      'masło',
      'serek',
      'ricott',
      'halloumi',
      'odżywka białkowa',
      'whey',
    ],
  },
  {
    category: 'Warzywa i owoce',
    keywords: [
      'pomidor',
      'ogórek',
      'papryk',
      'cebul',
      'czosnek',
      'sałat',
      'szpinak',
      'rukol',
      'brokuł',
      'kalafior',
      'cukini',
      'bakłażan',
      'marchew',
      'ziemniak',
      'batat',
      'awokado',
      'banan',
      'jabłk',
      'borówk',
      'truskawk',
      'malin',
      'jagod',
      'cytryn',
      'limonk',
      'pomarańcz',
      'gruszk',
      'pieprz',
      'pieczark',
      'kapust',
      'burak',
      'seler',
      'por',
      'szczypior',
      'pietruszk',
      'koper',
      'bazyli',
      'imbir',
      'winogron',
      'kiwi',
      'mango',
      'ananas',
      'fasolk',
      'groszek',
      'kukurydz',
    ],
  },
  {
    category: 'Produkty sypkie i pieczywo',
    keywords: [
      'ryż',
      'makaron',
      'kasza',
      'płatki',
      'owsian',
      'chleb',
      'bułk',
      'pieczyw',
      'tortill',
      'mąka',
      'chrupki',
      'granola',
      'soczewic',
      'ciecierzyc',
      'fasola',
      'komos',
      'quinoa',
      'kuskus',
      'orzech',
      'migdał',
      'pestk',
      'siemię',
      'chia',
      'kak',
      'otręb',
      'wafle',
      'miód',
    ],
  },
  {
    category: 'Tłuszcze i przyprawy',
    keywords: [
      'oliwa',
      'olej',
      'masło orzechowe',
      'tahini',
      'sos',
      'musztard',
      'ocet',
      'sól',
      'przypraw',
      'kurkum',
      'cynamon',
      'curry',
      'oregano',
      'tymian',
      'rozmaryn',
      'papryka słodka',
      'papryka wędzona',
      'pieprz czarny',
      'majonez',
      'pesto',
      'passat',
      'koncentrat',
      'bulion',
      'erytrytol',
      'słodzik',
    ],
  },
];

export function guessShoppingCategory(name: string): ShoppingCategory {
  const lower = name.toLowerCase();
  // Match peanut butter before generic nuts
  if (lower.includes('masło orzechowe')) return 'Tłuszcze i przyprawy';
  // Match ground/black pepper spice before bell pepper
  if (lower.includes('pieprz') && !lower.includes('papryk')) return 'Tłuszcze i przyprawy';

  for (const group of CATEGORY_KEYWORDS) {
    if (group.keywords.some((kw) => lower.includes(kw))) {
      return group.category;
    }
  }
  return 'Inne';
}

export function deterministicAggregateIngredients(
  ingredients: IngredientItem[]
): AggregatedShoppingItemInput[] {
  const grouped = new Map<
    string,
    {
      name: string;
      totalGrams: number;
      totalAmount: number;
      unit: string;
      sameUnit: boolean;
      category: ShoppingCategory;
    }
  >();

  for (const item of ingredients) {
    const cleanName = item.name.trim();
    if (!cleanName) continue;
    const key = cleanName.toLowerCase().replace(/\s+/g, ' ');
    const unit = (item.unit || 'g').trim().toLowerCase();
    const existing = grouped.get(key);

    if (!existing) {
      grouped.set(key, {
        name: cleanName.charAt(0).toUpperCase() + cleanName.slice(1),
        totalGrams: Math.max(0, Number(item.grams) || 0),
        totalAmount: Math.max(0, Number(item.amount) || 0),
        unit,
        sameUnit: true,
        category: guessShoppingCategory(cleanName),
      });
    } else {
      existing.totalGrams += Math.max(0, Number(item.grams) || 0);
      if (existing.sameUnit && existing.unit === unit) {
        existing.totalAmount += Math.max(0, Number(item.amount) || 0);
      } else {
        existing.sameUnit = false;
      }
    }
  }

  return Array.from(grouped.values()).map((entry) => {
    let quantityText = '';
    if (entry.totalGrams > 0) {
      const roundedGrams = Math.round(entry.totalGrams);
      if (entry.sameUnit && entry.unit !== 'g' && entry.unit !== 'gram' && entry.totalAmount > 0) {
        const roundedAmount = Number(entry.totalAmount.toFixed(1));
        quantityText = `${roundedAmount} ${entry.unit} (ok. ${roundedGrams} g)`;
      } else {
        quantityText = `${roundedGrams} g`;
      }
    } else if (entry.totalAmount > 0) {
      quantityText = `${Number(entry.totalAmount.toFixed(1))} ${entry.unit}`;
    } else {
      quantityText = 'wg potrzeby';
    }

    return {
      name: entry.name,
      quantityText,
      category: entry.category,
    };
  });
}

export function deterministicAggregateSourcedIngredients(
  entries: SourcedIngredientInput[]
): AggregatedShoppingItemInput[] {
  const grouped = new Map<
    string,
    {
      name: string;
      totalGrams: number;
      totalAmount: number;
      unit: string;
      sameUnit: boolean;
      category: ShoppingCategory;
      sources: ShoppingItemSource[];
    }
  >();

  for (const entry of entries) {
    const item = entry.ingredient;
    const cleanName = item.name.trim();
    if (!cleanName) continue;
    const key = cleanName.toLowerCase().replace(/\s+/g, ' ');
    const unit = (item.unit || 'g').trim().toLowerCase();
    const existing = grouped.get(key);

    if (!existing) {
      grouped.set(key, {
        name: cleanName.charAt(0).toUpperCase() + cleanName.slice(1),
        totalGrams: Math.max(0, Number(item.grams) || 0),
        totalAmount: Math.max(0, Number(item.amount) || 0),
        unit,
        sameUnit: true,
        category: guessShoppingCategory(cleanName),
        sources: [entry.source],
      });
    } else {
      existing.totalGrams += Math.max(0, Number(item.grams) || 0);
      if (existing.sameUnit && existing.unit === unit) {
        existing.totalAmount += Math.max(0, Number(item.amount) || 0);
      } else {
        existing.sameUnit = false;
      }
      existing.sources.push(entry.source);
    }
  }

  return Array.from(grouped.values()).map((entry) => {
    let quantityText = '';
    if (entry.totalGrams > 0) {
      const roundedGrams = Math.round(entry.totalGrams);
      if (entry.sameUnit && entry.unit !== 'g' && entry.unit !== 'gram' && entry.totalAmount > 0) {
        const roundedAmount = Number(entry.totalAmount.toFixed(1));
        quantityText = `${roundedAmount} ${entry.unit} (ok. ${roundedGrams} g)`;
      } else {
        quantityText = `${roundedGrams} g`;
      }
    } else if (entry.totalAmount > 0) {
      quantityText = `${Number(entry.totalAmount.toFixed(1))} ${entry.unit}`;
    } else {
      quantityText = 'wg potrzeby';
    }

    return {
      name: entry.name,
      quantityText,
      category: entry.category,
      sources: entry.sources,
    };
  });
}
