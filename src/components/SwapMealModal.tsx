import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { RefreshCw, X } from 'lucide-react-native';

import { Button, Chip } from '@/src/components/ui';
import { SWAP_PREFERENCE_CHIPS } from '@/src/constants/options';
import { useTheme } from '@/src/context/ThemeContext';
import type { PlannedMeal } from '@/src/types/models';

export function SwapMealModal({
  visible,
  meal,
  loading,
  errorPl,
  onClose,
  onConfirmSwap,
}: {
  visible: boolean;
  meal: PlannedMeal | null;
  loading: boolean;
  errorPl: string | null;
  onClose: () => void;
  onConfirmSwap: (preferenceHint: string) => void;
}) {
  const { theme } = useTheme();
  const [selectedChip, setSelectedChip] = useState<string>('');
  const [customHint, setCustomHint] = useState('');

  if (!meal) return null;

  const combinedHint = [selectedChip, customHint.trim()].filter(Boolean).join(', ');

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.overlay, { backgroundColor: theme.colors.overlay }]}
      >
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.surface,
              borderTopLeftRadius: theme.radii.xl,
              borderTopRightRadius: theme.radii.xl,
            },
          ]}
        >
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[theme.typography.subtitle, { color: theme.colors.text }]}>
                Zamień posiłek przez AI
              </Text>
              <Text
                style={[theme.typography.caption, { color: theme.colors.textMuted, marginTop: 2 }]}
                numberOfLines={1}
              >
                {meal.scheduledTime} • {meal.name}
              </Text>
            </View>
            <Pressable onPress={onClose} disabled={loading} style={{ padding: 4 }}>
              <X size={22} color={theme.colors.textSecondary} />
            </Pressable>
          </View>

          <View
            style={[
              styles.macroBox,
              {
                backgroundColor: theme.colors.surfaceMuted,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
              Zachowane makroskładniki slotu:
            </Text>
            <Text style={[theme.typography.bodyStrong, { color: theme.colors.text, marginTop: 2 }]}>
              {`${meal.kcal} kcal  •  B: ${meal.protein} g  •  W: ${meal.carbs} g  •  T: ${meal.fat} g`}
            </Text>
          </View>

          <Text
            style={[
              theme.typography.caption,
              { color: theme.colors.textSecondary, marginTop: 14, marginBottom: 8 },
            ]}
          >
            Opcjonalna preferencja dla nowej propozycji:
          </Text>
          <View style={styles.chips}>
            {SWAP_PREFERENCE_CHIPS.map((chip) => (
              <Chip
                key={chip}
                label={chip}
                selected={selectedChip === chip}
                onPress={() => setSelectedChip((prev) => (prev === chip ? '' : chip))}
              />
            ))}
          </View>

          <TextInput
            value={customHint}
            onChangeText={setCustomHint}
            placeholder="Np. coś z łososiem, bez pieczywa..."
            placeholderTextColor={theme.colors.textMuted}
            editable={!loading}
            style={[
              styles.input,
              {
                backgroundColor: theme.colors.surfaceMuted,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.md,
                color: theme.colors.text,
              },
            ]}
          />

          {errorPl ? (
            <View
              style={[
                styles.errorBox,
                { backgroundColor: theme.colors.dangerSoft, borderRadius: theme.radii.md },
              ]}
            >
              <Text style={[theme.typography.caption, { color: theme.colors.danger }]}>
                {errorPl}
              </Text>
            </View>
          ) : null}

          <View style={styles.actions}>
            <Button
              label="Anuluj"
              variant="outline"
              onPress={onClose}
              disabled={loading}
              style={{ flex: 1 }}
            />
            <Button
              label="Zamień teraz"
              onPress={() => onConfirmSwap(combinedHint)}
              loading={loading}
              icon={<RefreshCw size={16} color={theme.colors.textInverse} />}
              style={{ flex: 1.5 }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    padding: 20,
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  macroBox: {
    padding: 12,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 15,
  },
  errorBox: {
    padding: 10,
    marginTop: 12,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
});
