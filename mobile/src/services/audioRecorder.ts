import { Audio } from 'expo-av';
import { API_URL, getAuthToken } from '../api';

let activeRecording: Audio.Recording | null = null;
let chunkTimer: ReturnType<typeof setInterval> | null = null;
let isRecordingSession = false;

async function uploadChunk(eventId: string, uri: string): Promise<void> {
  if (eventId.startsWith('offline_')) return;
  try {
    const token = await getAuthToken();
    const formData = new FormData();
    formData.append('file', {
      uri,
      name: `chunk_${Date.now()}.m4a`,
      type: 'audio/m4a',
    } as unknown as Blob);

    await fetch(`${API_URL}/sos/${eventId}/audio`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: formData,
    });
  } catch {
    // Upload failure must never interrupt SOS
  }
}

async function startSingleChunk(): Promise<void> {
  const { recording } = await Audio.Recording.createAsync(
    Audio.RecordingOptionsPresets.LOW_QUALITY
  );
  activeRecording = recording;
}

async function rotateAndUploadChunk(getEventId: () => string | null): Promise<void> {
  if (!isRecordingSession) return;
  const current = activeRecording;
  activeRecording = null;
  if (current) {
    try {
      await current.stopAndUnloadAsync();
      const uri = current.getURI();
      const eventId = getEventId();
      if (uri && eventId) {
        await uploadChunk(eventId, uri);
      }
    } catch {
      // ignore chunk error
    }
  }
  if (isRecordingSession) {
    try {
      await startSingleChunk();
    } catch {
      // ignore
    }
  }
}

export async function startChunkedSosRecording(getEventId: () => string | null): Promise<boolean> {
  try {
    const perm = await Audio.getPermissionsAsync();
    if (perm.status !== 'granted') return false;

    await Audio.setAudioModeAsync({
      allowsRecordingIOS: true,
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
    });

    isRecordingSession = true;
    await startSingleChunk();

    chunkTimer = setInterval(() => {
      rotateAndUploadChunk(getEventId).catch(() => {});
    }, 30000);

    return true;
  } catch {
    isRecordingSession = false;
    return false;
  }
}

export async function stopChunkedSosRecording(getEventId: () => string | null): Promise<void> {
  isRecordingSession = false;
  if (chunkTimer) {
    clearInterval(chunkTimer);
    chunkTimer = null;
  }
  if (activeRecording) {
    const rec = activeRecording;
    activeRecording = null;
    try {
      await rec.stopAndUnloadAsync();
      const uri = rec.getURI();
      const eventId = getEventId();
      if (uri && eventId) {
        await uploadChunk(eventId, uri);
      }
    } catch {
      // ignore
    }
  }
}
