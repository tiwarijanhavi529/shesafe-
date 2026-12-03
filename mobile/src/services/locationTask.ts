import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { apiRequest } from '../api';
import { enqueueApiCall } from './offlineQueue';
import { loadActiveSos, saveActiveSos, saveLastLocation } from './storage';

export const SOS_LOCATION_TASK = 'SHESAFE_SOS_BACKGROUND_LOCATION';

TaskManager.defineTask(SOS_LOCATION_TASK, async ({ data, error }) => {
  if (error || !data) return;
  const { locations } = data as { locations: Location.LocationObject[] };
  if (!locations || locations.length === 0) return;

  const latest = locations[locations.length - 1];
  const lat = latest.coords.latitude;
  const lng = latest.coords.longitude;
  const accuracy = latest.coords.accuracy ?? undefined;
  const recordedAt = new Date(latest.timestamp || Date.now()).toISOString();

  await saveLastLocation({ lat, lng });

  const activeSos = await loadActiveSos();
  if (!activeSos) return;

  const updatedSos = {
    ...activeSos,
    last_location: { lat, lng, ts: recordedAt, accuracy },
    last_update_at: recordedAt,
  };
  await saveActiveSos(updatedSos);

  const payload = { lat, lng, accuracy, recorded_at: recordedAt };
  if (activeSos.pending_sync || activeSos.event_id.startsWith('offline_')) {
    await enqueueApiCall({
      kind: 'sos_location',
      client_event_id: activeSos.client_event_id,
      event_id: activeSos.event_id,
      payload,
    });
    return;
  }

  try {
    await apiRequest(`/sos/${activeSos.event_id}/location`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch {
    await enqueueApiCall({
      kind: 'sos_location',
      client_event_id: activeSos.client_event_id,
      event_id: activeSos.event_id,
      payload,
    });
  }
});

export async function startBackgroundLocationTracking(): Promise<boolean> {
  try {
    const fg = await Location.getForegroundPermissionsAsync();
    if (fg.status !== 'granted') return false;

    const bg = await Location.getBackgroundPermissionsAsync();
    if (bg.status !== 'granted') return false;

    const alreadyStarted = await Location.hasStartedLocationUpdatesAsync(SOS_LOCATION_TASK);
    if (alreadyStarted) return true;

    await Location.startLocationUpdatesAsync(SOS_LOCATION_TASK, {
      accuracy: Location.Accuracy.BestForNavigation,
      timeInterval: 10000,
      distanceInterval: 5,
      deferredUpdatesInterval: 10000,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'SheSafe SOS Active',
        notificationBody: 'SOS active, sharing live location',
        notificationColor: '#D3202F',
      },
    });
    return true;
  } catch {
    return false;
  }
}

export async function stopBackgroundLocationTracking(): Promise<void> {
  try {
    const running = await Location.hasStartedLocationUpdatesAsync(SOS_LOCATION_TASK);
    if (running) {
      await Location.stopLocationUpdatesAsync(SOS_LOCATION_TASK);
    }
  } catch {
    // ignore
  }
}
