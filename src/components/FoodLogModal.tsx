import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Camera, ImageIcon, PenLine, Sparkles, X } from 'lucide-react-native';

import { Badge, Button, Chip, LabeledInput } from '@/src/components/ui';
import {
  inferMealTypeFromCurrentTime,
  MEAL_TYPE_OPTIONS,
  TEXT_LOG_EXAMPLES,
} from '@/src/constants/options';
import { useTheme } from '@/src/context/ThemeContext';
import { parseMealFromPhoto, parseMealFromText } from '@/src/services/gemini';
import type {
  FoodLog,
  FoodLogSource,
  MealType,
  ParsedFoodResult,
  UserProfile,
} from '@/src/types/models';
import { pickAndPrepareMealPhoto } from '@/src/utils/image';

export type FoodLogModalMode = 'text' | 'photo_camera' | 'photo_gallery' | 'manual' | 'edit';

export interface FoodLogSavePayload {
  name: string;
  description: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  source: FoodLogSource;
  mealType: MealType;
}

const PORTION_MULTIPLIERS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export function FoodLogModal({
  visible,
  mode,
  editingLog,
  profile,
  onClose,
  onSave,
}: {
  visible: boolean;
  mode: FoodLogModalMode;
  editingLog: FoodLog | null;
  profile: UserProfile | null;
  onClose: () => void;
  onSave: (payload: FoodLogSavePayload) => Promise<void>;
}) {
  const { theme } = useTheme();
  const [step, setStep] = useState<'input' | 'review'>('input');
  const [inputMode, setInputMode] = useState<'text' | 'photo' | 'manual'>('text');

  const [textQuery, setTextQuery] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [photoMimeType, setPhotoMimeType] = useState<string>('image/jpeg');
  const [photoHint, setPhotoHint] = useState('');

  const [parsedResult, setParsedResult] = useState<ParsedFoodResult | null>(null);
  const [portionMultiplier, setPortionMultiplier] = useState(1);

  // Editable final fields
  const [mealType, setMealType] = useState<MealType>(() => inferMealTypeFromCurrentTime());
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [kcalText, setKcalText] = useState('');
  const [proteinText, setProteinText] = useState('');
  const [carbsText, setCarbsText] = useState('');
  const [fatText, setFatText] = useState('');

  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorPl, setErrorPl] = useState<string | null>(null);

  const applyParsedToFields = (parsed: ParsedFoodResult, mult: number) => {
    setName(parsed.name);
    setDescription(parsed.description);
    setKcalText(String(Math.round(parsed.kcal * mult)));
    setProteinText(String(Math.round(parsed.protein * mult)));
    setCarbsText(String(Math.round(parsed.carbs * mult)));
    setFatText(String(Math.round(parsed.fat * mult)));
  };

  useEffect(() => {
    if (!visible) return;
    setErrorPl(null);
    setAnalyzing(false);
    setSaving(false);
    setParsedResult(null);
    setPortionMultiplier(1);
    setTextQuery('');
    setPhotoHint('');
    setPhotoUri(null);
    setPhotoBase64(null);

    if (mode === 'edit' && editingLog) {
      setInputMode(editingLog.source === 'photo' ? 'photo' : 'text');
      setStep('review');
      setMealType(editingLog.mealType ?? inferMealTypeFromCurrentTime());
      setName(editingLog.name);
      setDescription(editingLog.description);
      setKcalText(String(editingLog.kcal));
      setProteinText(String(editingLog.protein));
      setCarbsText(String(editingLog.carbs));
      setFatText(String(editingLog.fat));
      return;
    }

    if (mode === 'manual') {
      setInputMode('manual');
      setStep('review');
      setMealType(inferMealTypeFromCurrentTime());
      setName('');
      setDescription('');
      setKcalText('');
      setProteinText('');
      setCarbsText('');
      setFatText('');
      return;
    }

    setMealType(inferMealTypeFromCurrentTime());

    if (mode === 'photo_camera' || mode === 'photo_gallery') {
      setInputMode('photo');
      setStep('input');
      const source = mode === 'photo_camera' ? 'camera' : 'gallery';
      // Launch picker slightly after modal mounts so iOS presents smoothly
      const timer = setTimeout(() => {
        void handlePickPhoto(source);
      }, 150);
      return () => clearTimeout(timer);
    }

    setInputMode('text');
    setStep('input');
  }, [visible, mode, editingLog]);

  const handlePickPhoto = async (source: 'camera' | 'gallery') => {
    setErrorPl(null);
    const prepared = await pickAndPrepareMealPhoto(source);
    if (!prepared) {
      return;
    }
    setPhotoUri(prepared.uri);
    setPhotoBase64(prepared.base64);
    setPhotoMimeType(prepared.mimeType);
    // Automatically run Gemini Vision right after capturing/picking
    setAnalyzing(true);
    try {
      const parsed = await parseMealFromPhoto({
        base64Image: prepared.base64,
        mimeType: prepared.mimeType,
        userHint: photoHint.trim(),
        profile,
      });
      setParsedResult(parsed);
      setPortionMultiplier(1);
      applyParsedToFields(parsed, 1);
      setStep('review');
    } catch (err) {
      setErrorPl(
        err instanceof Error ? err.message : 'Nie udało się przeanalizować zdjęcia przez AI.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyzePhotoAgain = async () => {
    if (!photoBase64) return;
    setAnalyzing(true);
    setErrorPl(null);
    try {
      const parsed = await parseMealFromPhoto({
        base64Image: photoBase64,
        mimeType: photoMimeType,
        userHint: photoHint.trim(),
        profile,
      });
      setParsedResult(parsed);
      setPortionMultiplier(1);
      applyParsedToFields(parsed, 1);
      setStep('review');
    } catch (err) {
      setErrorPl(
        err instanceof Error ? err.message : 'Nie udało się przeanalizować zdjęcia.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyzeText = async () => {
    if (!textQuery.trim()) {
      setErrorPl('Wpisz opis posiłku, np. „2 jajka i kromka chleba żytniego”.');
      return;
    }
    setAnalyzing(true);
    setErrorPl(null);
    try {
      const parsed = await parseMealFromText({
        description: textQuery.trim(),
        profile,
      });
      setParsedResult(parsed);
      setPortionMultiplier(1);
      applyParsedToFields(parsed, 1);
      setStep('review');
    } catch (err) {
      setErrorPl(
        err instanceof Error ? err.message : 'Nie udało się przeanalizować opisu posiłku.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSelectMultiplier = (mult: number) => {
    setPortionMultiplier(mult);
    if (parsedResult) {
      applyParsedToFields(parsedResult, mult);
    }
  };

  const handleSave = async () => {
    const cleanName = name.trim();
    const kcal = Math.round(Number(kcalText.replace(',', '.')) || 0);
    const protein = Math.round(Number(proteinText.replace(',', '.')) || 0);
    const carbs = Math.round(Number(carbsText.replace(',', '.')) || 0);
    const fat = Math.round(Number(fatText.replace(',', '.')) || 0);

    if (!cleanName) {
      setErrorPl('Podaj nazwę posiłku.');
      return;
    }
    if (kcal <= 0 && protein === 0 && carbs === 0 && fat === 0) {
      setErrorPl('Podaj szacowaną kaloryczność większą od zera.');
      return;
    }

    setSaving(true);
    setErrorPl(null);
    try {
      const source: FoodLogSource =
        mode === 'edit' && editingLog
          ? editingLog.source
          : inputMode === 'photo'
            ? 'photo'
            : 'text';

      await onSave({
        name: cleanName,
        description: description.trim(),
        kcal,
        protein,
        carbs,
        fat,
        source,
        mealType,
      });
    } catch (err) {
      setErrorPl(err instanceof Error ? err.message : 'Nie udało się zapisać posiłku.');
    } finally {
      setSaving(false);
    }
  };

  const title =
    mode === 'edit'
      ? 'Edytuj posiłek'
      : inputMode === 'photo'
        ? 'Analiza posiłku ze zdjęcia'
        : inputMode === 'manual'
          ? 'Dodaj posiłek'
          : 'Opisz posiłek (AI)';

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
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              {inputMode === 'photo' ? (
                <Camera size={20} color={theme.colors.primary} />
              ) : inputMode === 'manual' ? (
                <PenLine size={20} color={theme.colors.primary} />
              ) : (
                <Sparkles size={20} color={theme.colors.primary} />
              )}
              <Text style={[theme.typography.subtitle, { color: theme.colors.text }]}>
                {title}
              </Text>
            </View>
            <Pressable onPress={onClose} disabled={analyzing || saving} style={{ padding: 4 }}>
              <X size={22} color={theme.colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            style={{ maxHeight: 540 }}
            contentContainerStyle={{ gap: 12, paddingBottom: 10 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {step === 'input' && inputMode === 'text' ? (
              <>
                <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                  Opisz normalnymi słowami, co zjadłeś. Gemini AI oszacuje gramatury, kalorie i
                  makroskładniki.
                </Text>
                <TextInput
                  value={textQuery}
                  onChangeText={setTextQuery}
                  placeholder="Np. 2 jajka na miękko, bułka grahamka i 10 g masła"
                  placeholderTextColor={theme.colors.textMuted}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                  style={[
                    styles.textArea,
                    {
                      backgroundColor: theme.colors.surfaceMuted,
                      borderColor: theme.colors.border,
                      borderRadius: theme.radii.md,
                      color: theme.colors.text,
                    },
                  ]}
                />

                <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                  Przykłady do szybkiego wyboru:
                </Text>
                <View style={styles.chipWrap}>
                  {TEXT_LOG_EXAMPLES.map((example) => (
                    <Chip
                      key={example}
                      label={example}
                      onPress={() => setTextQuery(example)}
                    />
                  ))}
                </View>

                <Button
                  label="Przelicz przez AI"
                  onPress={handleAnalyzeText}
                  loading={analyzing}
                  icon={<Sparkles size={16} color={theme.colors.textInverse} />}
                />
                <Button
                  label="Wpisz wartości ręcznie"
                  variant="ghost"
                  onPress={() => {
                    setInputMode('manual');
                    setStep('review');
                  }}
                />
              </>
            ) : null}

            {step === 'input' && inputMode === 'photo' ? (
              <>
                {photoUri ? (
                  <Image source={{ uri: photoUri }} style={styles.previewImage} />
                ) : (
                  <View
                    style={[
                      styles.photoPlaceholder,
                      {
                        backgroundColor: theme.colors.surfaceMuted,
                        borderColor: theme.colors.borderStrong,
                        borderRadius: theme.radii.lg,
                      },
                    ]}
                  >
                    <Camera size={32} color={theme.colors.textMuted} />
                    <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                      Wybierz zdjęcie lub zrób fotografię posiłku
                    </Text>
                  </View>
                )}

                {analyzing ? (
                  <View
                    style={[
                      styles.analyzingBox,
                      { backgroundColor: theme.colors.primarySoft, borderRadius: theme.radii.md },
                    ]}
                  >
                    <ActivityIndicator size="small" color={theme.colors.primary} />
                    <Text style={[theme.typography.caption, { color: theme.colors.primaryText }]}>
                      Gemini Vision analizuje zdjęcie i szacuje makroskładniki...
                    </Text>
                  </View>
                ) : null}

                <LabeledInput
                  label="Opcjonalna podpowiedź dla AI (np. gramatura, rodzaj sosu)"
                  value={photoHint}
                  onChangeText={setPhotoHint}
                  placeholder="Np. sos jogurtowy, bez cukru, porcja ok. 300 g"
                />

                <View style={styles.row}>
                  <Button
                    label="Aparat"
                    variant="secondary"
                    onPress={() => void handlePickPhoto('camera')}
                    disabled={analyzing}
                    icon={<Camera size={16} color={theme.colors.primaryText} />}
                    style={{ flex: 1 }}
                  />
                  <Button
                    label="Galeria"
                    variant="secondary"
                    onPress={() => void handlePickPhoto('gallery')}
                    disabled={analyzing}
                    icon={<ImageIcon size={16} color={theme.colors.primaryText} />}
                    style={{ flex: 1 }}
                  />
                </View>

                {photoBase64 && !analyzing ? (
                  <Button
                    label="Analizuj zdjęcie ponownie"
                    onPress={handleAnalyzePhotoAgain}
                    icon={<Sparkles size={16} color={theme.colors.textInverse} />}
                  />
                ) : null}
              </>
            ) : null}

            {step === 'review' ? (
              <>
                {photoUri ? <Image source={{ uri: photoUri }} style={styles.reviewThumb} /> : null}

                {parsedResult ? (
                  <View
                    style={[
                      styles.parsedHeaderBox,
                      {
                        backgroundColor: theme.colors.surfaceMuted,
                        borderRadius: theme.radii.md,
                      },
                    ]}
                  >
                    <View style={styles.parsedBadgeRow}>
                      <Badge
                        tone={
                          parsedResult.confidence === 'wysoka'
                            ? 'primary'
                            : parsedResult.confidence === 'średnia'
                              ? 'info'
                              : 'warning'
                        }
                        label={`Pewność szacunku: ${parsedResult.confidence}`}
                      />
                    </View>
                    {parsedResult.notesPl ? (
                      <Text
                        style={[
                          theme.typography.caption,
                          { color: theme.colors.textSecondary, marginTop: 6 },
                        ]}
                      >
                        {parsedResult.notesPl}
                      </Text>
                    ) : null}

                    <Text
                      style={[
                        theme.typography.micro,
                        { color: theme.colors.textMuted, marginTop: 10, marginBottom: 6 },
                      ]}
                    >
                      Mnożnik porcji:
                    </Text>
                    <View style={styles.chipWrap}>
                      {PORTION_MULTIPLIERS.map((m) => (
                        <Chip
                          key={m}
                          label={`${m}×`}
                          selected={portionMultiplier === m}
                          onPress={() => handleSelectMultiplier(m)}
                        />
                      ))}
                    </View>

                    {parsedResult.items.length > 0 ? (
                      <View style={{ marginTop: 8, gap: 4 }}>
                        <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>
                          Wykryte składniki:
                        </Text>
                        {parsedResult.items.map((item, idx) => (
                          <Text
                            key={`${item.name}-${idx}`}
                            style={[theme.typography.caption, { color: theme.colors.text }]}
                          >
                            {`• ${item.name} (${Math.round(
                              (item.portionGramsOrMl ?? item.grams) * portionMultiplier
                            )} ${item.unit ?? 'g'}): ${Math.round(
                              item.kcal * portionMultiplier
                            )} kcal (B:${Math.round(item.protein * portionMultiplier)} W:${Math.round(
                              item.carbs * portionMultiplier
                            )} T:${Math.round(item.fat * portionMultiplier)})`}
                          </Text>
                        ))}
                      </View>
                    ) : null}
                  </View>
                ) : null}

                <View style={{ gap: 6 }}>
                  <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                    Typ posiłku
                  </Text>
                  <View style={styles.chipWrap}>
                    {MEAL_TYPE_OPTIONS.map((opt) => (
                      <Chip
                        key={opt.value}
                        label={opt.label}
                        selected={mealType === opt.value}
                        onPress={() => setMealType(opt.value)}
                      />
                    ))}
                  </View>
                </View>

                <LabeledInput
                  label="Nazwa posiłku"
                  value={name}
                  onChangeText={setName}
                  placeholder="Np. Jajecznica z 3 jaj z chlebem"
                />

                <LabeledInput
                  label="Opis (opcjonalnie)"
                  value={description}
                  onChangeText={setDescription}
                  placeholder="Krótki opis składników"
                />

                <View style={styles.macroGrid}>
                  <LabeledInput
                    label="Kalorie (kcal)"
                    value={kcalText}
                    onChangeText={setKcalText}
                    keyboardType="numeric"
                    containerStyle={{ flex: 1 }}
                  />
                  <LabeledInput
                    label="Białko (g)"
                    value={proteinText}
                    onChangeText={setProteinText}
                    keyboardType="numeric"
                    containerStyle={{ flex: 1 }}
                  />
                </View>

                <View style={styles.macroGrid}>
                  <LabeledInput
                    label="Węglowodany (g)"
                    value={carbsText}
                    onChangeText={setCarbsText}
                    keyboardType="numeric"
                    containerStyle={{ flex: 1 }}
                  />
                  <LabeledInput
                    label="Tłuszcze (g)"
                    value={fatText}
                    onChangeText={setFatText}
                    keyboardType="numeric"
                    containerStyle={{ flex: 1 }}
                  />
                </View>

                <View style={styles.row}>
                  {mode !== 'edit' && mode !== 'manual' ? (
                    <Button
                      label="Wróć"
                      variant="outline"
                      onPress={() => setStep('input')}
                      disabled={saving}
                      style={{ flex: 1 }}
                    />
                  ) : (
                    <Button
                      label="Anuluj"
                      variant="outline"
                      onPress={onClose}
                      disabled={saving}
                      style={{ flex: 1 }}
                    />
                  )}
                  <Button
                    label={mode === 'edit' ? 'Zapisz zmiany' : 'Zapisz w dzienniku'}
                    onPress={handleSave}
                    loading={saving}
                    style={{ flex: 1.6 }}
                  />
                </View>
              </>
            ) : null}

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
          </ScrollView>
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
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  textArea: {
    borderWidth: 1,
    padding: 12,
    minHeight: 88,
    fontSize: 15,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  previewImage: {
    width: '100%',
    height: 190,
    borderRadius: 14,
  },
  reviewThumb: {
    width: '100%',
    height: 130,
    borderRadius: 12,
  },
  photoPlaceholder: {
    height: 150,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  analyzingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
  },
  parsedHeaderBox: {
    padding: 12,
  },
  parsedBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  macroGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  errorBox: {
    padding: 10,
  },
});
