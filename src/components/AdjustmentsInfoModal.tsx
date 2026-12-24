import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Trash2, X } from 'lucide-react-native';

import { Button } from '@/src/components/ui';
import { useTheme } from '@/src/context/ThemeContext';
import type { DailyAdjustment } from '@/src/types/models';
import { formatPolishDateHeader, formatSignedNumber } from '@/src/utils/date';

export function AdjustmentsInfoModal({
  visible,
  date,
  adjustments,
  onClose,
  onDelete,
}: {
  visible: boolean;
  date: string;
  adjustments: DailyAdjustment[];
  onClose: () => void;
  onDelete: (id: number) => void;
}) {
  const { theme } = useTheme();
  const totalKcal = adjustments.reduce((s, a) => s + a.kcalDelta, 0);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.overlay, { backgroundColor: theme.colors.overlay }]}>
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
                Aktywne korekty dnia
              </Text>
              <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                {formatPolishDateHeader(date)} • Razem: {formatSignedNumber(totalKcal, 'kcal')}
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <X size={22} color={theme.colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 10 }}>
            {adjustments.map((adj) => (
              <View
                key={adj.id}
                style={[
                  styles.item,
                  {
                    backgroundColor: theme.colors.surfaceMuted,
                    borderColor: theme.colors.border,
                    borderRadius: theme.radii.md,
                  },
                ]}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[theme.typography.bodyStrong, { color: theme.colors.text }]}>
                    {formatSignedNumber(adj.kcalDelta, 'kcal')}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                    {`B: ${formatSignedNumber(adj.proteinDelta, 'g')}  •  W: ${formatSignedNumber(adj.carbsDelta, 'g')}  •  T: ${formatSignedNumber(adj.fatDelta, 'g')}`}
                  </Text>
                  {adj.reason ? (
                    <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                      {adj.reason}
                    </Text>
                  ) : null}
                </View>
                <Pressable
                  onPress={() => onDelete(adj.id)}
                  style={[
                    styles.deleteBtn,
                    { backgroundColor: theme.colors.dangerSoft, borderRadius: theme.radii.sm },
                  ]}
                >
                  <Trash2 size={16} color={theme.colors.danger} />
                </Pressable>
              </View>
            ))}
          </ScrollView>

          <Button label="Zamknij" variant="secondary" onPress={onClose} style={{ marginTop: 14 }} />
        </View>
      </View>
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
    marginBottom: 16,
  },
  closeBtn: {
    padding: 4,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    padding: 12,
  },
  deleteBtn: {
    padding: 9,
  },
});
