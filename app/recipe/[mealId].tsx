import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Check, ChefHat, Clock, ShoppingBag } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Badge, Button, Card, SectionHeader } from '@/src/components/ui';
import { getMealTypeLabel, getSnackTagLabel } from '@/src/constants/options';
import { useApp } from '@/src/context/AppContext';
import { useTheme } from '@/src/context/ThemeContext';
import { logPlannedMeal, unlogPlannedMeal } from '@/src/db/repositories/foodLogRepo';
import { getPlannedMealById } from '@/src/db/repositories/mealPlanRepo';
import { appendItemsToLatestOrCreateList } from '@/src/db/repositories/shoppingRepo';
import { aggregateShoppingList } from '@/src/services/gemini';
import { extractSourcedIngredientsFromMeal } from '@/src/services/shoppingSync';
import type { PlannedMeal } from '@/src/types/models';
import { formatPolishDateCompact } from '@/src/utils/date';

export default function RecipeDetailScreen() {
  const { mealId } = useLocalSearchParams<{ mealId: string }>();
  const router = useRouter();
  const { theme } = useTheme();
  const { bumpDataVersion } = useApp();

  const [meal, setMeal] = useState<PlannedMeal | null>(null);
  const [date, setDate] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [addingToList, setAddingToList] = useState(false);
  const [toggling, setToggling] = useState(false);

  const loadMeal = async () => {
    const id = Number(mealId);
    if (!id || !Number.isFinite(id)) {
      setLoading(false);
      return;
    }
    const found = await getPlannedMealById(id);
    if (found) {
      setMeal(found.meal);
      setDate(found.date);
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadMeal();
  }, [mealId]);

  const handleAddToShoppingList = async () => {
    if (!meal || meal.ingredients.length === 0) return;
    setAddingToList(true);
    try {
      const sourcedIngredients = extractSourcedIngredientsFromMeal(meal, date);
      const { items } = await aggregateShoppingList({
        sourcedIngredients,
        contextLabel: `Przepis: ${meal.name}`,
      });
      const res = await appendItemsToLatestOrCreateList(meal.name, items);
      bumpDataVersion();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        'Dodano do listy zakupów',
        res.createdNew
          ? `Utworzono nową listę „${res.listTitle}” z ${items.length} produktami.`
          : `Dodano ${items.length} składników do listy „${res.listTitle}”.`,
        [
          { text: 'Zostań tutaj', style: 'cancel' },
          {
            text: 'Otwórz Zakupy',
            onPress: () => router.replace('/(tabs)/shopping'),
          },
        ]
      );
    } catch (err) {
      Alert.alert(
        'Błąd',
        err instanceof Error ? err.message : 'Nie udało się dodać składników do listy.'
      );
    } finally {
      setAddingToList(false);
    }
  };

  const handleToggleConsumed = async () => {
    if (!meal || !date) return;
    setToggling(true);
    try {
      if (meal.isConsumed) {
        await unlogPlannedMeal(meal.id);
      } else {
        await logPlannedMeal(meal, date);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      await loadMeal();
      bumpDataVersion();
    } catch (err) {
      Alert.alert('Błąd', err instanceof Error ? err.message : 'Nie udało się zaktualizować wpisu.');
    } finally {
      setToggling(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: theme.colors.background }]}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  if (!meal) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: theme.colors.background, padding: 24 }]}>
        <Text style={[theme.typography.subtitle, { color: theme.colors.text }]}>
          Nie znaleziono przepisu
        </Text>
        <Button label="Wróć" onPress={() => router.back()} style={{ marginTop: 14 }} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <Stack.Screen options={{ title: meal.name }} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ gap: 8 }}>
          <View style={styles.metaRow}>
            <Badge tone="primary" label={`${formatPolishDateCompact(date)} • ${meal.scheduledTime}`} />
            <Badge tone="info" label={getMealTypeLabel(meal.mealType)} />
            {meal.mealType === 'snack' || meal.mealType === 'afternoon_snack'
              ? meal.snackTags.map((tag) => (
                  <Badge key={tag} tone="warning" label={getSnackTagLabel(tag)} />
                ))
              : null}
            <Badge
              tone="neutral"
              icon={<Clock size={12} color={theme.colors.textSecondary} />}
              label={`${meal.prepTimeMin} min`}
            />
            {meal.isConsumed ? <Badge tone="primary" label="Zjedzone" /> : null}
          </View>
          <Text style={[theme.typography.title, { color: theme.colors.text }]}>{meal.name}</Text>
        </View>

        <Card style={styles.macroCard}>
          <View style={styles.macroItem}>
            <Text style={[theme.typography.subtitle, { color: theme.colors.kcal }]}>
              {meal.kcal}
            </Text>
            <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>kcal</Text>
          </View>
          <View style={styles.macroItem}>
            <Text style={[theme.typography.subtitle, { color: theme.colors.protein }]}>
              {`${meal.protein} g`}
            </Text>
            <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>Białko</Text>
          </View>
          <View style={styles.macroItem}>
            <Text style={[theme.typography.subtitle, { color: theme.colors.carbs }]}>
              {`${meal.carbs} g`}
            </Text>
            <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>Węgle</Text>
          </View>
          <View style={styles.macroItem}>
            <Text style={[theme.typography.subtitle, { color: theme.colors.fat }]}>
              {`${meal.fat} g`}
            </Text>
            <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>Tłuszcze</Text>
          </View>
        </Card>

        {meal.equipmentUsed.length > 0 ? (
          <Card style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <ChefHat size={16} color={theme.colors.primary} />
              <Text style={[theme.typography.caption, { color: theme.colors.text, fontWeight: '700' }]}>
                Używany sprzęt kuchenny
              </Text>
            </View>
            <View style={styles.chipWrap}>
              {meal.equipmentUsed.map((eq, idx) => (
                <Badge key={`${eq}-${idx}`} tone="neutral" label={eq} />
              ))}
            </View>
          </Card>
        ) : null}

        <Card style={{ gap: 10 }}>
          <SectionHeader
            title="Składniki"
            subtitle="Dokładna gramatura i miary domowe"
          />
          {meal.ingredients.map((ing, idx) => (
            <View
              key={`${ing.name}-${idx}`}
              style={[
                styles.ingredientRow,
                {
                  borderBottomColor: theme.colors.border,
                  borderBottomWidth: idx === meal.ingredients.length - 1 ? 0 : StyleSheet.hairlineWidth,
                },
              ]}
            >
              <Text style={[theme.typography.bodyMedium, { color: theme.colors.text, flex: 1 }]}>
                {ing.name}
              </Text>
              <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                {ing.unit.toLowerCase() === 'g'
                  ? `${ing.grams} g`
                  : `${ing.amount} ${ing.unit} (${ing.grams} g)`}
              </Text>
            </View>
          ))}

          <Button
            label="Dodaj składniki do listy zakupów"
            variant="secondary"
            loading={addingToList}
            onPress={() => void handleAddToShoppingList()}
            icon={<ShoppingBag size={16} color={theme.colors.primaryText} />}
            style={{ marginTop: 8 }}
          />
        </Card>

        <Card style={{ gap: 12 }}>
          <SectionHeader title="Poradnik przygotowania" subtitle="Krok po kroku" />
          {meal.instructions.length > 0 ? (
            meal.instructions.map((stepText, idx) => (
              <View key={`step-${idx}`} style={styles.stepRow}>
                <View style={[styles.stepNumber, { backgroundColor: theme.colors.primarySoft }]}>
                  <Text style={[theme.typography.caption, { color: theme.colors.primaryText, fontWeight: '700' }]}>
                    {idx + 1}
                  </Text>
                </View>
                <Text style={[theme.typography.body, { color: theme.colors.text, flex: 1 }]}>
                  {stepText}
                </Text>
              </View>
            ))
          ) : (
            <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
              Wymieszaj składniki i przygotuj według preferencji.
            </Text>
          )}
        </Card>

        <Button
          label={meal.isConsumed ? 'Cofnij oznaczenie „Zjedzone”' : 'Oznacz jako zjedzone'}
          variant={meal.isConsumed ? 'outline' : 'primary'}
          loading={toggling}
          onPress={() => void handleToggleConsumed()}
          icon={
            <Check
              size={16}
              color={meal.isConsumed ? theme.colors.text : theme.colors.textInverse}
            />
          }
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
    gap: 14,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  macroCard: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 14,
  },
  macroItem: {
    alignItems: 'center',
    gap: 2,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  ingredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 9,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  stepNumber: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
});
