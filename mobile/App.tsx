import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as Notifications from 'expo-notifications';
import * as QuickActions from 'expo-quick-actions';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PermissionModal } from './src/components/PermissionModal';
import { ShakeCountdownModal } from './src/components/ShakeCountdownModal';
import { AppProvider, useApp } from './src/context/AppContext';
import { useShake } from './src/hooks/useShake';
import { useSos } from './src/hooks/useSos';
import { useTimers } from './src/hooks/useTimers';
import { ContactsScreen } from './src/screens/ContactsScreen';
import { FakeCallScreen } from './src/screens/FakeCallScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { PoliceNearbyScreen } from './src/screens/PoliceNearbyScreen';
import { RestoreAccountScreen } from './src/screens/RestoreAccountScreen';
import { SafeTripScreen } from './src/screens/SafeTripScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SetupContactsScreen } from './src/screens/SetupContactsScreen';
import { SetupProfileScreen, SetupStackParamList } from './src/screens/SetupProfileScreen';
import { SosHomeScreen } from './src/screens/SosHomeScreen';
import {
  QUICK_SOS_ACTION,
  TRIP_EXTEND_ACTION,
  TRIP_SAFE_ACTION,
} from './src/services/notifications';
import {
  checkPermissionGranted,
  PermissionKind,
  requestSystemPermission,
} from './src/services/permissions';

// Ensure background task is registered at module load
import './src/services/locationTask';

const SetupStack = createNativeStackNavigator<SetupStackParamList>();
const Tab = createBottomTabNavigator();
const navRef = createNavigationContainerRef<Record<string, undefined>>();

const MainAppShell: React.FC = () => {
  const { ready, isRegistered, settings, colors, t } = useApp();
  const [showSafeTrip, setShowSafeTrip] = useState(false);
  const [shakeModalOpen, setShakeModalOpen] = useState(false);
  const [fakeCallTriggerToken, setFakeCallTriggerToken] = useState(0);

  // Permission explanation modal state
  const [permKind, setPermKind] = useState<PermissionKind | null>(null);
  const [permDenied, setPermDenied] = useState(false);
  const permResolverRef = useRef<((granted: boolean) => void) | null>(null);

  const askWithExplanation = useCallback(async (kind: PermissionKind): Promise<boolean> => {
    const already = await checkPermissionGranted(kind);
    if (already) return true;
    return new Promise<boolean>((resolve) => {
      permResolverRef.current = resolve;
      setPermDenied(false);
      setPermKind(kind);
    });
  }, []);

  const handlePermissionConfirm = async () => {
    if (!permKind) return;
    const granted = await requestSystemPermission(permKind);
    if (!granted) {
      setPermDenied(true);
      return;
    }
    const resolve = permResolverRef.current;
    permResolverRef.current = null;
    setPermKind(null);
    resolve?.(true);
  };

  const handlePermissionDismiss = () => {
    const resolve = permResolverRef.current;
    permResolverRef.current = null;
    setPermKind(null);
    setPermDenied(false);
    resolve?.(false);
  };

  const { activeSos, sosError, busy, triggerSos, resendAlertSms, stopSos } = useSos(askWithExplanation);

  const handleTripEscalate = useCallback(() => {
    triggerSos(false).catch(() => {});
  }, [triggerSos]);

  const {
    activeTimer,
    secondsLeft,
    expiryWarningActive,
    startTrip,
    extendTrip,
    markArrived,
  } = useTimers(handleTripEscalate);

  useShake(settings.shakeEnabled && isRegistered && !activeSos, settings.shakeSensitivity, () => {
    setShakeModalOpen(true);
  });

  const handleShakeConfirm = useCallback(() => {
    setShakeModalOpen(false);
    triggerSos(false).catch(() => {});
  }, [triggerSos]);

  // Handle Quick Actions (long-press Android icon) and Notification Action Buttons
  useEffect(() => {
    const handleQuickAction = (actionType?: unknown) => {
      if (!isRegistered) return;
      if (actionType === 'sos') {
        if (navRef.isReady()) navRef.navigate('SOS');
        triggerSos(false).catch(() => {});
      } else if (actionType === 'fake_call') {
        setFakeCallTriggerToken((n) => n + 1);
        if (navRef.isReady()) navRef.navigate('FakeCall');
      }
    };

    const initial = QuickActions.initial;
    if (initial?.params?.action) {
      handleQuickAction(initial.params.action);
    }

    const qaSub = QuickActions.addListener((action) => {
      handleQuickAction(action.params?.action);
    });

    const notifSub = Notifications.addNotificationResponseReceivedListener((resp) => {
      const actionId = resp.actionIdentifier;
      if (actionId === QUICK_SOS_ACTION && isRegistered) {
        if (navRef.isReady()) navRef.navigate('SOS');
        triggerSos(false).catch(() => {});
      } else if (actionId === TRIP_SAFE_ACTION) {
        markArrived().catch(() => {});
      } else if (actionId === TRIP_EXTEND_ACTION) {
        extendTrip(10).catch(() => {});
      }
    });

    return () => {
      qaSub.remove();
      notifSub.remove();
    };
  }, [isRegistered, triggerSos, markArrived, extendTrip]);

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!settings.onboardingDone) {
    return <OnboardingScreen />;
  }

  if (!isRegistered) {
    return (
      <NavigationContainer>
        <SetupStack.Navigator screenOptions={{ headerShown: false }}>
          <SetupStack.Screen name="SetupProfile" component={SetupProfileScreen} />
          <SetupStack.Screen name="SetupContacts" component={SetupContactsScreen} />
          <SetupStack.Screen name="RestoreAccount" component={RestoreAccountScreen} />
        </SetupStack.Navigator>
      </NavigationContainer>
    );
  }

  if (showSafeTrip) {
    return (
      <SafeTripScreen
        activeTimer={activeTimer}
        secondsLeft={secondsLeft}
        expiryWarningActive={expiryWarningActive}
        onStartTrip={startTrip}
        onExtendTrip={extendTrip}
        onMarkArrived={markArrived}
        onBack={() => setShowSafeTrip(false)}
      />
    );
  }

  return (
    <>
      <NavigationContainer ref={navRef}>
        <Tab.Navigator
          screenOptions={({ route }) => ({
            headerShown: false,
            tabBarActiveTintColor: route.name === 'SOS' ? colors.sosRed : colors.primary,
            tabBarInactiveTintColor: colors.textMuted,
            tabBarStyle: {
              backgroundColor: colors.card,
              borderTopColor: colors.border,
              height: 64,
              paddingBottom: 8,
              paddingTop: 6,
            },
            tabBarLabelStyle: { fontSize: 12, fontWeight: '700' },
            tabBarIcon: ({ color, size }) => {
              let icon: keyof typeof Ionicons.glyphMap = 'alert-circle';
              if (route.name === 'SOS') icon = 'alert-circle';
              else if (route.name === 'Police') icon = 'shield-half';
              else if (route.name === 'FakeCall') icon = 'call';
              else if (route.name === 'Contacts') icon = 'people';
              else if (route.name === 'Settings') icon = 'settings';
              return <Ionicons name={icon} size={size} color={color} />;
            },
          })}
        >
          <Tab.Screen name="SOS" options={{ tabBarLabel: t('tabs.sos') }}>
            {({ navigation }) => (
              <SosHomeScreen
                activeSos={activeSos}
                sosError={sosError}
                busy={busy}
                onTriggerSos={(test) => triggerSos(Boolean(test))}
                onStopSos={stopSos}
                onResendSms={resendAlertSms}
                activeTimer={activeTimer}
                timerSecondsLeft={secondsLeft}
                onOpenSafeTrip={() => setShowSafeTrip(true)}
                onQuickFakeCall={() => {
                  setFakeCallTriggerToken((n) => n + 1);
                  navigation.navigate('FakeCall');
                }}
              />
            )}
          </Tab.Screen>

          <Tab.Screen name="Police" options={{ tabBarLabel: t('tabs.police') }}>
            {() => <PoliceNearbyScreen onAskLocationPermission={() => askWithExplanation('location')} />}
          </Tab.Screen>

          <Tab.Screen name="FakeCall" options={{ tabBarLabel: t('tabs.fakeCall') }}>
            {() => <FakeCallScreen autoTriggerToken={fakeCallTriggerToken} />}
          </Tab.Screen>

          <Tab.Screen
            name="Contacts"
            component={ContactsScreen}
            options={{ tabBarLabel: t('tabs.contacts') }}
          />

          <Tab.Screen name="Settings" options={{ tabBarLabel: t('tabs.settings') }}>
            {({ navigation }) => (
              <SettingsScreen
                onRunTestSos={() => {
                  triggerSos(true).catch(() => {});
                  navigation.navigate('SOS');
                }}
              />
            )}
          </Tab.Screen>
        </Tab.Navigator>
      </NavigationContainer>

      <ShakeCountdownModal
        visible={shakeModalOpen}
        onCancel={() => setShakeModalOpen(false)}
        onConfirmTrigger={handleShakeConfirm}
      />

      <PermissionModal
        visible={Boolean(permKind)}
        kind={permKind}
        deniedMode={permDenied}
        onConfirm={handlePermissionConfirm}
        onDismiss={handlePermissionDismiss}
      />
    </>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar style="auto" />
        <MainAppShell />
      </AppProvider>
    </SafeAreaProvider>
  );
}
