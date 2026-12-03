import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiError, apiRequest } from '../api';
import { EmergencyContact, PoliceStation, QueuedApiRequest } from '../types';
import { loadActiveSos, loadOfflineQueue, saveActiveSos, saveOfflineQueue } from './storage';

const EVENT_MAP_KEY = 'shesafe_client_to_server_event_map';

type QueueListener = (count: number, syncing: boolean) => void;
const listeners = new Set<QueueListener>();
let isFlushing = false;

export function subscribeQueueStatus(fn: QueueListener): () => void {
  listeners.add(fn);
  loadOfflineQueue().then((q) => fn(q.length, isFlushing)).catch(() => {});
  return () => {
    listeners.delete(fn);
  };
}

async function notifyListeners(): Promise<void> {
  const q = await loadOfflineQueue();
  listeners.forEach((fn) => fn(q.length, isFlushing));
}

async function getEventIdMap(): Promise<Record<string, string>> {
  const raw = await AsyncStorage.getItem(EVENT_MAP_KEY);
  return raw ? (JSON.parse(raw) as Record<string, string>) : {};
}

async function setEventIdMapping(clientId: string, serverId: string): Promise<void> {
  const map = await getEventIdMap();
  map[clientId] = serverId;
  await AsyncStorage.setItem(EVENT_MAP_KEY, JSON.stringify(map));
}

export async function enqueueApiCall(item: Omit<QueuedApiRequest, 'id' | 'created_at'>): Promise<void> {
  const queue = await loadOfflineQueue();
  queue.push({
    ...item,
    id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    created_at: new Date().toISOString(),
  });
  await saveOfflineQueue(queue);
  await notifyListeners();
}

export async function flushOfflineQueue(): Promise<void> {
  if (isFlushing) return;
  isFlushing = true;
  await notifyListeners();

  try {
    let queue = await loadOfflineQueue();
    while (queue.length > 0) {
      const item = queue[0];
      const idMap = await getEventIdMap();
      const resolvedEventId =
        item.event_id && !item.event_id.startsWith('offline_')
          ? item.event_id
          : idMap[item.client_event_id];

      try {
        if (item.kind === 'sos_start') {
          const res = await apiRequest<{
            event_id: string;
            tracking_url: string;
            alert_message: string;
            nearest_police: PoliceStation | null;
            contacts: EmergencyContact[];
          }>('/sos', {
            method: 'POST',
            body: JSON.stringify(item.payload),
          });
          await setEventIdMapping(item.client_event_id, res.event_id);
          const currentSos = await loadActiveSos();
          if (currentSos && currentSos.client_event_id === item.client_event_id) {
            await saveActiveSos({
              ...currentSos,
              event_id: res.event_id,
              tracking_url: res.tracking_url,
              alert_message: res.alert_message,
              nearest_police: res.nearest_police || currentSos.nearest_police,
              pending_sync: false,
            });
          }
        } else if (item.kind === 'sos_location') {
          if (!resolvedEventId) {
            // Wait until sos_start creates server ID
            break;
          }
          await apiRequest(`/sos/${resolvedEventId}/location`, {
            method: 'POST',
            body: JSON.stringify(item.payload),
          });
        } else if (item.kind === 'sos_battery') {
          if (!resolvedEventId) break;
          await apiRequest(`/sos/${resolvedEventId}/battery-alert`, {
            method: 'POST',
            body: JSON.stringify(item.payload),
          });
        } else if (item.kind === 'sos_stop') {
          if (!resolvedEventId) break;
          await apiRequest(`/sos/${resolvedEventId}/stop`, {
            method: 'POST',
            body: JSON.stringify(item.payload),
          });
        }

        // Remove processed head item
        queue = await loadOfflineQueue();
        queue.shift();
        await saveOfflineQueue(queue);
        await notifyListeners();
      } catch (err) {
        // Drop permanent 4xx errors (except 408/429) so one bad item cannot wedge the queue forever
        if (err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429) {
          queue = await loadOfflineQueue();
          queue.shift();
          await saveOfflineQueue(queue);
          await notifyListeners();
          continue;
        }
        // Network still unavailable or transient failure; keep order and retry later
        break;
      }
    }
  } finally {
    isFlushing = false;
    await notifyListeners();
  }
}
