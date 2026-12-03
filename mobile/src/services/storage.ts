import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { detectDefaultLanguage } from '../i18n';
import {
  ActiveSosState,
  AppSettings,
  EmergencyContact,
  PoliceStation,
  QueuedApiRequest,
  SafeTimer,
  UserProfile,
} from '../types';

const KEYS = {
  PROFILE: 'shesafe_profile',
  CONTACTS: 'shesafe_contacts',
  CACHED_PLACES: 'shesafe_cached_places',
  ACTIVE_SOS: 'shesafe_active_sos',
  ACTIVE_TIMER: 'shesafe_active_timer',
  SETTINGS: 'shesafe_settings',
  OFFLINE_QUEUE: 'shesafe_offline_queue',
  LAST_LOCATION: 'shesafe_last_location',
};

const PIN_KEY = 'shesafe_app_lock_pin';

export const DEFAULT_SETTINGS: AppSettings = {
  language: detectDefaultLanguage(),
  darkMode: false,
  shakeEnabled: false,
  shakeSensitivity: 'medium',
  fakeCallDefaultName: 'Mom',
  quickSosNotification: false,
  appLockEnabled: false,
  appLockPin: '',
  onboardingDone: false,
};

export async function saveCachedProfile(profile: UserProfile | null): Promise<void> {
  if (!profile) {
    await AsyncStorage.removeItem(KEYS.PROFILE);
    return;
  }
  await AsyncStorage.setItem(KEYS.PROFILE, JSON.stringify(profile));
}

export async function loadCachedProfile(): Promise<UserProfile | null> {
  const raw = await AsyncStorage.getItem(KEYS.PROFILE);
  return raw ? (JSON.parse(raw) as UserProfile) : null;
}

export async function saveCachedContacts(contacts: EmergencyContact[]): Promise<void> {
  await AsyncStorage.setItem(KEYS.CONTACTS, JSON.stringify(contacts));
}

export async function loadCachedContacts(): Promise<EmergencyContact[]> {
  const raw = await AsyncStorage.getItem(KEYS.CONTACTS);
  return raw ? (JSON.parse(raw) as EmergencyContact[]) : [];
}

export async function saveCachedPlaces(places: PoliceStation[]): Promise<void> {
  await AsyncStorage.setItem(KEYS.CACHED_PLACES, JSON.stringify(places));
}

export async function loadCachedPlaces(): Promise<PoliceStation[]> {
  const raw = await AsyncStorage.getItem(KEYS.CACHED_PLACES);
  return raw ? (JSON.parse(raw) as PoliceStation[]) : [];
}

export async function saveActiveSos(sos: ActiveSosState | null): Promise<void> {
  if (!sos) {
    await AsyncStorage.removeItem(KEYS.ACTIVE_SOS);
    return;
  }
  await AsyncStorage.setItem(KEYS.ACTIVE_SOS, JSON.stringify(sos));
}

export async function loadActiveSos(): Promise<ActiveSosState | null> {
  const raw = await AsyncStorage.getItem(KEYS.ACTIVE_SOS);
  return raw ? (JSON.parse(raw) as ActiveSosState) : null;
}

export async function saveActiveTimer(timer: SafeTimer | null): Promise<void> {
  if (!timer) {
    await AsyncStorage.removeItem(KEYS.ACTIVE_TIMER);
    return;
  }
  await AsyncStorage.setItem(KEYS.ACTIVE_TIMER, JSON.stringify(timer));
}

export async function loadActiveTimer(): Promise<SafeTimer | null> {
  const raw = await AsyncStorage.getItem(KEYS.ACTIVE_TIMER);
  return raw ? (JSON.parse(raw) as SafeTimer) : null;
}

export async function saveLastLocation(loc: { lat: number; lng: number }): Promise<void> {
  await AsyncStorage.setItem(KEYS.LAST_LOCATION, JSON.stringify({ ...loc, ts: Date.now() }));
}

export async function loadLastLocation(): Promise<{ lat: number; lng: number } | null> {
  const raw = await AsyncStorage.getItem(KEYS.LAST_LOCATION);
  return raw ? (JSON.parse(raw) as { lat: number; lng: number }) : null;
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  if (settings.appLockPin) {
    await SecureStore.setItemAsync(PIN_KEY, settings.appLockPin);
  }
  const safeCopy = { ...settings, appLockPin: '' };
  await AsyncStorage.setItem(KEYS.SETTINGS, JSON.stringify(safeCopy));
}

export async function loadSettings(): Promise<AppSettings> {
  const raw = await AsyncStorage.getItem(KEYS.SETTINGS);
  const pin = (await SecureStore.getItemAsync(PIN_KEY)) || '';
  if (!raw) {
    return { ...DEFAULT_SETTINGS, appLockPin: pin };
  }
  return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>), appLockPin: pin };
}

export async function loadOfflineQueue(): Promise<QueuedApiRequest[]> {
  const raw = await AsyncStorage.getItem(KEYS.OFFLINE_QUEUE);
  return raw ? (JSON.parse(raw) as QueuedApiRequest[]) : [];
}

export async function saveOfflineQueue(queue: QueuedApiRequest[]): Promise<void> {
  await AsyncStorage.setItem(KEYS.OFFLINE_QUEUE, JSON.stringify(queue));
}

export async function clearAllLocalData(): Promise<void> {
  await AsyncStorage.multiRemove(Object.values(KEYS));
  await SecureStore.deleteItemAsync(PIN_KEY);
}
