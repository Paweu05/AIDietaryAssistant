import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { Plus, X } from 'lucide-react-native';

import { useTheme } from '@/src/context/ThemeContext';

export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radii.lg,
          borderWidth: 1,
          borderColor: theme.colors.border,
          padding: theme.spacing.lg,
        },
        theme.shadow.card,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  const isDisabled = disabled || loading;

  const palette = {
    primary: {
      bg: theme.colors.primary,
      border: theme.colors.primary,
      text: theme.colors.textInverse,
    },
    secondary: {
      bg: theme.colors.primarySoft,
      border: theme.colors.primarySoft,
      text: theme.colors.primaryText,
    },
    outline: {
      bg: 'transparent',
      border: theme.colors.borderStrong,
      text: theme.colors.text,
    },
    danger: {
      bg: theme.colors.dangerSoft,
      border: theme.colors.dangerSoft,
      text: theme.colors.danger,
    },
    ghost: {
      bg: 'transparent',
      border: 'transparent',
      text: theme.colors.primary,
    },
  }[variant];

  const padY = size === 'sm' ? 8 : size === 'lg' ? 15 : 12;
  const padX = size === 'sm' ? 12 : size === 'lg' ? 20 : 16;
  const fontSize = size === 'sm' ? 13 : size === 'lg' ? 16 : 15;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.buttonBase,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderRadius: theme.radii.md,
          paddingVertical: padY,
          paddingHorizontal: padX,
          opacity: isDisabled ? 0.55 : pressed ? 0.86 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.text} />
      ) : (
        <>
          {icon}
          <Text
            style={[
              styles.buttonLabel,
              {
                color: palette.text,
                fontSize,
              },
            ]}
            numberOfLines={1}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function Badge({
  label,
  tone = 'neutral',
  icon,
  style,
}: {
  label: string;
  tone?: 'neutral' | 'primary' | 'warning' | 'danger' | 'info';
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  const palette = {
    neutral: { bg: theme.colors.surfaceMuted, text: theme.colors.textSecondary },
    primary: { bg: theme.colors.primarySoft, text: theme.colors.primaryText },
    warning: { bg: theme.colors.warningSoft, text: theme.colors.warning },
    danger: { bg: theme.colors.dangerSoft, text: theme.colors.danger },
    info: { bg: theme.colors.infoSoft, text: theme.colors.info },
  }[tone];

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: palette.bg,
          borderRadius: theme.radii.pill,
        },
        style,
      ]}
    >
      {icon}
      <Text style={[styles.badgeText, { color: palette.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function Chip({
  label,
  selected = false,
  onPress,
  style,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.colors.primarySoft : theme.colors.surfaceMuted,
          borderColor: selected ? theme.colors.primary : theme.colors.border,
          borderRadius: theme.radii.pill,
          opacity: pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      <Text
        style={[
          styles.chipText,
          { color: selected ? theme.colors.primaryText : theme.colors.textSecondary },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function SectionHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}) {
  const { theme } = useTheme();
  return (
    <View style={styles.sectionHeader}>
      <View style={{ flex: 1 }}>
        <Text style={[theme.typography.subtitle, { color: theme.colors.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[theme.typography.caption, { color: theme.colors.textMuted, marginTop: 2 }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Card style={styles.emptyCard}>
      <View
        style={[
          styles.emptyIconCircle,
          { backgroundColor: theme.colors.primarySoft, borderRadius: theme.radii.pill },
        ]}
      >
        {icon}
      </View>
      <Text style={[theme.typography.subtitle, { color: theme.colors.text, textAlign: 'center' }]}>
        {title}
      </Text>
      <Text
        style={[
          theme.typography.body,
          { color: theme.colors.textSecondary, textAlign: 'center', marginTop: 6 },
        ]}
      >
        {description}
      </Text>
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} style={{ marginTop: 16 }} />
      ) : null}
    </Card>
  );
}

export function LabeledInput({
  label,
  hint,
  containerStyle,
  ...rest
}: TextInputProps & {
  label: string;
  hint?: string;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  return (
    <View style={containerStyle}>
      <Text style={[theme.typography.caption, { color: theme.colors.textSecondary, marginBottom: 6 }]}>
        {label}
      </Text>
      <TextInput
        placeholderTextColor={theme.colors.textMuted}
        {...rest}
        style={[
          styles.input,
          {
            backgroundColor: theme.colors.surfaceMuted,
            borderColor: theme.colors.border,
            borderRadius: theme.radii.md,
            color: theme.colors.text,
          },
          rest.style,
        ]}
      />
      {hint ? (
        <Text style={[theme.typography.micro, { color: theme.colors.textMuted, marginTop: 4 }]}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function TagInput({
  label,
  tags,
  onChange,
  suggestions = [],
  placeholder = 'Wpisz i dodaj...',
}: {
  label: string;
  tags: string[];
  onChange: (next: string[]) => void;
  suggestions?: string[];
  placeholder?: string;
}) {
  const { theme } = useTheme();
  const [draft, setDraft] = useState('');

  const addTag = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    const exists = tags.some((t) => t.toLowerCase() === clean.toLowerCase());
    if (!exists) {
      onChange([...tags, clean]);
    }
    setDraft('');
  };

  const removeTag = (tag: string) => {
    onChange(tags.filter((t) => t !== tag));
  };

  const toggleSuggestion = (item: string) => {
    const exists = tags.some((t) => t.toLowerCase() === item.toLowerCase());
    if (exists) {
      onChange(tags.filter((t) => t.toLowerCase() !== item.toLowerCase()));
    } else {
      onChange([...tags, item]);
    }
  };

  return (
    <View>
      <Text style={[theme.typography.caption, { color: theme.colors.textSecondary, marginBottom: 8 }]}>
        {label}
      </Text>
      {suggestions.length > 0 ? (
        <View style={styles.chipWrap}>
          {suggestions.map((item) => {
            const selected = tags.some((t) => t.toLowerCase() === item.toLowerCase());
            return (
              <Chip
                key={item}
                label={item}
                selected={selected}
                onPress={() => toggleSuggestion(item)}
              />
            );
          })}
        </View>
      ) : null}

      <View style={styles.tagInputRow}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={placeholder}
          placeholderTextColor={theme.colors.textMuted}
          onSubmitEditing={() => addTag(draft)}
          returnKeyType="done"
          style={[
            styles.input,
            {
              flex: 1,
              backgroundColor: theme.colors.surfaceMuted,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.md,
              color: theme.colors.text,
            },
          ]}
        />
        <Pressable
          onPress={() => addTag(draft)}
          style={[
            styles.addTagButton,
            {
              backgroundColor: theme.colors.primary,
              borderRadius: theme.radii.md,
            },
          ]}
        >
          <Plus size={18} color={theme.colors.textInverse} />
        </Pressable>
      </View>

      {tags.length > 0 ? (
        <View style={[styles.chipWrap, { marginTop: 10 }]}>
          {tags.map((tag) => (
            <Pressable
              key={tag}
              onPress={() => removeTag(tag)}
              style={[
                styles.selectedTag,
                {
                  backgroundColor: theme.colors.primarySoft,
                  borderRadius: theme.radii.pill,
                },
              ]}
            >
              <Text style={[styles.selectedTagText, { color: theme.colors.primaryText }]}>{tag}</Text>
              <X size={13} color={theme.colors.primaryText} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function LoadingCardSkeleton() {
  const { theme } = useTheme();
  return (
    <Card style={{ gap: 10 }}>
      <View
        style={{
          height: 16,
          width: '55%',
          borderRadius: 6,
          backgroundColor: theme.colors.surfaceMuted,
        }}
      />
      <View
        style={{
          height: 12,
          width: '90%',
          borderRadius: 6,
          backgroundColor: theme.colors.surfaceMuted,
        }}
      />
      <View
        style={{
          height: 12,
          width: '72%',
          borderRadius: 6,
          backgroundColor: theme.colors.surfaceMuted,
        }}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  buttonBase: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    gap: 8,
  },
  buttonLabel: {
    fontWeight: '600',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    gap: 5,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 10,
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 20,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 15,
  },
  tagInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addTagButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  selectedTagText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
