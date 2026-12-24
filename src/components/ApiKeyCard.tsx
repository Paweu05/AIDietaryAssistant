import React, { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { CheckCircle2, ExternalLink, KeyRound, ShieldCheck, Trash2 } from 'lucide-react-native';

import { Badge, Button, Card, LabeledInput } from '@/src/components/ui';
import { useApp } from '@/src/context/AppContext';
import { useTheme } from '@/src/context/ThemeContext';
import {
  deleteApiKey,
  getStoredApiKey,
  maskApiKey,
  saveApiKey,
} from '@/src/services/apiKeyStorage';
import { testApiKey } from '@/src/services/gemini';

export function ApiKeyCard({
  compact = false,
  onStatusChanged,
}: {
  compact?: boolean;
  onStatusChanged?: () => void;
}) {
  const { theme } = useTheme();
  const { apiKeySource, hasApiKey, refreshApiKeyStatus } = useApp();

  const [inputKey, setInputKey] = useState('');
  const [storedMasked, setStoredMasked] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const loadStored = async () => {
    const stored = await getStoredApiKey();
    setStoredMasked(stored ? maskApiKey(stored) : null);
  };

  useEffect(() => {
    void loadStored();
  }, [hasApiKey, apiKeySource]);

  const handleSave = async () => {
    if (!inputKey.trim()) {
      setStatusMessage({ ok: false, text: 'Wklej najpierw swój klucz API Gemini.' });
      return;
    }
    setSaving(true);
    setStatusMessage(null);
    try {
      await saveApiKey(inputKey.trim());
      setInputKey('');
      await refreshApiKeyStatus();
      await loadStored();
      onStatusChanged?.();
      setStatusMessage({
        ok: true,
        text: 'Klucz zapisany bezpiecznie w pęku kluczy urządzenia (SecureStore).',
      });
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Nie udało się zapisać klucza.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setStatusMessage(null);
    try {
      const override = inputKey.trim() || undefined;
      const result = await testApiKey(override);
      if (override) {
        // Auto-save working key so the user doesn't have to tap twice
        await saveApiKey(override);
        setInputKey('');
        await refreshApiKeyStatus();
        await loadStored();
        onStatusChanged?.();
      }
      setStatusMessage({
        ok: true,
        text: override
          ? `${result.messagePl} Klucz został automatycznie zapisany.`
          : result.messagePl,
      });
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Nie udało się połączyć z Gemini API.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    setStatusMessage(null);
    try {
      await deleteApiKey();
      setStoredMasked(null);
      await refreshApiKeyStatus();
      onStatusChanged?.();
      setStatusMessage({ ok: true, text: 'Usunięto klucz z pamięci urządzenia.' });
    } catch {
      setStatusMessage({ ok: false, text: 'Nie udało się usunąć klucza.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View
          style={[
            styles.iconCircle,
            { backgroundColor: theme.colors.primarySoft, borderRadius: theme.radii.md },
          ]}
        >
          <KeyRound size={20} color={theme.colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[theme.typography.subtitle, { color: theme.colors.text }]}>
            Klucz API Gemini
          </Text>
          <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
            Przechowywany wyłącznie lokalnie (Keychain / Keystore)
          </Text>
        </View>
      </View>

      <View style={styles.statusRow}>
        {hasApiKey ? (
          <Badge
            tone="primary"
            icon={<CheckCircle2 size={14} color={theme.colors.primaryText} />}
            label={
              apiKeySource === 'secure_store'
                ? `Aktywny (SecureStore): ${storedMasked ?? '••••'}`
                : 'Aktywny ze zmiennej EXPO_PUBLIC_GEMINI_API_KEY'
            }
          />
        ) : (
          <Badge tone="warning" label="Nie skonfigurowano klucza API" />
        )}
      </View>

      <LabeledInput
        label={storedMasked ? 'Zmień klucz API (zostanie nadpisany)' : 'Twój klucz API Google Gemini'}
        value={inputKey}
        onChangeText={setInputKey}
        placeholder="AIzaSy..."
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
      />

      <View style={styles.actions}>
        <Button
          label="Testuj połączenie"
          variant="secondary"
          size="sm"
          onPress={handleTest}
          loading={testing}
          style={{ flex: 1 }}
        />
        <Button
          label="Zapisz klucz"
          size="sm"
          onPress={handleSave}
          loading={saving}
          disabled={!inputKey.trim()}
          style={{ flex: 1 }}
        />
      </View>

      {storedMasked ? (
        <Button
          label="Usuń zapisany klucz"
          variant="danger"
          size="sm"
          onPress={handleDelete}
          disabled={saving || testing}
          icon={<Trash2 size={14} color={theme.colors.danger} />}
        />
      ) : null}

      {statusMessage ? (
        <View
          style={[
            styles.feedback,
            {
              backgroundColor: statusMessage.ok
                ? theme.colors.primarySoft
                : theme.colors.dangerSoft,
              borderRadius: theme.radii.md,
            },
          ]}
        >
          <Text
            style={[
              theme.typography.caption,
              { color: statusMessage.ok ? theme.colors.primaryText : theme.colors.danger },
            ]}
          >
            {statusMessage.text}
          </Text>
        </View>
      ) : null}

      {!compact ? (
        <View
          style={[
            styles.guideBox,
            {
              backgroundColor: theme.colors.surfaceMuted,
              borderRadius: theme.radii.md,
            },
          ]}
        >
          <View style={styles.guideTitleRow}>
            <ShieldCheck size={15} color={theme.colors.primary} />
            <Text style={[theme.typography.caption, { color: theme.colors.text, fontWeight: '700' }]}>
              Jak uzyskać darmowy klucz Gemini?
            </Text>
          </View>
          <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
            1. Otwórz Google AI Studio i zaloguj się kontem Google.{'\n'}
            2. Kliknij „Create API key” i skopiuj wygenerowany ciąg.{'\n'}
            3. Wklej go powyżej — aplikacja wysyła zapytania bezpośrednio z Twojego telefonu.
          </Text>
          <Pressable
            onPress={() => void Linking.openURL('https://aistudio.google.com/apikey')}
            style={styles.linkBtn}
          >
            <ExternalLink size={14} color={theme.colors.primary} />
            <Text style={[theme.typography.caption, { color: theme.colors.primary, fontWeight: '700' }]}>
              Otwórz Google AI Studio
            </Text>
          </Pressable>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconCircle: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  feedback: {
    padding: 10,
  },
  guideBox: {
    padding: 12,
    gap: 6,
  },
  guideTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
});
