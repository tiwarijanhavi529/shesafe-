import { Ionicons } from '@expo/vector-icons';
import { useKeepAwake } from 'expo-keep-awake';
import React from 'react';
import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton } from '../components/ActionButton';
import { Call112FallbackBanner } from '../components/Call112FallbackBanner';
import { HoldSosButton } from '../components/HoldSosButton';
import { OfflineBanner } from '../components/OfflineBanner';
import { useApp } from '../context/AppContext';
import { ActiveSosState, SafeTimer } from '../types';
import { ActiveSosScreen } from './ActiveSosScreen';

interface Props {
  activeSos: ActiveSosState | null;
  sosError: string | null;
  busy: boolean;
  onTriggerSos: (isTest?: boolean) => void;
  onStopSos: () => void;
  onResendSms: () => void;
  activeTimer: SafeTimer | null;
  timerSecondsLeft: number;
  onOpenSafeTrip: () => void;
  onQuickFakeCall: () => void;
}

export const SosHomeScreen: React.FC<Props> = ({
  activeSos,
  sosError,
  busy,
  onTriggerSos,
  onStopSos,
  onResendSms,
  activeTimer,
  timerSecondsLeft,
  onOpenSafeTrip,
  onQuickFakeCall,
}) => {
  useKeepAwake();
  const { colors, t, profile, contacts } = useApp();

  if (activeSos) {
    return (
      <ActiveSosScreen
        activeSos={activeSos}
        sosError={sosError}
        busy={busy}
        onStopSos={onStopSos}
        onResendSms={onResendSms}
      />
    );
  }

  const mins = Math.floor(timerSecondsLeft / 60);
  const secs = timerSecondsLeft % 60;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <OfflineBanner />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <Text style={[styles.brand, { color: colors.primary }]}>{t('appName')}</Text>
          <Text style={[styles.greeting, { color: colors.textMuted }]}>
            {profile?.name || ''} • {contacts.length} {t('tabs.contacts')}
          </Text>
        </View>

        {sosError ? <Call112FallbackBanner message={t('sos.sosErrorFallback')} /> : null}

        <View style={styles.centerZone}>
          <HoldSosButton onTriggered={() => onTriggerSos(false)} disabled={busy} />
        </View>

        <View style={styles.quickGrid}>
          <TouchableOpacity
            onPress={onOpenSafeTrip}
            accessibilityRole="button"
            accessibilityLabel={t('sos.quickSafeTrip')}
            style={[styles.quickCard, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <Ionicons name="timer-outline" size={28} color={colors.primary} />
            <Text style={[styles.quickTitle, { color: colors.text }]}>{t('sos.quickSafeTrip')}</Text>
            {activeTimer ? (
              <Text style={{ color: colors.sosRed, fontWeight: '800', marginTop: 2 }}>
                {mins}:{secs.toString().padStart(2, '0')}
              </Text>
            ) : null}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={onQuickFakeCall}
            accessibilityRole="button"
            accessibilityLabel={t('sos.quickFakeCall')}
            style={[styles.quickCard, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <Ionicons name="call-outline" size={28} color={colors.primary} />
            <Text style={[styles.quickTitle, { color: colors.text }]}>{t('sos.quickFakeCall')}</Text>
          </TouchableOpacity>
        </View>

        <ActionButton
          label={t('sos.callPolice112')}
          icon="call"
          backgroundColor={colors.primary}
          onPress={() => Linking.openURL('tel:112')}
          style={{ marginTop: 10 }}
        />

        <Text style={[styles.disclaimer, { color: colors.textMuted }]}>{t('disclaimer')}</Text>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1, padding: 18, justifyContent: 'space-between' },
  header: { alignItems: 'center', marginTop: 4 },
  brand: { fontSize: 28, fontWeight: '900', letterSpacing: 0.5 },
  greeting: { fontSize: 14, marginTop: 2, fontWeight: '600' },
  centerZone: { alignItems: 'center', justifyContent: 'center', paddingVertical: 14 },
  quickGrid: { flexDirection: 'row', gap: 12, marginTop: 8 },
  quickCard: {
    flex: 1,
    minHeight: 84,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTitle: { fontSize: 15, fontWeight: '700', marginTop: 6, textAlign: 'center' },
  disclaimer: { fontSize: 12, textAlign: 'center', marginTop: 14, lineHeight: 17 },
});
