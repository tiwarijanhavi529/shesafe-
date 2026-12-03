import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton } from '../components/ActionButton';
import { Call112FallbackBanner } from '../components/Call112FallbackBanner';
import { OfflineBanner } from '../components/OfflineBanner';
import { useApp } from '../context/AppContext';
import { ActiveSosState } from '../types';

interface Props {
  activeSos: ActiveSosState;
  sosError: string | null;
  busy: boolean;
  onStopSos: () => void;
  onResendSms: () => void;
}

export const ActiveSosScreen: React.FC<Props> = ({
  activeSos,
  sosError,
  busy,
  onStopSos,
  onResendSms,
}) => {
  const { colors, t } = useApp();
  const [secondsAgo, setSecondsAgo] = useState(0);

  useEffect(() => {
    const updateTick = () => {
      const refIso = activeSos.last_update_at || activeSos.started_at;
      const diff = Math.max(0, Math.floor((Date.now() - new Date(refIso).getTime()) / 1000));
      setSecondsAgo(diff);
    };
    updateTick();
    const id = setInterval(updateTick, 1000);
    return () => clearInterval(id);
  }, [activeSos.last_update_at, activeSos.started_at]);

  const confirmStop = () => {
    Alert.alert(t('sos.stopConfirmTitle'), t('sos.stopConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.yes'), style: 'destructive', onPress: onStopSos },
    ]);
  };

  const responseLabel = (status: string) => {
    if (status === 'on_my_way') return t('sos.responseOnMyWay');
    if (status === 'called_police') return t('sos.responseCalledPolice');
    return t('sos.responseSeen');
  };

  const sortedContacts = [...activeSos.contacts].sort((a, b) =>
    a.is_primary === b.is_primary ? 0 : a.is_primary ? -1 : 1
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <OfflineBanner />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.banner, { backgroundColor: activeSos.is_test ? colors.warningAmber : colors.sosRed }]}>
          <Text style={styles.bannerTitle}>
            {activeSos.is_test ? t('sos.activeTestTitle') : t('sos.activeTitle')}
          </Text>
          <Text style={styles.bannerSub}>
            {t('sos.statusSharing', { count: activeSos.is_test ? 1 : activeSos.contacts.length })}
          </Text>
          <Text style={styles.bannerSub}>
            {activeSos.last_location
              ? t('sos.lastUpdate', { seconds: secondsAgo })
              : t('sos.waitingGps')}
          </Text>
          <View style={styles.recPill}>
            <Ionicons
              name={activeSos.is_recording ? 'mic' : 'mic-off'}
              size={15}
              color="#FFFFFF"
            />
            <Text style={styles.recText}>
              {activeSos.is_recording ? t('sos.recordingIndicator') : t('sos.micDeniedNote')}
            </Text>
          </View>
        </View>

        {sosError ? <Call112FallbackBanner message={t('sos.sosErrorFallback')} /> : null}

        {/* Primary & Emergency Contacts */}
        {sortedContacts.length > 0 ? (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>{t('sos.callContacts')}</Text>
            {sortedContacts.map((c) =>
              c.phone ? (
                <ActionButton
                  key={c.contact_id}
                  label={`${c.name}${c.is_primary ? ` (${t('sos.primaryBadge')})` : ''}`}
                  icon="call"
                  backgroundColor={c.is_primary ? colors.sosRed : colors.primary}
                  onPress={() => Linking.openURL(`tel:${c.phone}`)}
                  style={{ marginTop: 8 }}
                />
              ) : null
            )}
          </View>
        ) : null}

        {/* Helplines */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{t('sos.helplines')}</Text>
          <ActionButton
            label={t('sos.callPolice112')}
            icon="shield"
            backgroundColor={colors.sosRed}
            onPress={() => Linking.openURL('tel:112')}
            style={{ marginTop: 8 }}
          />
          <View style={styles.row}>
            <ActionButton
              label={t('sos.callWomen1091')}
              icon="call"
              backgroundColor={colors.primary}
              onPress={() => Linking.openURL('tel:1091')}
              style={{ flex: 1 }}
            />
            <ActionButton
              label={t('sos.callAmbulance108')}
              icon="medkit"
              backgroundColor={colors.primary}
              onPress={() => Linking.openURL('tel:108')}
              style={{ flex: 1 }}
            />
          </View>
        </View>

        {/* Nearest Police Station */}
        {activeSos.nearest_police ? (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>{t('sos.nearestPolice')}</Text>
            <Text style={[styles.policeName, { color: colors.text }]}>
              {activeSos.nearest_police.name} ({activeSos.nearest_police.distance_km} km)
            </Text>
            <Text style={{ color: colors.textMuted, marginBottom: 8 }}>
              {activeSos.nearest_police.phone || t('sos.noPhoneListed')}
            </Text>
            <View style={styles.row}>
              <ActionButton
                label={t('sos.callBtn')}
                icon="call"
                backgroundColor={colors.primary}
                onPress={() =>
                  Linking.openURL(`tel:${activeSos.nearest_police?.phone || '112'}`)
                }
                style={{ flex: 1 }}
              />
              <ActionButton
                label={t('sos.navigateBtn')}
                icon="navigate"
                backgroundColor={colors.cardAlt}
                textColor={colors.primary}
                onPress={() =>
                  Linking.openURL(
                    `https://www.google.com/maps/dir/?api=1&destination=${activeSos.nearest_police?.lat},${activeSos.nearest_police?.lng}`
                  )
                }
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : null}

        {/* Contact Responses */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{t('sos.contactResponses')}</Text>
          {activeSos.responses.length === 0 ? (
            <Text style={{ color: colors.textMuted, marginTop: 4 }}>{t('sos.noResponsesYet')}</Text>
          ) : (
            activeSos.responses
              .slice()
              .reverse()
              .map((r) => (
                <View key={r.response_id} style={[styles.respPill, { backgroundColor: colors.cardAlt }]}>
                  <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 15 }}>
                    {r.responder_name}: {responseLabel(r.status)}
                  </Text>
                </View>
              ))
          )}
        </View>

        <ActionButton
          label={t('sos.resendBtn')}
          icon="chatbubble-ellipses"
          backgroundColor={colors.cardAlt}
          textColor={colors.primary}
          onPress={onResendSms}
          style={{ marginTop: 8 }}
        />

        <ActionButton
          label={t('sos.stopBtn')}
          icon="checkmark-circle"
          backgroundColor={colors.safeGreen}
          disabled={busy}
          onPress={confirmStop}
          style={{ marginTop: 12, marginBottom: 24, minHeight: 60 }}
        />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16 },
  banner: { borderRadius: 16, padding: 18, alignItems: 'center', marginBottom: 12 },
  bannerTitle: { color: '#FFFFFF', fontSize: 26, fontWeight: '900' },
  bannerSub: { color: '#FFFFFF', fontSize: 14, marginTop: 4, fontWeight: '600' },
  recPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.22)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    marginTop: 10,
  },
  recText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 12 },
  cardTitle: { fontSize: 17, fontWeight: '800', marginBottom: 4 },
  policeName: { fontSize: 16, fontWeight: '700', marginTop: 4 },
  row: { flexDirection: 'row', gap: 10, marginTop: 8 },
  respPill: { padding: 10, borderRadius: 10, marginTop: 6 },
});
