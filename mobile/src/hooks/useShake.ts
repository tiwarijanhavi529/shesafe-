import { Accelerometer } from 'expo-sensors';
import { useEffect, useRef } from 'react';
import { ShakeSensitivity } from '../types';

const THRESHOLDS: Record<ShakeSensitivity, number> = {
  low: 2.8,
  medium: 2.2,
  high: 1.7,
};

export function useShake(
  enabled: boolean,
  sensitivity: ShakeSensitivity,
  onShakeDetected: () => void
) {
  const timestampsRef = useRef<number[]>([]);
  const lastPeakRef = useRef<number>(0);

  useEffect(() => {
    if (!enabled) return;
    const threshold = THRESHOLDS[sensitivity] || THRESHOLDS.medium;
    Accelerometer.setUpdateInterval(120);

    const sub = Accelerometer.addListener(({ x, y, z }) => {
      const gForce = Math.sqrt(x * x + y * y + z * z);
      const now = Date.now();
      if (gForce >= threshold && now - lastPeakRef.current > 280) {
        lastPeakRef.current = now;
        timestampsRef.current = timestampsRef.current.filter((t) => now - t <= 2000);
        timestampsRef.current.push(now);
        if (timestampsRef.current.length >= 3) {
          timestampsRef.current = [];
          onShakeDetected();
        }
      }
    });

    return () => {
      sub.remove();
    };
  }, [enabled, sensitivity, onShakeDetected]);
}
