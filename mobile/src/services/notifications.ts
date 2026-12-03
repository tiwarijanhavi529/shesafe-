import * as Notifications from 'expo-notifications';
import * as QuickActions from 'expo-quick-actions';
import { Platform } from 'react-native';

export const QUICK_SOS_NOTIFICATION_ID = 'shesafe-quick-sos-persistent';
export const ACTIVE_SOS_NOTIFICATION_ID = 'shesafe-active-sos-notif';

export const QUICK_SOS_ACTION = 'TRIGGER_QUICK_SOS';
export const TRIP_SAFE_ACTION = 'TRIP_IM_SAFE';
export const TRIP_EXTEND_ACTION = 'TRIP_EXTEND_10';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function setupNotificationChannelsAndCategories(): Promise<void> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('sos-active', {
      name: 'SOS Active Alerts',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 400, 200, 400],
      lightColor: '#D3202F',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
    await Notifications.setNotificationChannelAsync('safe-trip', {
      name: 'Safe Trip Warnings',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 600, 200, 600],
      sound: 'default',
    });
    await Notifications.setNotificationChannelAsync('quick-access', {
      name: 'Quick SOS Shortcut',
      importance: Notifications.AndroidImportance.LOW,
    });
  }

  await Notifications.setNotificationCategoryAsync('QUICK_SOS', [
    {
      identifier: QUICK_SOS_ACTION,
      buttonTitle: 'Send SOS',
      options: { opensAppToForeground: true },
    },
  ]);

  await Notifications.setNotificationCategoryAsync('SAFE_TRIP_EXPIRY', [
    {
      identifier: TRIP_SAFE_ACTION,
      buttonTitle: "I'm safe",
      options: { opensAppToForeground: true },
    },
    {
      identifier: TRIP_EXTEND_ACTION,
      buttonTitle: 'Extend +10m',
      options: { opensAppToForeground: true },
    },
  ]);
}

export async function showActiveSosNotification(): Promise<void> {
  try {
    await Notifications.scheduleNotificationAsync({
      identifier: ACTIVE_SOS_NOTIFICATION_ID,
      content: {
        title: 'SheSafe SOS Active',
        body: 'SOS active, sharing live location',
        sticky: true,
        priority: Notifications.AndroidNotificationPriority.MAX,
      },
      trigger: null,
    });
  } catch {
    // ignore if notification permission missing
  }
}

export async function dismissActiveSosNotification(): Promise<void> {
  try {
    await Notifications.dismissNotificationAsync(ACTIVE_SOS_NOTIFICATION_ID);
  } catch {
    // ignore
  }
}

export async function setQuickSosNotificationEnabled(enabled: boolean): Promise<void> {
  try {
    if (!enabled) {
      await Notifications.dismissNotificationAsync(QUICK_SOS_NOTIFICATION_ID);
      return;
    }
    await Notifications.scheduleNotificationAsync({
      identifier: QUICK_SOS_NOTIFICATION_ID,
      content: {
        title: 'SheSafe Quick SOS Ready',
        body: 'Tap Send SOS to immediately alert your contacts.',
        sticky: true,
        categoryIdentifier: 'QUICK_SOS',
      },
      trigger: null,
    });
  } catch {
    // ignore
  }
}

export async function registerAndroidQuickShortcuts(): Promise<void> {
  try {
    await QuickActions.setItems([
      {
        id: 'send_sos',
        title: 'Send SOS',
        subtitle: 'Open SOS emergency screen',
        icon: Platform.OS === 'android' ? 'symbol:sos' : 'symbol:exclamationmark.triangle',
        params: { action: 'sos' },
      },
      {
        id: 'fake_call',
        title: 'Fake Call',
        subtitle: 'Start a fake incoming call',
        icon: Platform.OS === 'android' ? 'symbol:phone' : 'symbol:phone.fill',
        params: { action: 'fake_call' },
      },
    ]);
  } catch {
    // ignore on unsupported environments
  }
}
