import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

/**
 * Single API_URL configuration.
 * Replace the fallback IP with your PC's LAN IP during local development,
 * or set EXPO_PUBLIC_API_URL in eas.json / .env for production HTTPS builds.
 */
const RAW_API_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (Constants.expoConfig?.extra?.apiUrl as string | undefined) ||
  'http://192.168.1.100:8000';

// Enforce HTTPS in release/production builds
export const API_URL: string = (() => {
  const clean = RAW_API_URL.replace(/\/+$/, '');
  if (!__DEV__ && clean.startsWith('http://')) {
    return clean.replace('http://', 'https://');
  }
  return clean;
})();

const TOKEN_KEY = 'shesafe_device_jwt';

export async function getAuthToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setAuthToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function clearAuthToken(): Promise<void> {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  timeoutMs = 12000
): Promise<T> {
  const token = await getAuthToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const resp = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
    });

    const text = await resp.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }

    if (!resp.ok) {
      const detail =
        typeof parsed === 'object' && parsed !== null && 'detail' in parsed
          ? String((parsed as { detail: unknown }).detail)
          : `Request failed (${resp.status})`;
      throw new ApiError(detail, resp.status);
    }

    return parsed as T;
  } finally {
    clearTimeout(timer);
  }
}
