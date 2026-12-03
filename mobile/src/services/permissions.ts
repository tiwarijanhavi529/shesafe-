import { Audio } from 'expo-av';
import * as Contacts from 'expo-contacts';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { Linking } from 'react-native';

export type PermissionKind =
  | 'location'
  | 'backgroundLocation'
  | 'microphone'
  | 'notifications'
  | 'contacts'
  | 'sms'
  | 'phone';

export async function checkPermissionGranted(kind: PermissionKind): Promise<boolean> {
  try {
    if (kind === 'location') {
      const { status } = await Location.getForegroundPermissionsAsync();
      return status === 'granted';
    }
    if (kind === 'backgroundLocation') {
      const { status } = await Location.getBackgroundPermissionsAsync();
      return status === 'granted';
    }
    if (kind === 'microphone') {
      const { status } = await Audio.getPermissionsAsync();
      return status === 'granted';
    }
    if (kind === 'notifications') {
      const { status } = await Notifications.getPermissionsAsync();
      return status === 'granted';
    }
    if (kind === 'contacts') {
      const { status } = await Contacts.getPermissionsAsync();
      return status === 'granted';
    }
    // SMS composer and Linking tel: do not require runtime permission prompt on Android/iOS
    return true;
  } catch {
    return false;
  }
}

export async function requestSystemPermission(kind: PermissionKind): Promise<boolean> {
  try {
    if (kind === 'location') {
      const { status } = await Location.requestForegroundPermissionsAsync();
      return status === 'granted';
    }
    if (kind === 'backgroundLocation') {
      const fg = await Location.requestForegroundPermissionsAsync();
      if (fg.status !== 'granted') return false;
      const { status } = await Location.requestBackgroundPermissionsAsync();
      return status === 'granted';
    }
    if (kind === 'microphone') {
      const { status } = await Audio.requestPermissionsAsync();
      return status === 'granted';
    }
    if (kind === 'notifications') {
      const { status } = await Notifications.requestPermissionsAsync();
      return status === 'granted';
    }
    if (kind === 'contacts') {
      const { status } = await Contacts.requestPermissionsAsync();
      return status === 'granted';
    }
    return true;
  } catch {
    return false;
  }
}

export function openAppSystemSettings(): void {
  Linking.openSettings().catch(() => {});
}
