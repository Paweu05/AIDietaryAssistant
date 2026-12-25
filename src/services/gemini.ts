import {
  buildMealSlotPlan,
  getDietLabel,
  getEquipmentLabel,
  getGoalLabel,
  getMealTypeLabel,
  inferMealTypeFromSlot,
  LABEL_MAPS,
  normalizeMealType,
  SHOPPING_CATEGORIES,
  SNACK_TAG_OPTIONS,
} from '@/src/constants/options';
import { getEffectiveApiKey } from '@/src/services/apiKeyStorage';
import type {
  AggregatedShoppingItemInput,
  GeneratedDayPlan,
  GeneratedPlannedMeal,
  IngredientItem,
  MacroTargets,
  MealType,
  ParsedFoodResult,
  PlannedMeal,
  ShoppingCategory,
  ShoppingItemSource,
  SnackTag,
  SourcedIngredientInput,
  UserProfile,
} from '@/src/types/models';
import {
  deterministicAggregateIngredients,
  deterministicAggregateSourcedIngredients,
} from '@/src/utils/nutrition';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_INTERACTIONS_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/interactions';

const DEFAULT_TIMEOUT_MS = 45000;
const PLAN_TIMEOUT_MS = 90000;

export type GeminiErrorCode =
  | 'missing_key'
  | 'invalid_key'
  | 'quota_exceeded'
  | 'network'
  | 'timeout'
  | 'invalid_response'
  | 'api_error';

export class GeminiApiError extends Error {
  code: GeminiErrorCode;
  status?: number;

  constructor(code: GeminiErrorCode, messagePl: string, status?: number) {
    super(messagePl);
    this.name = 'GeminiApiError';
    this.code = code;
    this.status = status;
  }
}

type GeminiInputPart =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mime_type: string };

type GeminiInteractionInput = string | GeminiInputPart[];

interface GeminiInteractionRequest {
  model: string;
  input: GeminiInteractionInput;
  system_instruction?: string;
  response_format?: {
    type: 'text';
    mime_type: 'application/json';
    schema: Record<string, unknown>;
  };
  generation_config?: {
    temperature?: number;
    max_output_tokens?: number;
  };
}

interface GeminiOutputBlock {
  type?: string;
  text?: string;
}

interface GeminiInteractionStep {
  type?: string;
  content?: GeminiOutputBlock[];
}

interface GeminiInteractionResponse {
  id?: string;
  name?: string;
  model?: string;
  status?: string;
  outputs?: GeminiOutputBlock[];
  steps?: GeminiInteractionStep[];
  output_text?: string;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

const SYSTEM_INSTRUCTION_PL = `Jesteś doświadczonym polskim dietetykiem klinicznym i kucharzem.
ZASADY OBOWIĄZKOWE:
1. Cała odpowiedź (nazwy potraw, opisy, składniki, instrukcje, notatki, kategorie) MUSI być w naturalnym, poprawnym języku polskim.
2. Używaj realistycznych produktów dostępnych w polskich sklepach (np. skyr naturalny, twaróg, kasza gryczana, płatki owsiane, pierś z kurczaka, łosoś, chleb żytni, oliwa z oliwek) i jednostek metrycznych (g, ml, szt., łyżka, łyżeczka, garść, szklanka).
3. Alergie i nietolerancje użytkownika są BEZWZGLĘDNYM ograniczeniem zdrowotnym — nigdy nie dodawaj zakazanych składników ani ich pochodnych.
4. Produkty nielubiane / wykluczone są BEZWZGLĘDNYM zakazem — unikaj ich w 100%.
5. Używaj WYŁĄCZNIE sprzętu kuchennego wskazanego przez użytkownika.
6. Szanuj kalorie i makroskładniki tak dokładnie, jak to możliwe (kcal ≈ 4*białko + 4*węglowodany + 9*tłuszcz; suma składników musi odpowiadać podanym makro).
7. Zawsze twórz kompletne, apetyczne i realistyczne posiłki (nigdy „goła bułka + mięso” — zawsze uwzględniaj warzywa/dodatki, sosy/dressingi, tłuszcz do smażenia, przyprawy oraz napoje wliczane do bilansu).
8. Zwracaj wyłącznie poprawny obiekt JSON zgodny ze schematem.`;

const MEAL_REALISM_RULES_PL = `ZASADY REALIZMU I KOMPLETNOŚCI POSIŁKÓW (BARDZO WAŻNE):
- Każdy posiłek musi być pełnowartościowy, smaczny i kompletny — NIGDY nie podawaj „gołych” dań typu sama bułka + mięso albo sam ryż + kurczak.
- WARZYWA I DODATKI: Każdy wytrawny posiłek musi zawierać warzywa / surówkę / dodatki (np. sałata, rukola, pomidor, ogórek kiszony lub świeży, cebula, papryka, kukurydza), a posiłek słodki — owoce lub dodatki smakowe (np. borówki, banan, cynamon, masło orzechowe, orzechy).
- SOSY, DRESSINGI I PRZYPRAWY: Zawsze dodawaj dopasowany sos lub dressing (np. sos czosnkowy na jogurcie naturalnym / skyrze, musztarda, ketchup bez cukru, winegret z oliwy i soku z cytryny, pesto, sos sojowy, tahini) oraz praktyczne przyprawy (sól, pieprz, zioła prowansalskie, papryka wędzona, czosnek granulowany).
- TŁUSZCZ DO SMAŻENIA / PIECZENIA: Jeśli potrawa wymaga smażenia lub pieczenia, wpisz olej, oliwę z oliwek lub masło klarowane jako osobny składnik z dokładną gramaturą (np. 5–10 g) i wlicz jego kcal oraz tłuszcz do posiłku.
- NAPOJE: Uwzględniaj naturalne napoje jako realne pozycje na liście składników (np. przy śniadaniu kawa z mlekiem lub napojem roślinnym — zgodnym z alergiami/dietą — albo herbata; do pozostałych posiłków np. woda z cytryną, herbata lub napój zero kcal). Wszelkie kalorie i makro z napojów (np. mleko do kawy, sok, napój roślinny) MUSZĄ być wliczone w bilans posiłku i całego dnia.`;

function formatProfileConstraintsForPrompt(profile: UserProfile): string {
  const equipmentLabels =
    profile.equipment.length > 0
      ? profile.equipment.map((eq) => getEquipmentLabel(eq)).join(', ')
      : 'Kuchenka / patelnia';

  const allergies = profile.allergies.length > 0 ? profile.allergies.join(', ') : 'brak';
  const favorites = profile.favorites.length > 0 ? profile.favorites.join(', ') : 'brak szczególnych';
  const dislikes = profile.dislikes.length > 0 ? profile.dislikes.join(', ') : 'brak';
  const mealTimes =
    profile.mealTimes.length > 0 ? profile.mealTimes.join(', ') : '08:00, 12:30, 16:30, 20:00';

  return [
    `Cel użytkownika: ${getGoalLabel(profile.goalType)} (tempo: ${profile.goalPaceKgPerWeek > 0 ? '+' : ''}${profile.goalPaceKgPerWeek} kg/tydz., obecna waga: ${profile.weightKg} kg, docelowa: ${profile.targetWeightKg} kg).`,
    `Typ diety: ${getDietLabel(profile.dietType, profile.customDietLabel)}.`,
    `Alergie i nietolerancje (ZAKAZ): ${allergies}.`,
    `Produkty nielubiane / wykluczone (ZAKAZ): ${dislikes}.`,
    `Ulubione produkty (preferuj): ${favorites}.`,
    `Liczba posiłków dziennie: ${profile.mealCount} (pory: ${mealTimes}).`,
    `Czas na gotowanie: ${LABEL_MAPS.cookingTime[profile.cookingTime]}.`,
    `Budżet: ${LABEL_MAPS.budget[profile.budget]}.`,
    `Dostępny sprzęt kuchenny (TYLKO TEN): ${equipmentLabels}.`,
    `Tryb ścisłej ochrony białka: ${profile.strictProteinMode ? 'TAK (priorytet bezwzględny)' : 'NIE (bardziej elastycznie)'}.`,
  ].join('\n');
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

function parseJsonSafely<T>(rawText: string): T {
  const cleaned = stripJsonCodeFences(rawText);
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        // fall through
      }
    }
    console.error('[Gemini API] JSON parse error:', rawText.slice(0, 500));
    throw new GeminiApiError(
      'invalid_response',
      'Otrzymano niepoprawny format odpowiedzi od AI. Spróbuj ponownie.'
    );
  }
}

function extractInteractionText(data: GeminiInteractionResponse): string {
  // 1. Primary Interactions API shape: outputs[] (skip thought blocks)
  if (Array.isArray(data.outputs)) {
    const textFromOutputs = data.outputs
      .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text ?? '')
      .join('')
      .trim();
    if (textFromOutputs) {
      return textFromOutputs;
    }
  }

  // 2. Step-based shape: steps[].content[] inside model_output steps
  if (Array.isArray(data.steps)) {
    const textFromSteps = data.steps
      .filter((step) => step && step.type === 'model_output' && Array.isArray(step.content))
      .flatMap((step) => step.content ?? [])
      .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text ?? '')
      .join('')
      .trim();
    if (textFromSteps) {
      return textFromSteps;
    }
  }

  // 3. Fallback flat field
  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return data.output_text.trim();
  }

  return '';
}

async function callGeminiInteraction(
  payload: GeminiInteractionRequest,
  options?: { apiKeyOverride?: string; timeoutMs?: number }
): Promise<{ raw: GeminiInteractionResponse; text: string }> {
  let apiKey = options?.apiKeyOverride?.trim() || '';
  if (!apiKey) {
    const effective = await getEffectiveApiKey();
    apiKey = effective.key ?? '';
  }

  if (!apiKey) {
    throw new GeminiApiError(
      'missing_key',
      'Brak klucza API Gemini. Dodaj go w zakładce Profil → Klucz API Gemini.'
    );
  }

  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timeoutHandle);
    if (error instanceof Error && error.name === 'AbortError') {
      throw new GeminiApiError(
        'timeout',
        'Przekroczono czas oczekiwania na odpowiedź Gemini AI. Sprawdź połączenie i spróbuj ponownie.'
      );
    }
    throw new GeminiApiError(
      'network',
      'Brak połączenia z internetem lub nie udało się połączyć z Gemini API.'
    );
  } finally {
    clearTimeout(timeoutHandle);
  }

  const rawText = await response.text();
  if (!response.ok) {
    console.error('[Gemini API]', response.status, rawText.slice(0, 500));
    throw new Error(`HTTP ${response.status}: ${rawText.slice(0, 300)}`);
  }

  const data = parseJsonSafely<GeminiInteractionResponse>(rawText);
  if (data.status === 'failed' || data.error) {
    const detail = data.error?.message ?? rawText.slice(0, 300);
    console.error('[Gemini API] Failed interaction:', response.status, detail);
    throw new Error(`HTTP ${response.status}: ${detail}`);
  }

  const text = extractInteractionText(data);
  if (!text) {
    throw new GeminiApiError(
      'invalid_response',
      'Gemini AI zwróciło pustą odpowiedź. Spróbuj ponownie.'
    );
  }

  return { raw: data, text };
}

async function callGeminiJson<T>(
  params: {
    input: GeminiInteractionInput;
    schema: Record<string, unknown>;
    systemInstruction?: string;
    temperature?: number;
    maxOutputTokens?: number;
    model?: string;
  },
  options?: { apiKeyOverride?: string; timeoutMs?: number }
): Promise<T> {
  const payload: GeminiInteractionRequest = {
    model: params.model ?? DEFAULT_GEMINI_MODEL,
    input: params.input,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: params.schema,
    },
  };

  if (params.systemInstruction) {
    payload.system_instruction = params.systemInstruction;
  }

  const generationConfig: NonNullable<GeminiInteractionRequest['generation_config']> = {};
  if (typeof params.temperature === 'number') {
    generationConfig.temperature = params.temperature;
  }
  if (typeof params.maxOutputTokens === 'number') {
    generationConfig.max_output_tokens = params.maxOutputTokens;
  }
  if (Object.keys(generationConfig).length > 0) {
    payload.generation_config = generationConfig;
  }

  const { text } = await callGeminiInteraction(payload, options);
  return parseJsonSafely<T>(text);
}

const MEAL_SCHEMA = {
  type: 'object',
  properties: {
    slotIndex: { type: 'integer' },
    scheduledTime: { type: 'string' },
    mealType: {
      type: 'string',
      enum: ['breakfast', 'second_breakfast', 'lunch', 'afternoon_snack', 'dinner', 'snack'],
    },
    snackTags: {
      type: 'array',
      items: {
        type: 'string',
        enum: ['sweet', 'savory', 'fit'],
      },
    },
    name: { type: 'string' },
    kcal: { type: 'integer' },
    protein: { type: 'integer' },
    carbs: { type: 'integer' },
    fat: { type: 'integer' },
    prepTimeMin: { type: 'integer' },
    equipmentUsed: {
      type: 'array',
      items: { type: 'string' },
    },
    ingredients: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          amount: { type: 'number' },
          unit: { type: 'string' },
          grams: { type: 'integer' },
        },
        required: ['name', 'amount', 'unit', 'grams'],
      },
    },
    instructions: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: [
    'slotIndex',
    'scheduledTime',
    'mealType',
    'snackTags',
    'name',
    'kcal',
    'protein',
    'carbs',
    'fat',
    'prepTimeMin',
    'equipmentUsed',
    'ingredients',
    'instructions',
  ],
};

const ALCOHOL_KEYWORD_REGEX =
  /\b(wódka|wódki|wodka|piwo|piwa|wino|wina|whisky|whiskey|alkohol|gin|rum|cydr|prosecco|likier|szampan|tequila|brandy|koniak|drink|drinki)\b/i;

function isLikelyAlcohol(label: string): boolean {
  return ALCOHOL_KEYWORD_REGEX.test(label);
}

function applyAtwaterSanityCheck(
  kcal: number,
  protein: number,
  carbs: number,
  fat: number,
  label: string
): { kcal: number; corrected: boolean } {
  const safeKcal = Math.max(0, Number.isFinite(kcal) ? kcal : 0);
  const safeP = Math.max(0, Number.isFinite(protein) ? protein : 0);
  const safeC = Math.max(0, Number.isFinite(carbs) ? carbs : 0);
  const safeF = Math.max(0, Number.isFinite(fat) ? fat : 0);
  const atwaterKcal = Math.round(4 * safeP + 4 * safeC + 9 * safeF);

  if (atwaterKcal === 0) {
    if (safeKcal > 15 && !isLikelyAlcohol(label)) {
      console.log(
        `[Gemini API] Atwater kcal correction for "${label}": ${Math.round(safeKcal)} -> 0 kcal (macros are 0)`
      );
      return { kcal: 0, corrected: true };
    }
    return { kcal: Math.round(safeKcal), corrected: false };
  }

  const relDiff = Math.abs(safeKcal - atwaterKcal) / atwaterKcal;
  if (relDiff > 0.15 && !(isLikelyAlcohol(label) && safeKcal > atwaterKcal)) {
    console.log(
      `[Gemini API] Atwater kcal correction for "${label}": ${Math.round(safeKcal)} -> ${atwaterKcal} kcal (P:${safeP.toFixed(1)} C:${safeC.toFixed(1)} F:${safeF.toFixed(1)}, diff ${(relDiff * 100).toFixed(1)}%)`
    );
    return { kcal: atwaterKcal, corrected: true };
  }

  return { kcal: Math.round(safeKcal), corrected: false };
}

const VALID_SNACK_TAGS: SnackTag[] = ['sweet', 'savory', 'fit'];

function sanitizeMeal(
  raw: GeneratedPlannedMeal,
  fallbackSlot: number,
  fallbackTime: string,
  fallbackMealType?: MealType,
  totalSlots = 4
): GeneratedPlannedMeal {
  const ingredients: IngredientItem[] = Array.isArray(raw.ingredients)
    ? raw.ingredients
        .filter((item) => item && typeof item.name === 'string' && item.name.trim().length > 0)
        .map((item) => ({
          name: item.name.trim(),
          amount: Number.isFinite(item.amount) ? Number(item.amount) : 1,
          unit: typeof item.unit === 'string' && item.unit.trim() ? item.unit.trim() : 'g',
          grams: Math.max(0, Math.round(Number(item.grams) || 0)),
        }))
    : [];

  const mealType: MealType =
    normalizeMealType(raw.mealType) ??
    fallbackMealType ??
    inferMealTypeFromSlot(fallbackSlot, totalSlots, fallbackTime);

  const isSnackSlot = mealType === 'snack' || mealType === 'afternoon_snack';
  const snackTags: SnackTag[] =
    isSnackSlot && Array.isArray(raw.snackTags)
      ? Array.from(new Set(raw.snackTags.filter((tag) => VALID_SNACK_TAGS.includes(tag))))
      : [];

  const name = raw.name?.trim() || `Posiłek ${fallbackSlot + 1}`;
  const protein = Math.max(0, Math.round(Number(raw.protein) || 0));
  const carbs = Math.max(0, Math.round(Number(raw.carbs) || 0));
  const fat = Math.max(0, Math.round(Number(raw.fat) || 0));
  const checked = applyAtwaterSanityCheck(Number(raw.kcal) || 0, protein, carbs, fat, name);

  return {
    slotIndex: Number.isInteger(raw.slotIndex) ? raw.slotIndex : fallbackSlot,
    scheduledTime: raw.scheduledTime?.trim() || fallbackTime,
    mealType,
    snackTags,
    name,
    kcal: checked.kcal,
    protein,
    carbs,
    fat,
    prepTimeMin: Math.max(1, Math.round(Number(raw.prepTimeMin) || 15)),
    equipmentUsed: Array.isArray(raw.equipmentUsed) ? raw.equipmentUsed : [],
    ingredients,
    instructions: Array.isArray(raw.instructions)
      ? raw.instructions.filter((s) => typeof s === 'string' && s.trim().length > 0)
      : [],
  };
}

export async function testApiKey(
  apiKeyOverride?: string
): Promise<{ ok: boolean; messagePl: string }> {
  const { text } = await callGeminiInteraction(
    {
      model: DEFAULT_GEMINI_MODEL,
      input: 'Odpowiedz jednym krótkim zdaniem po polsku, że połączenie działa.',
    },
    { apiKeyOverride, timeoutMs: 20000 }
  );

  return {
    ok: true,
    messagePl: text || `Połączenie z Gemini (${DEFAULT_GEMINI_MODEL}) działa poprawnie!`,
  };
}

export interface DayPlanTargetSpec {
  date: string;
  targets: MacroTargets;
  adjustmentNote?: string;
  daySuggestions?: string;
}

export async function generateMealPlan(params: {
  profile: UserProfile;
  days: DayPlanTargetSpec[];
  onProgress?: (messagePl: string) => void;
}): Promise<GeneratedDayPlan[]> {
  const { profile, days, onProgress } = params;
  if (days.length === 0) return [];

  const slotPlan = buildMealSlotPlan(profile);
  const slotLinesText = slotPlan
    .map(
      (s) =>
        `  - slotIndex=${s.slotIndex} | godzina=${s.scheduledTime} | mealType="${s.mealType}" (${s.labelPl})`
    )
    .join('\n');

  const snackPrefsLabels = (
    profile.snackPreferences.length > 0 ? profile.snackPreferences : (['fit', 'sweet', 'savory'] as SnackTag[])
  )
    .map((tag) => SNACK_TAG_OPTIONS.find((opt) => opt.value === tag)?.label ?? tag)
    .join('; ');

  const snackRulesText = profile.includeSnacks
    ? `ZASADY PRZEKĄSEK:
- Uwzględnij przekąski w wyznaczonych slotach (mealType="snack" lub "afternoon_snack" / "second_breakfast") wliczane w sumę kcal i makroskładników dnia oraz w listę składników.
- Preferowany styl przekąsek użytkownika: ${snackPrefsLabels}.
- Dla przekąsek ustaw w tablicy snackTags pasujące tagi ("fit", "sweet" lub "savory"). Dla posiłków głównych (breakfast/lunch/dinner) ustaw snackTags=[].
- Przekąski powinny być proste i realistyczne do kupienia w polskim sklepie (np. skyr naturalny/owocowy, kabanosy drobiowe, orzechy, gorzka czekolada, owoce, hummus z marchewką, baton białkowy).`
    : `ZASADY PRZEKĄSEK:
- Użytkownik wyłączył przekąski: NIE generuj żadnych pozycji z mealType="snack" i ustaw snackTags=[] na wszystkich posiłkach.`;

  // Split large multi-day generations into smaller batches for fast, reliable JSON responses
  const batchSize = days.length > 4 ? 4 : days.length;
  const batches: DayPlanTargetSpec[][] = [];
  for (let i = 0; i < days.length; i += batchSize) {
    batches.push(days.slice(i, i + batchSize));
  }

  const allPlans: GeneratedDayPlan[] = [];
  const usedMealNames: string[] = [];

  for (let b = 0; b < batches.length; b += 1) {
    const batch = batches[b];
    if (batches.length > 1) {
      onProgress?.(
        `Generowanie planu (część ${b + 1} z ${batches.length}, dni: ${batch.map((d) => d.date).join(', ')})...`
      );
    } else {
      onProgress?.(
        batch.length === 1
          ? 'Tworzenie spersonalizowanego jadłospisu na wybrany dzień...'
          : `Tworzenie jadłospisu na ${batch.length} dni...`
      );
    }

    const daySpecsText = batch
      .map((d) => {
        const lines = [
          `- Data: ${d.date} | Cel: ${d.targets.kcal} kcal (Białko: ${d.targets.protein} g, Węglowodany: ${d.targets.carbs} g, Tłuszcze: ${d.targets.fat} g)${
            d.adjustmentNote ? ` | Uwaga: ${d.adjustmentNote}` : ''
          }`,
        ];
        if (d.daySuggestions?.trim()) {
          lines.push(
            `  >>> TWARDE SUGESTIE / KONTEKST DNIA (BEZWZGLĘDNY PRIORYTET): "${d.daySuggestions.trim()}"`
          );
        }
        return lines.join('\n');
      })
      .join('\n');

    const hasAnySuggestions = batch.some((d) => Boolean(d.daySuggestions?.trim()));
    const suggestionsRulesText = hasAnySuggestions
      ? `
OBSŁUGA TWARDYCH SUGESTII / KONTEKSTU DNIA (KRYTYCZNE):
- Jeśli użytkownik wskazał konkretny posiłek (np. "na śniadanie jedyne co jem to skyr Piątnica truskawka kiwi"), ZABLOKUJ ten slot dokładnie na ten produkt i jego realistyczne makroskładniki (nie dodawaj tam innych rzeczy!), a pozostałe posiłki i przekąski przelicz tak, aby cały dzień trafił w cel kcal i makro.
- Jeśli użytkownik zaplanował wydarzenie zewnętrzne (np. "fast food", "restauracja", "impreza / alkohol"), umieść je w odpowiednim slocie z UCZCIWĄ, realistyczną kalorycznością (np. fast food ~850–1000 kcal, impreza/alkohol ~500–700 kcal), a pozostałe normalne posiłki dostosuj (nadal zachowując w nich sosy, warzywa, przyprawy i napoje!).
- Zapisz wszystkie użyte produkty (w tym zablokowany skyr czy przekąski) jako składniki w tablicy ingredients, aby automatycznie trafiły na listę zakupów.`
      : '';

    const avoidRepeatText =
      usedMealNames.length > 0
        ? `\nUnikaj powtarzania potraw z poprzednich dni (zadbaj o różnorodność): ${usedMealNames.slice(-18).join(', ')}.`
        : '';

    const prompt = `Wygeneruj kompletny, smaczny i praktyczny jadłospis po polsku dla poniższych dni.

PROFIL I OGRANICZENIA UŻYTKOWNIKA:
${formatProfileConstraintsForPrompt(profile)}

OBOWIĄZKOWY UKŁAD SLOTÓW KAŻDEGO DNIA (zachowaj dokładnie slotIndex, scheduledTime i mealType):
${slotLinesText}

${snackRulesText}

DNI I CELE DO ZREALIZOWANIA:
${daySpecsText}
${suggestionsRulesText}
${avoidRepeatText}

${MEAL_REALISM_RULES_PL}

WYMAGANIA TECHNICZNE:
- Każdy dzień musi zawierać dokładnie ${slotPlan.length} pozycji zgodnych z powyższym układem slotów.
- Suma kcal i makroskładników wszystkich pozycji dnia (ŁĄCZNIE z przekąskami, sosami, dressingami, tłuszczem do smażenia, napojami i ewentualnymi rezerwacjami z kontekstu dnia!) powinna mieścić się w granicach ±5% celu (szczególnie pilnuj białka!).
- Dla każdego posiłku podaj dokładne składniki z gramaturą/objętością (amount, unit, grams — wliczając sosy, warzywa, przyprawy, olej/oliwę i napoje) oraz 3–5 krótkich, numerowalnych kroków przygotowania w tablicy instructions.
- W polu equipmentUsed podaj polskie nazwy wyłącznie użytego sprzętu z listy użytkownika (dla gotowych przekąsek ze sklepu możesz podać pustą tablicę []).
- W polu notes każdego dnia wpisz krótką (1 zdanie) praktyczną wskazówkę dietetyczną po polsku.`;

    const response = await callGeminiJson<{ days: GeneratedDayPlan[] }>(
      {
        systemInstruction: SYSTEM_INSTRUCTION_PL,
        input: prompt,
        temperature: 0.7,
        maxOutputTokens: 16384,
        schema: {
          type: 'object',
          properties: {
            days: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  date: { type: 'string' },
                  notes: { type: 'string' },
                  meals: {
                    type: 'array',
                    items: MEAL_SCHEMA,
                  },
                },
                required: ['date', 'notes', 'meals'],
              },
            },
          },
          required: ['days'],
        },
      },
      { timeoutMs: PLAN_TIMEOUT_MS }
    );

    const parsedDays = Array.isArray(response.days) ? response.days : [];
    for (let i = 0; i < batch.length; i += 1) {
      const targetSpec = batch[i];
      const match = parsedDays.find((d) => d.date === targetSpec.date) ?? parsedDays[i];
      if (!match || !Array.isArray(match.meals) || match.meals.length === 0) {
        throw new GeminiApiError(
          'invalid_response',
          `Nie udało się wygenerować kompletnego planu na dzień ${targetSpec.date}. Spróbuj ponownie.`
        );
      }

      const sanitizedMeals = match.meals.map((meal, idx) => {
        const slotFallback = slotPlan[idx] ?? {
          slotIndex: idx,
          scheduledTime: profile.mealTimes[idx] ?? '12:00',
          mealType: inferMealTypeFromSlot(idx, match.meals.length, profile.mealTimes[idx]),
        };
        return sanitizeMeal(
          meal,
          slotFallback.slotIndex,
          slotFallback.scheduledTime,
          slotFallback.mealType,
          match.meals.length
        );
      });
      sanitizedMeals.forEach((m) => usedMealNames.push(m.name));

      allPlans.push({
        date: targetSpec.date,
        notes: match.notes?.trim() || 'Pij minimum 2 litry wody i dostosuj przyprawy do smaku.',
        meals: sanitizedMeals,
      });
    }
  }

  return allPlans;
}

export async function swapMeal(params: {
  profile: UserProfile;
  mealToReplace: PlannedMeal;
  otherMealsToday: PlannedMeal[];
  preferenceHint?: string;
}): Promise<GeneratedPlannedMeal> {
  const { profile, mealToReplace, otherMealsToday, preferenceHint } = params;
  const othersText = otherMealsToday.map((m) => m.name).join(', ') || 'brak';

  const prompt = `Zaproponuj JEDEN nowy posiłek po polsku, który zastąpi poniższą pozycję i zachowa bardzo podobne kalorie oraz makroskładniki.

PROFIL I OGRANICZENIA UŻYTKOWNIKA:
${formatProfileConstraintsForPrompt(profile)}

POSIEŁEK DO ZAMIANY (slot #${mealToReplace.slotIndex + 1}, godz. ${mealToReplace.scheduledTime}, typ: ${getMealTypeLabel(mealToReplace.mealType)} / mealType="${mealToReplace.mealType}"):
- Obecna nazwa: ${mealToReplace.name}
- Docelowe wartości: ${mealToReplace.kcal} kcal | Białko: ${mealToReplace.protein} g | Węglowodany: ${mealToReplace.carbs} g | Tłuszcze: ${mealToReplace.fat} g

Pozostałe posiłki dzisiaj (nie powtarzaj ich): ${othersText}.
${preferenceHint?.trim() ? `Dodatkowa preferencja użytkownika dla tej zamiany: ${preferenceHint.trim()}.` : ''}

${MEAL_REALISM_RULES_PL}

Zachowaj dokładnie slotIndex=${mealToReplace.slotIndex}, scheduledTime="${mealToReplace.scheduledTime}" i mealType="${mealToReplace.mealType}".${
    mealToReplace.mealType === 'snack' || mealToReplace.mealType === 'afternoon_snack'
      ? ' Dobierz pasujące snackTags ("fit", "sweet" lub "savory").'
      : ' Ustaw snackTags=[].'
  }`;

  const response = await callGeminiJson<GeneratedPlannedMeal>({
    systemInstruction: SYSTEM_INSTRUCTION_PL,
    input: prompt,
    temperature: 0.85,
    maxOutputTokens: 2048,
    schema: MEAL_SCHEMA,
  });

  return sanitizeMeal(
    response,
    mealToReplace.slotIndex,
    mealToReplace.scheduledTime,
    mealToReplace.mealType,
    otherMealsToday.length + 1
  );
}

interface RawParsedFoodItem {
  name?: string;
  grams?: number;
  portion_grams_or_ml?: number;
  unit?: 'g' | 'ml' | string;
  per_100?: {
    kcal?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
  };
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

interface RawParsedFoodResult {
  name?: string;
  description?: string;
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  confidence?: string;
  items?: RawParsedFoodItem[];
  notesPl?: string;
}

const PARSED_FOOD_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    description: { type: 'string' },
    kcal: { type: 'number' },
    protein: { type: 'number' },
    carbs: { type: 'number' },
    fat: { type: 'number' },
    confidence: {
      type: 'string',
      enum: ['wysoka', 'średnia', 'niska'],
    },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          portion_grams_or_ml: { type: 'number' },
          unit: { type: 'string', enum: ['g', 'ml'] },
          per_100: {
            type: 'object',
            properties: {
              kcal: { type: 'number' },
              protein: { type: 'number' },
              carbs: { type: 'number' },
              fat: { type: 'number' },
            },
            required: ['kcal', 'protein', 'carbs', 'fat'],
          },
          kcal: { type: 'number' },
          protein: { type: 'number' },
          carbs: { type: 'number' },
          fat: { type: 'number' },
        },
        required: [
          'name',
          'portion_grams_or_ml',
          'unit',
          'per_100',
          'kcal',
          'protein',
          'carbs',
          'fat',
        ],
      },
    },
    notesPl: { type: 'string' },
  },
  required: ['name', 'description', 'kcal', 'protein', 'carbs', 'fat', 'confidence', 'items'],
};

function sanitizeParsedFood(raw: RawParsedFoodResult): ParsedFoodResult {
  const rawItems = Array.isArray(raw.items) ? raw.items : [];

  let sumProtein = 0;
  let sumCarbs = 0;
  let sumFat = 0;
  let sumKcal = 0;

  const items = rawItems.map((it) => {
    const itemName = it.name?.trim() || 'Składnik';
    const unit: 'g' | 'ml' = it.unit === 'ml' ? 'ml' : 'g';
    const portion = Math.max(0, Number(it.portion_grams_or_ml ?? it.grams) || 0);

    const p100 = it.per_100;
    const hasValidPer100 =
      p100 !== undefined &&
      p100 !== null &&
      Number.isFinite(Number(p100.kcal)) &&
      Number.isFinite(Number(p100.protein)) &&
      Number.isFinite(Number(p100.carbs)) &&
      Number.isFinite(Number(p100.fat)) &&
      Number(p100.kcal) >= 0 &&
      Number(p100.protein) >= 0 &&
      Number(p100.carbs) >= 0 &&
      Number(p100.fat) >= 0;

    let itemKcal: number;
    let itemProtein: number;
    let itemCarbs: number;
    let itemFat: number;

    if (portion > 0 && hasValidPer100 && p100) {
      const factor = portion / 100;
      itemKcal = Number(p100.kcal) * factor;
      itemProtein = Number(p100.protein) * factor;
      itemCarbs = Number(p100.carbs) * factor;
      itemFat = Number(p100.fat) * factor;
    } else {
      itemKcal = Math.max(0, Number(it.kcal) || 0);
      itemProtein = Math.max(0, Number(it.protein) || 0);
      itemCarbs = Math.max(0, Number(it.carbs) || 0);
      itemFat = Math.max(0, Number(it.fat) || 0);
    }

    const checkedItem = applyAtwaterSanityCheck(
      itemKcal,
      itemProtein,
      itemCarbs,
      itemFat,
      itemName
    );
    const effectiveItemKcal = checkedItem.corrected ? checkedItem.kcal : itemKcal;

    sumKcal += effectiveItemKcal;
    sumProtein += itemProtein;
    sumCarbs += itemCarbs;
    sumFat += itemFat;

    return {
      name: itemName,
      grams: Math.round(portion),
      unit,
      portionGramsOrMl: Math.round(portion),
      per100: hasValidPer100 && p100
        ? {
            kcal: Number(p100.kcal),
            protein: Number(p100.protein),
            carbs: Number(p100.carbs),
            fat: Number(p100.fat),
          }
        : undefined,
      kcal: Math.round(effectiveItemKcal),
      protein: Math.round(itemProtein),
      carbs: Math.round(itemCarbs),
      fat: Math.round(itemFat),
    };
  });

  const mealName = raw.name?.trim() || 'Posiłek';
  let totalProtein: number;
  let totalCarbs: number;
  let totalFat: number;
  let rawTotalKcal: number;

  if (items.length > 0) {
    totalProtein = Math.round(sumProtein);
    totalCarbs = Math.round(sumCarbs);
    totalFat = Math.round(sumFat);
    rawTotalKcal = Math.round(sumKcal);
  } else {
    totalProtein = Math.max(0, Math.round(Number(raw.protein) || 0));
    totalCarbs = Math.max(0, Math.round(Number(raw.carbs) || 0));
    totalFat = Math.max(0, Math.round(Number(raw.fat) || 0));
    rawTotalKcal = Math.max(0, Math.round(Number(raw.kcal) || 0));
  }

  const checkedTotal = applyAtwaterSanityCheck(
    rawTotalKcal,
    totalProtein,
    totalCarbs,
    totalFat,
    mealName
  );

  return {
    name: mealName,
    description: raw.description?.trim() || '',
    kcal: checkedTotal.kcal,
    protein: totalProtein,
    carbs: totalCarbs,
    fat: totalFat,
    confidence:
      raw.confidence === 'wysoka' || raw.confidence === 'niska' ? raw.confidence : 'średnia',
    items,
    notesPl: raw.notesPl?.trim(),
  };
}

export async function parseMealFromText(params: {
  description: string;
  profile?: UserProfile | null;
}): Promise<ParsedFoodResult> {
  const prompt = `Przeanalizuj poniższy opis posiłku lub napoju po polsku i oblicz wartości odżywcze STRICT dla CAŁEJ SPOŻYTEJ PORCJI (nie dla 100 g / 100 ml!).

ZASADY OBLICZEŃ (KRYTYCZNE):
1. Dokładnie odczytaj ilość lub objętość z opisu i zapisz w polu portion_grams_or_ml wraz z jednostką unit ("g" lub "ml"):
   - "1l" / "1 l" / "litr" = 1000 ml
   - "0,5l" / "0.5 l" / "pół litra" = 500 ml
   - "250ml" / "1 szklanka" = 250 ml
   - "200g" = 200 g
   - "1 łyżka oleju/oliwy" = 10 g, "2 jajka" = ok. 110 g, "bułka grahamka" = ok. 70 g
2. Dla każdego składnika w tablicy items najpierw podaj wartości na 100 g / 100 ml w obiekcie per_100, a następnie POMNÓŻ je przez (portion_grams_or_ml / 100), aby otrzymać łączne kcal, protein, carbs i fat w danym elemencie.
   Przykład: "1l mleka 2%" -> portion_grams_or_ml: 1000, unit: "ml", per_100: { kcal: 51, protein: 3.3, carbs: 4.8, fat: 2.0 }, kcal: 510, protein: 33, carbs: 48, fat: 20.
3. Sprawdź spójność Atwatera: kcal ≈ 4 * protein + 4 * carbs + 9 * fat.
4. Jeśli użytkownik podał popularne danie typu fast-food (np. kebab, pizza, burger), uwzględnij sosy i tłuszcz.
5. Nigdy nie zwracaj wartości na 100 g / 100 ml jako łącznej porcji, gdy porcja różni się od 100 g / 100 ml.

OPIS POSIŁKU: "${params.description.trim()}"

Podaj krótką naturalną polską nazwę w polu name, krótki opis w description oraz sumaryczne wartości dla całej spożytej porcji (zgodne z sumą items).`;

  const response = await callGeminiJson<RawParsedFoodResult>({
    systemInstruction: SYSTEM_INSTRUCTION_PL,
    input: prompt,
    temperature: 0.15,
    maxOutputTokens: 2048,
    schema: PARSED_FOOD_SCHEMA,
  });

  return sanitizeParsedFood(response);
}

export async function parseMealFromPhoto(params: {
  base64Image: string;
  mimeType?: string;
  userHint?: string;
  profile?: UserProfile | null;
}): Promise<ParsedFoodResult> {
  const prompt = `Przeanalizuj zdjęcie posiłku lub napoju. Rozpoznaj potrawę i wszystkie widoczne składniki, oszacuj ŁĄCZNĄ wielkość spożytej porcji (w gramach lub mililitrach) i oblicz kaloryczność oraz makroskładniki STRICT dla całej porcji (NIE na 100 g / 100 ml!).
${params.userHint?.trim() ? `Dodatkowa wskazówka od użytkownika (uwzględnij podane ilości/objętości, np. "1l" = 1000 ml, "200g" = 200 g): "${params.userHint.trim()}".` : ''}

ZASADY OBLICZEŃ (KRYTYCZNE):
1. Dla każdego składnika zapisz całkowitą ilość w portion_grams_or_ml i jednostkę unit ("g" lub "ml").
2. W obiekcie per_100 podaj wartości referencyjne na 100 g / 100 ml, a następnie pomnóż przez (portion_grams_or_ml / 100), wpisując wynik w kcal, protein, carbs i fat.
3. Sprawdź spójność Atwatera: kcal ≈ 4 * protein + 4 * carbs + 9 * fat.
4. Uwzględnij rozsądnie ukryte składniki (np. oliwę do smażenia, sos, mleko w kawie), ale nie zawyżaj przesadnie porcji.
5. W polu notesPl krótko wspomnij po polsku, co może wpływać na niepewność szacunku (np. sos lub ilość tłuszczu).`;

  const response = await callGeminiJson<RawParsedFoodResult>({
    systemInstruction: SYSTEM_INSTRUCTION_PL,
    input: [
      {
        type: 'image',
        data: params.base64Image,
        mime_type: params.mimeType || 'image/jpeg',
      },
      {
        type: 'text',
        text: prompt,
      },
    ],
    temperature: 0.2,
    maxOutputTokens: 2048,
    schema: PARSED_FOOD_SCHEMA,
  });

  return sanitizeParsedFood(response);
}

export async function rebalanceRemainingDay(params: {
  profile: UserProfile;
  remainingTargets: MacroTargets;
  unconsumedMeals: PlannedMeal[];
  deviationSummaryPl: string;
}): Promise<{ mealId: number; meal: GeneratedPlannedMeal }[]> {
  const { profile, remainingTargets, unconsumedMeals, deviationSummaryPl } = params;
  if (unconsumedMeals.length === 0) return [];

  const slotsDescription = unconsumedMeals
    .map(
      (m) =>
        `- mealId=${m.id} | slotIndex=${m.slotIndex} | godzina=${m.scheduledTime} | mealType="${m.mealType}" (${getMealTypeLabel(m.mealType)}) | obecna propozycja: "${m.name}" (${m.kcal} kcal, B:${m.protein} W:${m.carbs} T:${m.fat})`
    )
    .join('\n');

  const strictnessRule = profile.strictProteinMode
    ? `ZASADA KRYTYCZNA (REDUKCJA / ŚCISŁA OCHRONA BIAŁKA):
Bezwzględnie ZACHOWAJ pozostałą pulę białka (${remainingTargets.protein} g) na rzecz ochrony masy mięśniowej! Jeśli trzeba obciąć kalorie, redukuj przede wszystkim węglowodany i tłuszcze.`
    : `ZASADA KOREKTY (ELASTYCZNY TRYB — ${getGoalLabel(profile.goalType)}):
Dostosuj pozostałe posiłki w naturalny sposób, aby zbliżyć się do docelowej puli kcal i makro bez wymuszania skrajnie wysokiego białka.`;

  const prompt = `Zaktualizuj WYŁĄCZNIE poniższe pozostałe (niezjedzone jeszcze) posiłki na dzisiaj, aby zrównoważyć bilans dnia.

SYTUACJA:
${deviationSummaryPl}

POZOSTAŁY BUDŻET NA RESZTĘ DNIA (suma wszystkich poniższych posiłków):
- Kalorie: ${Math.max(150, Math.round(remainingTargets.kcal))} kcal
- Białko: ${Math.max(0, Math.round(remainingTargets.protein))} g
- Węglowodany: ${Math.max(0, Math.round(remainingTargets.carbs))} g
- Tłuszcze: ${Math.max(0, Math.round(remainingTargets.fat))} g

${strictnessRule}

${MEAL_REALISM_RULES_PL}

PROFIL I OGRANICZENIA UŻYTKOWNIKA:
${formatProfileConstraintsForPrompt(profile)}

POSIEŁKI DO DOSTOSOWANIA (zwróć dokładnie te same mealId, slotIndex, scheduledTime i mealType):
${slotsDescription}`;

  const response = await callGeminiJson<{
    adjustedMeals: (GeneratedPlannedMeal & { mealId: number })[];
  }>({
    systemInstruction: SYSTEM_INSTRUCTION_PL,
    input: prompt,
    temperature: 0.45,
    maxOutputTokens: 8192,
    schema: {
      type: 'object',
      properties: {
        adjustedMeals: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              mealId: { type: 'integer' },
              ...MEAL_SCHEMA.properties,
            },
            required: ['mealId', ...MEAL_SCHEMA.required],
          },
        },
      },
      required: ['adjustedMeals'],
    },
  });

  const adjusted = Array.isArray(response.adjustedMeals) ? response.adjustedMeals : [];
  return unconsumedMeals.map((orig, index) => {
    const match = adjusted.find((a) => a.mealId === orig.id) ?? adjusted[index];
    if (!match) {
      throw new GeminiApiError(
        'invalid_response',
        'AI nie zwróciło pełnej listy skorygowanych posiłków. Spróbuj ponownie.'
      );
    }
    return {
      mealId: orig.id,
      meal: sanitizeMeal(match, orig.slotIndex, orig.scheduledTime, orig.mealType, unconsumedMeals.length),
    };
  });
}

function matchSourcesByName(
  aggregatedName: string,
  sourced: SourcedIngredientInput[]
): ShoppingItemSource[] {
  const norm = aggregatedName.trim().toLowerCase();
  if (!norm) return [];
  const exact = sourced.filter((s) => s.ingredient.name.trim().toLowerCase() === norm);
  if (exact.length > 0) return exact.map((e) => e.source);
  const partial = sourced.filter((s) => {
    const sn = s.ingredient.name.trim().toLowerCase();
    return sn.includes(norm) || norm.includes(sn);
  });
  return partial.map((e) => e.source);
}

export async function aggregateShoppingList(params: {
  ingredients?: IngredientItem[];
  sourcedIngredients?: SourcedIngredientInput[];
  contextLabel: string;
}): Promise<{ items: AggregatedShoppingItemInput[]; usedAi: boolean }> {
  const sourced = params.sourcedIngredients;
  const plainIngredients =
    sourced && sourced.length > 0
      ? sourced.map((s) => s.ingredient)
      : (params.ingredients ?? []);

  if (plainIngredients.length === 0) {
    return { items: [], usedAi: false };
  }

  const runDeterministicFallback = () =>
    sourced && sourced.length > 0
      ? deterministicAggregateSourcedIngredients(sourced)
      : deterministicAggregateIngredients(plainIngredients);

  const { key } = await getEffectiveApiKey();
  if (!key) {
    return {
      items: runDeterministicFallback(),
      usedAi: false,
    };
  }

  const useSourced = Boolean(sourced && sourced.length > 0);
  const rawLines = useSourced
    ? (sourced as SourcedIngredientInput[])
        .map(
          (entry, idx) =>
            `[${idx}] ${entry.ingredient.name}: ${entry.ingredient.amount} ${entry.ingredient.unit} (${entry.ingredient.grams} g)`
        )
        .join('\n')
    : plainIngredients
        .map((ing) => `- ${ing.name}: ${ing.amount} ${ing.unit} (${ing.grams} g)`)
        .join('\n');

  const prompt = `Połącz powtarzające się składniki (np. "pierś z kurczaka" 150 g + "kurczak pierś" 200 g -> "350 g" "Pierś z kurczaka") i pogrupuj je w polskie działy sklepowe dla listy zakupów (${params.contextLabel}).

LISTA SKŁADNIKÓW:
${rawLines}

ZASADY:
- Zsumuj ilości identycznych lub synonimicznych produktów (np. jajko/jaja w sztukach, oleje/oliwę w łyżkach/ml, mięso i warzywa w gramach lub kg gdy >= 1000 g).
- Używaj wyłącznie jednej z kategorii: ${SHOPPING_CATEGORIES.join(', ')}.
- Nazwy produktów pisz po polsku, wielką literą, bez ilości w nazwie.${
    useSourced
      ? '\n- W polu sourceIndices zwróć WSZYSTKIE indeksy [nr] z powyższej listy, które zostały połączone w dany produkt (np. [0, 4]). Każdy indeks wejściowy powinien być uwzględniony.'
      : ''
  }`;

  try {
    const response = await callGeminiJson<{
      items: {
        name: string;
        quantityText: string;
        category: ShoppingCategory;
        sourceIndices?: number[];
      }[];
    }>(
      {
        systemInstruction: SYSTEM_INSTRUCTION_PL,
        input: prompt,
        temperature: 0.15,
        maxOutputTokens: 4096,
        schema: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  quantityText: { type: 'string' },
                  category: {
                    type: 'string',
                    enum: SHOPPING_CATEGORIES,
                  },
                  ...(useSourced
                    ? {
                        sourceIndices: {
                          type: 'array',
                          items: { type: 'integer' },
                        },
                      }
                    : {}),
                },
                required: useSourced
                  ? ['name', 'quantityText', 'category', 'sourceIndices']
                  : ['name', 'quantityText', 'category'],
              },
            },
          },
          required: ['items'],
        },
      },
      { timeoutMs: 30000 }
    );

    if (Array.isArray(response.items) && response.items.length > 0) {
      return {
        items: response.items.map((item) => {
          let sources: ShoppingItemSource[] | undefined;
          if (useSourced && sourced) {
            const seenIdx = new Set<number>();
            const mapped: ShoppingItemSource[] = [];
            if (Array.isArray(item.sourceIndices)) {
              for (const rawIdx of item.sourceIndices) {
                if (
                  Number.isInteger(rawIdx) &&
                  rawIdx >= 0 &&
                  rawIdx < sourced.length &&
                  !seenIdx.has(rawIdx)
                ) {
                  seenIdx.add(rawIdx);
                  mapped.push(sourced[rawIdx].source);
                }
              }
            }
            sources = mapped.length > 0 ? mapped : matchSourcesByName(item.name, sourced);
          }

          return {
            name: item.name.trim(),
            quantityText: item.quantityText.trim(),
            category: SHOPPING_CATEGORIES.includes(item.category) ? item.category : 'Inne',
            ...(sources ? { sources } : {}),
          };
        }),
        usedAi: true,
      };
    }
  } catch {
    // Gracefully fall back to local deterministic merge when offline or quota hit
  }

  return {
    items: runDeterministicFallback(),
    usedAi: false,
  };
}
