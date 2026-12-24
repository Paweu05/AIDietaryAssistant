import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { getDatabase } from '@/src/db/database';
import { getUserProfile, upsertUserProfile } from '@/src/db/repositories/profileRepo';
import { type ApiKeySource, getEffectiveApiKey } from '@/src/services/apiKeyStorage';
import type { UserProfile, UserProfileInput } from '@/src/types/models';

interface AppContextValue {
  isReady: boolean;
  initError: string | null;
  profile: UserProfile | null;
  hasApiKey: boolean;
  apiKeySource: ApiKeySource;
  dataVersion: number;
  refreshProfile: () => Promise<UserProfile | null>;
  saveProfile: (input: UserProfileInput) => Promise<UserProfile>;
  refreshApiKeyStatus: () => Promise<void>;
  bumpDataVersion: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [isReady, setIsReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [apiKeySource, setApiKeySource] = useState<ApiKeySource>('none');
  const [dataVersion, setDataVersion] = useState(0);

  const refreshApiKeyStatus = useCallback(async () => {
    const info = await getEffectiveApiKey();
    setHasApiKey(Boolean(info.key));
    setApiKeySource(info.source);
  }, []);

  const refreshProfile = useCallback(async () => {
    const loaded = await getUserProfile();
    setProfile(loaded);
    return loaded;
  }, []);

  const saveProfile = useCallback(async (input: UserProfileInput) => {
    const saved = await upsertUserProfile(input);
    setProfile(saved);
    setDataVersion((v) => v + 1);
    return saved;
  }, []);

  const bumpDataVersion = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await getDatabase();
        const [loadedProfile, keyInfo] = await Promise.all([
          getUserProfile(),
          getEffectiveApiKey(),
        ]);
        if (!active) return;
        setProfile(loadedProfile);
        setHasApiKey(Boolean(keyInfo.key));
        setApiKeySource(keyInfo.source);
        setIsReady(true);
      } catch (err) {
        if (!active) return;
        setInitError(
          err instanceof Error
            ? `Błąd uruchamiania bazy danych: ${err.message}`
            : 'Nie udało się uruchomić lokalnej bazy danych.'
        );
        setIsReady(true);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      isReady,
      initError,
      profile,
      hasApiKey,
      apiKeySource,
      dataVersion,
      refreshProfile,
      saveProfile,
      refreshApiKeyStatus,
      bumpDataVersion,
    }),
    [
      isReady,
      initError,
      profile,
      hasApiKey,
      apiKeySource,
      dataVersion,
      refreshProfile,
      saveProfile,
      refreshApiKeyStatus,
      bumpDataVersion,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
