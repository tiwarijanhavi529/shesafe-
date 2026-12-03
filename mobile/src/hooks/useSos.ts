import * as Battery from 'expo-battery';
import * as Haptics from 'expo-haptics';
import * as SMS from 'expo-sms';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Vibration } from 'react-native';
import { apiRequest } from '../api';
import {
  startChunkedSosRecording,
  stopChunkedSosRecording,
} from '../services/audioRecorder';
import {
  startBackgroundLocationTracking,
  stopBackgroundLocationTracking,
} from '../services/locationTask';
import {
  dismissActiveSosNotification,
  showActiveSosNotification,
} from '../services/notifications';
import { enqueueApiCall, flushOfflineQueue, subscribeQueueStatus } from '../services/offlineQueue';
import { buildLocalSafeStoppedMessage, buildLocalSosMessage } from '../services/sosMessage';
import {
  loadActiveSos,
  loadCachedContacts,
  loadCachedPlaces,
  loadCachedProfile,
  saveActiveSos,
} from '../services/storage';
import { ActiveSosState, ContactResponseItem, EmergencyContact, PoliceStation } from '../types';
import { useLocation } from './useLocation';

export function useSos(onPermissionNeeded?: (kind: 'location' | 'backgroundLocation' | 'microphone') => Promise<boolean>) {
  const [activeSos, setActiveSos] = useState<ActiveSosState | null>(null);
  const [sosError, setSosError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const activeSosRef = useRef<ActiveSosState | null>(null);
  const seenResponseIds = useRef<Set<string>>(new Set());
  const lowBatterySentRef = useRef<boolean>(false);
  const { getBestLocation, getBatteryPercent } = useLocation();

  const syncState = useCallback(async (sos: ActiveSosState | null) => {
    activeSosRef.current = sos;
    setActiveSos(sos);
    await saveActiveSos(sos);
  }, []);

  // Resume active SOS on app launch/restart and refresh when offline queue syncs
  useEffect(() => {
    loadActiveSos().then(async (saved) => {
      if (saved) {
        saved.responses.forEach((r) => seenResponseIds.current.add(r.response_id));
        activeSosRef.current = saved;
        setActiveSos(saved);
        await startBackgroundLocationTracking();
        await showActiveSosNotification();
        await startChunkedSosRecording(() => activeSosRef.current?.event_id || null);
      }
    });
    const unsubQueue = subscribeQueueStatus(async (_count, syncing) => {
      if (!syncing && activeSosRef.current?.pending_sync) {
        const refreshed = await loadActiveSos();
        if (refreshed && !refreshed.pending_sync) {
          activeSosRef.current = refreshed;
          setActiveSos(refreshed);
        }
      }
    });
    return () => unsubQueue();
  }, []);

  // Poll tracking endpoint every 10s for contact responses + sync location
  useEffect(() => {
    if (!activeSos) return;
    const interval = setInterval(async () => {
      const current = activeSosRef.current;
      if (!current || current.event_id.startsWith('offline_')) return;
      try {
        const data = await apiRequest<{
          active: boolean;
          responses: ContactResponseItem[];
          last_location?: { lat: number; lng: number; ts?: string } | null;
        }>(`/track/${current.event_id}/data`);

        const incoming = data.responses || [];
        let hasNew = false;
        for (const r of incoming) {
          if (!seenResponseIds.current.has(r.response_id)) {
            seenResponseIds.current.add(r.response_id);
            hasNew = true;
          }
        }
        if (hasNew) {
          Vibration.vibrate([0, 300, 120, 300]);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        }
        const updated: ActiveSosState = {
          ...current,
          responses: incoming,
          last_location: data.last_location || current.last_location,
        };
        await syncState(updated);
      } catch {
        // Offline or transient poll error; ignore silently
      }
    }, 10000);
    return () => clearInterval(interval);
  }, [activeSos?.event_id, syncState]);

  // Monitor low battery (<10%) during active SOS
  useEffect(() => {
    if (!activeSos) {
      lowBatterySentRef.current = false;
      return;
    }
    const sub = Battery.addBatteryLevelListener(async ({ batteryLevel }) => {
      const pct = Math.round(batteryLevel * 100);
      if (pct > 0 && pct < 10 && !lowBatterySentRef.current && activeSosRef.current) {
        lowBatterySentRef.current = true;
        const gps = await getBestLocation();
        const payload = { lat: gps.lat, lng: gps.lng, battery_level: pct };
        const current = activeSosRef.current;
        if (current.event_id.startsWith('offline_')) {
          await enqueueApiCall({
            kind: 'sos_battery',
            client_event_id: current.client_event_id,
            event_id: current.event_id,
            payload,
          });
        } else {
          try {
            await apiRequest(`/sos/${current.event_id}/battery-alert`, {
              method: 'POST',
              body: JSON.stringify(payload),
            });
          } catch {
            await enqueueApiCall({
              kind: 'sos_battery',
              client_event_id: current.client_event_id,
              event_id: current.event_id,
              payload,
            });
          }
        }
      }
    });
    return () => sub.remove();
  }, [activeSos?.event_id, getBestLocation]);

  const openSmsComposer = useCallback(async (phones: string[], message: string) => {
    const cleanPhones = phones.filter(Boolean);
    if (cleanPhones.length === 0) return;
    try {
      const available = await SMS.isAvailableAsync();
      if (available) {
        await SMS.sendSMSAsync(cleanPhones, message);
      }
    } catch {
      // Do not block SOS if SMS composer fails
    }
  }, []);

  const triggerSos = useCallback(
    async (isTest = false): Promise<ActiveSosState | null> => {
      setBusy(true);
      setSosError(null);
      try {
        Vibration.vibrate([0, 400, 150, 400]);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});

        if (onPermissionNeeded) {
          const fgGranted = await onPermissionNeeded('location');
          if (fgGranted) {
            await onPermissionNeeded('backgroundLocation');
          }
        }

        const [gps, batteryLevel, profile, contacts, cachedPlaces] = await Promise.all([
          getBestLocation(),
          getBatteryPercent(),
          loadCachedProfile(),
          loadCachedContacts(),
          loadCachedPlaces(),
        ]);

        const clientEventId = `cli_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const offlineEventId = `offline_${clientEventId}`;
        const cachedPolice = cachedPlaces.length > 0 ? cachedPlaces[0] : null;

        // Build immediate local alert message so SMS composer opens even offline before server replies
        const immediateMessage = buildLocalSosMessage({
          profile,
          lat: gps.lat,
          lng: gps.lng,
          trackingUrl: null,
          nearestPolice: cachedPolice,
          isTest,
          locationIsLastKnown: gps.isLastKnown,
        });

        const sortedContacts = [...contacts].sort((a, b) => (a.is_primary === b.is_primary ? 0 : a.is_primary ? -1 : 1));
        const smsPhones = isTest
          ? profile?.phone
            ? [profile.phone]
            : []
          : sortedContacts.map((c) => c.phone || '').filter(Boolean);

        // Immediately start Active SOS UI
        const initialSos: ActiveSosState = {
          event_id: offlineEventId,
          client_event_id: clientEventId,
          tracking_url: '',
          alert_message: immediateMessage,
          nearest_police: cachedPolice,
          contacts: sortedContacts,
          is_test: isTest,
          started_at: new Date().toISOString(),
          last_location: gps.lat != null && gps.lng != null ? { lat: gps.lat, lng: gps.lng } : null,
          last_update_at: new Date().toISOString(),
          responses: [],
          is_recording: false,
          pending_sync: true,
        };
        await syncState(initialSos);
        await showActiveSosNotification();
        await startBackgroundLocationTracking();

        // Try backend SOS start (or queue offline)
        const sosPayload = {
          lat: gps.lat,
          lng: gps.lng,
          accuracy: gps.accuracy,
          location_unavailable: gps.unavailable,
          location_is_last_known: gps.isLastKnown,
          battery_level: batteryLevel,
          is_test: isTest,
          client_event_id: clientEventId,
          triggered_at: new Date().toISOString(),
        };

        let finalMessage = immediateMessage;
        let syncedFast = false;
        try {
          const res = await apiRequest<{
            event_id: string;
            tracking_url: string;
            alert_message: string;
            nearest_police: PoliceStation | null;
            contacts: EmergencyContact[];
          }>(
            '/sos',
            {
              method: 'POST',
              body: JSON.stringify(sosPayload),
            },
            2500
          );
          syncedFast = true;
          finalMessage = res.alert_message;
          await syncState({
            ...initialSos,
            event_id: res.event_id,
            tracking_url: res.tracking_url,
            alert_message: res.alert_message,
            nearest_police: res.nearest_police || cachedPolice,
            contacts: res.contacts.length ? res.contacts : sortedContacts,
            pending_sync: false,
          });
        } catch {
          setSosError('offline');
          await enqueueApiCall({
            kind: 'sos_start',
            client_event_id: clientEventId,
            payload: sosPayload,
          });
        }

        // Open native SMS composer immediately (uses server message if fast, or cached local message offline/slow)
        await openSmsComposer(smsPhones, finalMessage);
        if (!syncedFast) {
          flushOfflineQueue().catch(() => {});
        }

        // Request mic if needed and start 30s chunked recording (never blocks SOS if denied)
        if (onPermissionNeeded) {
          await onPermissionNeeded('microphone');
        }
        const recOk = await startChunkedSosRecording(() => activeSosRef.current?.event_id || null);
        if (activeSosRef.current) {
          await syncState({ ...activeSosRef.current, is_recording: recOk });
        }

        return activeSosRef.current;
      } catch (err) {
        setSosError(err instanceof Error ? err.message : 'SOS error');
        return activeSosRef.current;
      } finally {
        setBusy(false);
      }
    },
    [getBatteryPercent, getBestLocation, onPermissionNeeded, openSmsComposer, syncState]
  );

  const resendAlertSms = useCallback(async () => {
    const current = activeSosRef.current;
    if (!current) return;
    const profile = await loadCachedProfile();
    const phones = current.is_test
      ? profile?.phone
        ? [profile.phone]
        : []
      : current.contacts.map((c) => c.phone || '').filter(Boolean);
    await openSmsComposer(phones, current.alert_message);
  }, [openSmsComposer]);

  const stopSos = useCallback(async () => {
    const current = activeSosRef.current;
    if (!current) return;
    setBusy(true);
    try {
      await stopChunkedSosRecording(() => current.event_id);
      await stopBackgroundLocationTracking();
      await dismissActiveSosNotification();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

      const profile = await loadCachedProfile();
      const gps = await getBestLocation();
      const stopPayload = { lat: gps.lat, lng: gps.lng, reason: 'user_safe' };

      if (current.event_id.startsWith('offline_')) {
        await enqueueApiCall({
          kind: 'sos_stop',
          client_event_id: current.client_event_id,
          event_id: current.event_id,
          payload: stopPayload,
        });
      } else {
        try {
          await apiRequest(`/sos/${current.event_id}/stop`, {
            method: 'POST',
            body: JSON.stringify(stopPayload),
          });
        } catch {
          await enqueueApiCall({
            kind: 'sos_stop',
            client_event_id: current.client_event_id,
            event_id: current.event_id,
            payload: stopPayload,
          });
        }
      }

      const safeMsg = buildLocalSafeStoppedMessage(profile, current.is_test);
      const phones = current.is_test
        ? profile?.phone
          ? [profile.phone]
          : []
        : current.contacts.map((c) => c.phone || '').filter(Boolean);

      seenResponseIds.current.clear();
      await syncState(null);
      await openSmsComposer(phones, safeMsg);
      flushOfflineQueue().catch(() => {});
    } catch {
      Alert.alert('Error', 'Stopped locally. Please inform your contacts or call 112.');
      await syncState(null);
    } finally {
      setBusy(false);
    }
  }, [getBestLocation, openSmsComposer, syncState]);

  return {
    activeSos,
    sosError,
    busy,
    triggerSos,
    resendAlertSms,
    stopSos,
  };
}
