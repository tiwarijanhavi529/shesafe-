import * as Battery from 'expo-battery';
import * as Notifications from 'expo-notifications';
import * as SMS from 'expo-sms';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Vibration } from 'react-native';
import { apiRequest } from '../api';
import { SafeTimer } from '../types';
import {
  loadActiveTimer,
  loadCachedContacts,
  loadCachedProfile,
  saveActiveTimer,
} from '../services/storage';
import { useLocation } from './useLocation';

export function useTimers(onEscalateToSos: () => void) {
  const [activeTimer, setActiveTimer] = useState<SafeTimer | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [expiryWarningActive, setExpiryWarningActive] = useState(false);
  const expiryTriggeredRef = useRef(false);
  const lowBatterySentRef = useRef(false);
  const alarmTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notifIdRef = useRef<string | null>(null);
  const { getBestLocation } = useLocation();

  useEffect(() => {
    loadActiveTimer().then((saved) => {
      if (saved && saved.status === 'active') {
        setActiveTimer(saved);
      }
    });
  }, []);

  const clearScheduledWarning = useCallback(async () => {
    if (notifIdRef.current) {
      try {
        await Notifications.cancelScheduledNotificationAsync(notifIdRef.current);
      } catch {
        // ignore
      }
      notifIdRef.current = null;
    }
    if (alarmTimeoutRef.current) {
      clearTimeout(alarmTimeoutRef.current);
      alarmTimeoutRef.current = null;
    }
    expiryTriggeredRef.current = false;
    setExpiryWarningActive(false);
  }, []);

  const scheduleWarningAtEnd = useCallback(async (endTimeIso: string) => {
    await clearScheduledWarning();
    const diffSec = Math.max(1, Math.floor((new Date(endTimeIso).getTime() - Date.now()) / 1000));
    try {
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Safe Trip Ended — Are you safe?',
          body: "Tap I'm safe or Extend within 30 seconds, or SOS will trigger automatically.",
          sound: 'default',
          categoryIdentifier: 'SAFE_TRIP_EXPIRY',
          priority: Notifications.AndroidNotificationPriority.MAX,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: diffSec,
        },
      });
      notifIdRef.current = id;
    } catch {
      // ignore if notifications denied
    }
  }, [clearScheduledWarning]);

  // Countdown tick + 30-second auto-escalation warning when timer reaches 0
  useEffect(() => {
    if (!activeTimer || activeTimer.status !== 'active') {
      setSecondsLeft(0);
      expiryTriggeredRef.current = false;
      lowBatterySentRef.current = false;
      return;
    }

    const tick = () => {
      const remaining = Math.floor((new Date(activeTimer.end_time).getTime() - Date.now()) / 1000);
      if (remaining > 0) {
        setSecondsLeft(remaining);
      } else {
        setSecondsLeft(0);
        if (!expiryTriggeredRef.current) {
          expiryTriggeredRef.current = true;
          setExpiryWarningActive(true);
          Vibration.vibrate([0, 600, 300, 600, 300, 600]);
          alarmTimeoutRef.current = setTimeout(async () => {
            expiryTriggeredRef.current = false;
            setExpiryWarningActive(false);
            setActiveTimer(null);
            await saveActiveTimer(null);
            onEscalateToSos();
          }, 30000);
        }
      }
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [activeTimer, onEscalateToSos]);

  // Monitor low battery (<10%) during active Safe Trip
  useEffect(() => {
    if (!activeTimer || activeTimer.status !== 'active') return;
    const sub = Battery.addBatteryLevelListener(async ({ batteryLevel }) => {
      const pct = Math.round(batteryLevel * 100);
      if (pct > 0 && pct < 10 && !lowBatterySentRef.current) {
        lowBatterySentRef.current = true;
        try {
          const [gps, profile, contacts] = await Promise.all([
            getBestLocation(),
            loadCachedProfile(),
            loadCachedContacts(),
          ]);
          const link =
            activeTimer.tracking_url ||
            (gps.lat != null && gps.lng != null
              ? `https://maps.google.com/?q=${gps.lat.toFixed(6)},${gps.lng.toFixed(6)}`
              : 'Location unavailable');
          const name = profile?.name || 'User';
          const msg =
            profile?.language === 'hi'
              ? `${name} के फोन की बैटरी 10% से कम (${pct}%) है। अंतिम लोकेशन: ${link}`
              : `${name}'s phone battery is below 10% (${pct}%). Last location: ${link}`;
          const phones = contacts.map((c) => c.phone || '').filter(Boolean);
          if (phones.length > 0 && (await SMS.isAvailableAsync())) {
            await SMS.sendSMSAsync(phones, msg);
          }
        } catch {
          // ignore
        }
      }
    });
    return () => sub.remove();
  }, [activeTimer, getBestLocation]);

  const startTrip = useCallback(
    async (durationMinutes: number, note: string, notifyContacts: boolean): Promise<SafeTimer> => {
      const gps = await getBestLocation();
      const timer = await apiRequest<SafeTimer>('/timers', {
        method: 'POST',
        body: JSON.stringify({
          duration_minutes: durationMinutes,
          note,
          notify_contacts: notifyContacts,
          lat: gps.lat,
          lng: gps.lng,
        }),
      });
      setActiveTimer(timer);
      await saveActiveTimer(timer);
      await scheduleWarningAtEnd(timer.end_time);
      return timer;
    },
    [getBestLocation, scheduleWarningAtEnd]
  );

  const extendTrip = useCallback(
    async (extraMinutes: number) => {
      if (!activeTimer) return;
      await clearScheduledWarning();
      const updated = await apiRequest<SafeTimer>(`/timers/${activeTimer.timer_id}/extend`, {
        method: 'POST',
        body: JSON.stringify({ extra_minutes: extraMinutes }),
      });
      setActiveTimer(updated);
      await saveActiveTimer(updated);
      await scheduleWarningAtEnd(updated.end_time);
    },
    [activeTimer, clearScheduledWarning, scheduleWarningAtEnd]
  );

  const markArrived = useCallback(async () => {
    if (!activeTimer) return;
    await clearScheduledWarning();
    try {
      await apiRequest(`/timers/${activeTimer.timer_id}/arrived`, { method: 'POST' });
    } catch {
      // still clear locally so user isn't stuck
    }
    setActiveTimer(null);
    await saveActiveTimer(null);
  }, [activeTimer, clearScheduledWarning]);

  return {
    activeTimer,
    secondsLeft,
    expiryWarningActive,
    startTrip,
    extendTrip,
    markArrived,
  };
}
