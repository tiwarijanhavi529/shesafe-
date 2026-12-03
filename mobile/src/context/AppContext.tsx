import NetInfo from '@react-native-community/netinfo';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, clearAuthToken, getAuthToken } from '../api';
import { translate } from '../i18n';
import {
  registerAndroidQuickShortcuts,
  setQuickSosNotificationEnabled,
  setupNotificationChannelsAndCategories,
} from '../services/notifications';
import { flushOfflineQueue, subscribeQueueStatus } from '../services/offlineQueue';
import {
  clearAllLocalData,
  DEFAULT_SETTINGS,
  loadCachedContacts,
  loadCachedProfile,
  loadSettings,
  saveCachedContacts,
  saveCachedProfile,
  saveSettings,
} from '../services/storage';
import { DarkTheme, LightTheme, ThemeColors } from '../theme/colors';
import { AppSettings, EmergencyContact, UserProfile } from '../types';

interface AppContextValue {
  ready: boolean;
  isRegistered: boolean;
  profile: UserProfile | null;
  contacts: EmergencyContact[];
  settings: AppSettings;
  colors: ThemeColors;
  isOffline: boolean;
  queuedCount: number;
  isSyncing: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
  setProfileAndContacts: (profile: UserProfile | null, contacts?: EmergencyContact[]) => Promise<void>;
  refreshFromServer: () => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  logoutAndWipeLocal: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [hasToken, setHasToken] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [isOffline, setIsOffline] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [token, cachedProfile, cachedContacts, savedSettings] = await Promise.all([
          getAuthToken(),
          loadCachedProfile(),
          loadCachedContacts(),
          loadSettings(),
        ]);
        setHasToken(Boolean(token));
        setProfile(cachedProfile);
        setContacts(cachedContacts);
        setSettings(savedSettings);

        await setupNotificationChannelsAndCategories();
        await registerAndroidQuickShortcuts();
        await setQuickSosNotificationEnabled(savedSettings.quickSosNotification);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  useEffect(() => {
    const unsubNet = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOffline(!online);
      if (online) {
        flushOfflineQueue().catch(() => {});
      }
    });
    const unsubQueue = subscribeQueueStatus((count, syncing) => {
      setQueuedCount(count);
      setIsSyncing(syncing);
    });
    return () => {
      unsubNet();
      unsubQueue();
    };
  }, []);

  const refreshFromServer = useCallback(async () => {
    const token = await getAuthToken();
    if (!token) return;
    try {
      const [me, cnt] = await Promise.all([
        apiRequest<UserProfile>('/me'),
        apiRequest<EmergencyContact[]>('/contacts'),
      ]);
      setProfile(me);
      setContacts(cnt);
      setHasToken(true);
      await saveCachedProfile(me);
      await saveCachedContacts(cnt);
    } catch {
      // keep cached data offline
    }
  }, []);

  useEffect(() => {
    if (ready && hasToken) {
      refreshFromServer().catch(() => {});
    }
  }, [ready, hasToken, refreshFromServer]);

  const setProfileAndContacts = useCallback(
    async (newProfile: UserProfile | null, newContacts?: EmergencyContact[]) => {
      setProfile(newProfile);
      await saveCachedProfile(newProfile);
      setHasToken(Boolean(newProfile));
      if (newContacts) {
        setContacts(newContacts);
        await saveCachedContacts(newContacts);
      }
      if (newProfile?.language && newProfile.language !== settings.language) {
        const next = { ...settings, language: newProfile.language };
        setSettings(next);
        await saveSettings(next);
      }
    },
    [settings]
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const next = { ...settings, ...patch };
      setSettings(next);
      await saveSettings(next);
      if (patch.quickSosNotification !== undefined) {
        await setQuickSosNotificationEnabled(patch.quickSosNotification);
      }
    },
    [settings]
  );

  const logoutAndWipeLocal = useCallback(async () => {
    await clearAuthToken();
    await clearAllLocalData();
    setHasToken(false);
    setProfile(null);
    setContacts([]);
    setSettings({ ...DEFAULT_SETTINGS, onboardingDone: true });
  }, []);

  const t = useCallback(
    (key: string, params?: Record<string, string | number>) =>
      translate(settings.language, key, params),
    [settings.language]
  );

  return (
    <AppContext.Provider
      value={{
        ready,
        isRegistered: hasToken && Boolean(profile),
        profile,
        contacts,
        settings,
        colors: settings.darkMode ? DarkTheme : LightTheme,
        isOffline,
        queuedCount,
        isSyncing,
        t,
        setProfileAndContacts,
        refreshFromServer,
        updateSettings,
        logoutAndWipeLocal,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
