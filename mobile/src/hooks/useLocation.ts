import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import { useCallback, useState } from 'react';
import { loadLastLocation, saveLastLocation } from '../services/storage';

export interface GpsResult {
  lat: number | null;
  lng: number | null;
  accuracy?: number;
  isLastKnown: boolean;
  unavailable: boolean;
}

export function useLocation() {
  const [lastCoords, setLastCoords] = useState<{ lat: number; lng: number } | null>(null);

  const getBestLocation = useCallback(async (): Promise<GpsResult> => {
    try {
      const perm = await Location.getForegroundPermissionsAsync();
      if (perm.status === 'granted') {
        try {
          const pos = await Promise.race<Location.LocationObject>([
            Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.High,
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('GPS timeout')), 6000)
            ),
          ]);
          const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setLastCoords(coords);
          await saveLastLocation(coords);
          return {
            lat: coords.lat,
            lng: coords.lng,
            accuracy: pos.coords.accuracy ?? undefined,
            isLastKnown: false,
            unavailable: false,
          };
        } catch {
          // Try system last known position
          const last = await Location.getLastKnownPositionAsync();
          if (last) {
            const coords = { lat: last.coords.latitude, lng: last.coords.longitude };
            setLastCoords(coords);
            await saveLastLocation(coords);
            return {
              lat: coords.lat,
              lng: coords.lng,
              accuracy: last.coords.accuracy ?? undefined,
              isLastKnown: true,
              unavailable: false,
            };
          }
        }
      }
    } catch {
      // fall through to cached storage
    }

    const cached = await loadLastLocation();
    if (cached) {
      setLastCoords(cached);
      return {
        lat: cached.lat,
        lng: cached.lng,
        isLastKnown: true,
        unavailable: false,
      };
    }

    return {
      lat: null,
      lng: null,
      isLastKnown: false,
      unavailable: true,
    };
  }, []);

  const getBatteryPercent = useCallback(async (): Promise<number | null> => {
    try {
      const lvl = await Battery.getBatteryLevelAsync();
      if (lvl >= 0 && lvl <= 1) {
        return Math.round(lvl * 100);
      }
    } catch {
      // ignore
    }
    return null;
  }, []);

  return { lastCoords, getBestLocation, getBatteryPercent };
}
