import * as SecureStore from 'expo-secure-store';

const GEMINI_API_KEY_STORE_KEY = 'gemini_api_key';

export type ApiKeySource = 'secure_store' | 'env' | 'none';

export async function getStoredApiKey(): Promise<string | null> {
  try {
    const key = await SecureStore.getItemAsync(GEMINI_API_KEY_STORE_KEY);
    return key && key.trim().length > 0 ? key.trim() : null;
  } catch {
    return null;
  }
}

export async function getEffectiveApiKey(): Promise<{
  key: string | null;
  source: ApiKeySource;
}> {
  const stored = await getStoredApiKey();
  if (stored) {
    return { key: stored, source: 'secure_store' };
  }

  const envKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY;
  if (envKey && envKey.trim().length > 0) {
    return { key: envKey.trim(), source: 'env' };
  }

  return { key: null, source: 'none' };
}

export async function saveApiKey(rawKey: string): Promise<void> {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    throw new Error('Klucz API nie może być pusty.');
  }
  await SecureStore.setItemAsync(GEMINI_API_KEY_STORE_KEY, trimmed);
}

export async function deleteApiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(GEMINI_API_KEY_STORE_KEY);
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 10) {
    return '••••••••';
  }
  return `${trimmed.slice(0, 6)}••••••${trimmed.slice(-4)}`;
}
