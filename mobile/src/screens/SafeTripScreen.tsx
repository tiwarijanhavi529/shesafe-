import * as SMS from 'expo-sms';
import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton } from '../components/ActionButton';
import { useApp } from '../context/AppContext';
import { SafeTimer } from '../types';

interface Props {
  activeTimer: SafeTimer | null;
  secondsLeft: number;
  expiryWarningActive: boolean;
  onStartTrip: (mins: number, note: string, notify: boolean) => Promise<SafeTimer>;
  onExtendTrip: (mins: number) => Promise<void>;
  onMarkArrived: () => Promise<void>;
  onBack: () => void;
}

const PRESETS = [15, 30, 60];

export const SafeTripScreen: React.FC<Props> = ({
  activeTimer,
  secondsLeft,
  expiryWarningActive,
  onStartTrip,
  onExtendTrip,
  onMarkArrived,
  onBack,
}) => {
  const { colors, t, profile, contacts } = useApp();
  const [selectedMins, setSelectedMins] = useState<number>(30);
  const [customMins, setCustomMins] = useState('');
  const [note, setNote] = useState('');
  const [notifyContacts, setNotifyContacts] = useState(true);
  const [busy, setBusy] = useState(false);

  const handleStart = async () => {
    const mins = customMins.trim() ? parseInt(customMins.trim(), 10) : selectedMins;
    if (!mins || mins < 1 || mins > 720) {
      Alert.alert(t('appName'), 'Please enter a duration between 1 and 720 minutes.');
      return;
    }
    setBusy(true);
    try {
      const timer = await onStartTrip(mins, note.trim(), notifyContacts);
      if (notifyContacts && timer.tracking_url) {
        const phones = contacts.map((c) => c.phone || '').filter(Boolean);
        if (phones.length > 0 && (await SMS.isAvailableAsync())) {
          const name = profile?.name || 'User';
          const msg = `${name} started a Safe Trip (${mins} min${note.trim() ? ` - ${note.trim()}` : ''}). Tracking link: ${timer.tracking_url}`;
          await SMS.sendSMSAsync(phones, msg);
        }
      }
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not start Safe Trip');
    } finally {
      setBusy(false);
    }
  };

  const handleArrived = async () => {
    setBusy(true);
    try {
      const wasNotify = activeTimer?.notify_contacts;
      await onMarkArrived();
      if (wasNotify) {
        const phones = contacts.map((c) => c.phone || '').filter(Boolean);
        if (phones.length > 0 && (await SMS.isAvailableAsync())) {
          await SMS.sendSMSAsync(phones, `${profile?.name || 'User'} has arrived safely. Safe Trip ended.`);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const minsDisplay = Math.floor(secondsLeft / 60);
  const secsDisplay = secondsLeft % 60;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <TouchableOpacity onPress={onBack} style={{ marginBottom: 10 }}>
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 16 }}>← {t('common.back')}</Text>
        </TouchableOpacity>

        <Text style={[styles.title, { color: colors.text }]}>{t('trip.title')}</Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>{t('trip.subtitle')}</Text>

        {activeTimer ? (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: expiryWarningActive ? colors.sosRed : colors.primary }]}>
            <Text style={[styles.activeHdr, { color: expiryWarningActive ? colors.sosRed : colors.primary }]}>
              {expiryWarningActive ? t('trip.expiredTitle') : t('trip.activeTitle')}
            </Text>
            {activeTimer.note ? <Text style={{ color: colors.textMuted, marginTop: 4 }}>{activeTimer.note}</Text> : null}

            <Text style={[styles.clock, { color: expiryWarningActive ? colors.sosRed : colors.text }]}>
              {minsDisplay}:{secsDisplay.toString().padStart(2, '0')}
            </Text>

            {expiryWarningActive ? (
              <Text style={{ color: colors.sosRed, fontWeight: '700', textAlign: 'center', marginBottom: 12 }}>
                {t('trip.expiredBody')}
              </Text>
            ) : null}

            <ActionButton
              label={t('trip.arrivedBtn')}
              icon="checkmark-circle"
              backgroundColor={colors.safeGreen}
              disabled={busy}
              onPress={handleArrived}
              style={{ marginBottom: 10 }}
            />
            <View style={styles.row}>
              <ActionButton
                label={t('trip.extend10')}
                icon="add-circle-outline"
                backgroundColor={colors.primary}
                onPress={() => onExtendTrip(10)}
                style={{ flex: 1 }}
              />
              <ActionButton
                label={t('trip.extend15')}
                icon="add-circle-outline"
                backgroundColor={colors.cardAlt}
                textColor={colors.primary}
                onPress={() => onExtendTrip(15)}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.label, { color: colors.text }]}>{t('trip.durationLabel')}</Text>
            <View style={styles.row}>
              {PRESETS.map((m) => (
                <TouchableOpacity
                  key={m}
                  onPress={() => {
                    setSelectedMins(m);
                    setCustomMins('');
                  }}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: !customMins && selectedMins === m ? colors.primary : colors.cardAlt,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: !customMins && selectedMins === m ? '#FFFFFF' : colors.text,
                      fontWeight: '800',
                    }}
                  >
                    {m} min
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TextInput
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
              value={customMins}
              onChangeText={setCustomMins}
              keyboardType="number-pad"
              placeholder={t('trip.customMins')}
              placeholderTextColor={colors.textMuted}
            />

            <Text style={[styles.label, { color: colors.text }]}>{t('trip.noteLabel')}</Text>
            <TextInput
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
              value={note}
              onChangeText={setNote}
              placeholder={t('trip.notePlaceholder')}
              placeholderTextColor={colors.textMuted}
            />

            <View style={styles.switchRow}>
              <Text style={{ flex: 1, color: colors.text, fontWeight: '600' }}>{t('trip.notifyToggle')}</Text>
              <Switch value={notifyContacts} onValueChange={setNotifyContacts} />
            </View>

            <ActionButton
              label={busy ? t('common.loading') : t('trip.startTrip')}
              icon="play"
              backgroundColor={colors.primary}
              disabled={busy}
              onPress={handleStart}
              style={{ marginTop: 14 }}
            />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18 },
  title: { fontSize: 25, fontWeight: '800' },
  sub: { fontSize: 14, marginTop: 4, marginBottom: 16, lineHeight: 20 },
  card: { borderWidth: 1.5, borderRadius: 16, padding: 16 },
  activeHdr: { fontSize: 20, fontWeight: '900', textAlign: 'center' },
  clock: { fontSize: 54, fontWeight: '900', textAlign: 'center', marginVertical: 18 },
  label: { fontSize: 15, fontWeight: '700', marginBottom: 8 },
  row: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  chip: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, marginBottom: 14 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
});
