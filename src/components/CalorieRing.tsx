import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { useTheme } from '@/src/context/ThemeContext';

interface MacroBarProps {
  label: string;
  consumed: number;
  target: number;
  color: string;
  trackColor: string;
  unit?: string;
}

function MacroBar({ label, consumed, target, color, trackColor, unit = 'g' }: MacroBarProps) {
  const { theme } = useTheme();
  const safeTarget = Math.max(1, target);
  const progress = Math.min(1, Math.max(0, consumed / safeTarget));
  const diff = Math.round(target - consumed);
  const over = diff < 0;

  return (
    <View style={styles.macroRow}>
      <View style={styles.macroLabelRow}>
        <Text style={[styles.macroLabel, { color: theme.colors.text }]}>{label}</Text>
        <Text style={[styles.macroValues, { color: theme.colors.textSecondary }]}>
          <Text style={{ color: theme.colors.text, fontWeight: '700' }}>
            {Math.round(consumed)}
          </Text>
          {` / ${Math.round(target)} ${unit}`}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: trackColor }]}>
        <View
          style={[
            styles.fill,
            {
              width: `${Math.round(progress * 100)}%`,
              backgroundColor: over ? theme.colors.danger : color,
            },
          ]}
        />
      </View>
      <Text
        style={[
          styles.macroRemaining,
          { color: over ? theme.colors.danger : theme.colors.textMuted },
        ]}
      >
        {over ? `Przekroczono o ${Math.abs(diff)} ${unit}` : `Pozostało ${diff} ${unit}`}
      </Text>
    </View>
  );
}

export function CalorieRing({
  consumedKcal,
  targetKcal,
  consumedProtein,
  targetProtein,
  consumedCarbs,
  targetCarbs,
  consumedFat,
  targetFat,
}: {
  consumedKcal: number;
  targetKcal: number;
  consumedProtein: number;
  targetProtein: number;
  consumedCarbs: number;
  targetCarbs: number;
  consumedFat: number;
  targetFat: number;
}) {
  const { theme } = useTheme();
  const size = 132;
  const strokeWidth = 12;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const safeTarget = Math.max(1, targetKcal);
  const ratio = Math.min(1, Math.max(0, consumedKcal / safeTarget));
  const strokeDashoffset = circumference * (1 - ratio);
  const remaining = Math.round(targetKcal - consumedKcal);
  const isOver = remaining < 0;

  return (
    <View style={styles.container}>
      <View style={styles.ringWrap}>
        <Svg width={size} height={size}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={theme.colors.surfaceMuted}
            strokeWidth={strokeWidth}
            fill="transparent"
          />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={isOver ? theme.colors.danger : theme.colors.kcal}
            strokeWidth={strokeWidth}
            fill="transparent"
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            rotation="-90"
            origin={`${size / 2}, ${size / 2}`}
          />
        </Svg>
        <View style={styles.ringCenter}>
          <Text
            style={[
              styles.ringBigValue,
              { color: isOver ? theme.colors.danger : theme.colors.text },
            ]}
          >
            {Math.abs(remaining)}
          </Text>
          <Text style={[styles.ringCaption, { color: theme.colors.textMuted }]}>
            {isOver ? 'kcal ponad cel' : 'kcal zostało'}
          </Text>
          <Text style={[styles.ringSub, { color: theme.colors.textSecondary }]}>
            {`${Math.round(consumedKcal)} / ${Math.round(targetKcal)}`}
          </Text>
        </View>
      </View>

      <View style={styles.macrosCol}>
        <MacroBar
          label="Białko"
          consumed={consumedProtein}
          target={targetProtein}
          color={theme.colors.protein}
          trackColor={theme.colors.proteinSoft}
        />
        <MacroBar
          label="Węglowodany"
          consumed={consumedCarbs}
          target={targetCarbs}
          color={theme.colors.carbs}
          trackColor={theme.colors.carbsSoft}
        />
        <MacroBar
          label="Tłuszcze"
          consumed={consumedFat}
          target={targetFat}
          color={theme.colors.fat}
          trackColor={theme.colors.fatSoft}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  ringWrap: {
    width: 132,
    height: 132,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  ringBigValue: {
    fontSize: 23,
    fontWeight: '800',
    lineHeight: 27,
  },
  ringCaption: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 1,
    textAlign: 'center',
  },
  ringSub: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 3,
  },
  macrosCol: {
    flex: 1,
    gap: 10,
  },
  macroRow: {
    gap: 3,
  },
  macroLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 6,
  },
  macroLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  macroValues: {
    fontSize: 12,
  },
  track: {
    height: 7,
    borderRadius: 999,
    overflow: 'hidden',
  },
  fill: {
    height: 7,
    borderRadius: 999,
  },
  macroRemaining: {
    fontSize: 11,
    fontWeight: '500',
  },
});
