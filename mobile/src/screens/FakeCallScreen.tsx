import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import * as Notifications from 'expo-notifications';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, StyleSheet, Text, TextInput, TouchableOpacity, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton } from '../components/ActionButton';
import { useApp } from '../context/AppContext';

interface Props {
  autoTriggerToken?: number;
}

const DELAYS = [
  { labelKey: 'fakeCall.now', sec: 0 },
  { labelKey: 'fakeCall.sec10', sec: 10 },
  { labelKey: 'fakeCall.sec30', sec: 30 },
  { labelKey: 'fakeCall.min1', sec: 60 },
];

export const FakeCallScreen: React.FC<Props> = ({ autoTriggerToken = 0 }) => {
  const { colors, t, settings } = useApp();
  const [callerName, setCallerName] = useState(settings.fakeCallDefaultName || 'Mom');
  const [delaySec, setDelaySec] = useState(0);
  const [scheduledLeft, setScheduledLeft] = useState<number | null>(null);
  const [callStage, setCallStage] = useState<'idle' | 'ringing' | 'connected'>('idle');
  const [callDuration, setCallDuration] = useState(0);
  const ringSoundRef = useRef<Audio.Sound | null>(null);

  useEffect(() => {
    setCallerName(settings.fakeCallDefaultName || 'Mom');
  }, [settings.fakeCallDefaultName]);

  const stopRingtone = useCallback(async () => {
    Vibration.cancel();
    if (ringSoundRef.current) {
      try {
        await ringSoundRef.current.stopAsync();
        await ringSoundRef.current.unloadAsync();
      } catch {
        // ignore
      }
      ringSoundRef.current = null;
    }
  }, []);

  const startRinging = useCallback(async () => {
    setScheduledLeft(null);
    setCallStage('ringing');
    setCallDuration(0);
    Vibration.vibrate([0, 700, 500], true);
    try {
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
      const { sound } = await Audio.Sound.createAsync(
        require('../../assets/ringtone.wav'),
        { isLooping: true }
      );
      ringSoundRef.current = sound;
      await sound.playAsync();
    } catch {
      // ignore if audio unavailable
    }
  }, []);

  useEffect(() => {
    if (autoTriggerToken > 0) {
      startRinging().catch(() => {});
    }
  }, [autoTriggerToken, startRinging]);

  useEffect(() => {
    return () => {
      stopRingtone().catch(() => {});
    };
  }, [stopRingtone]);

  // Countdown for delayed fake call + lockscreen notification trigger
  useEffect(() => {
    if (scheduledLeft === null) return;
    if (scheduledLeft <= 0) {
      startRinging().catch(() => {});
      return;
    }
    const id = setTimeout(() => setScheduledLeft((s) => (s !== null ? s - 1 : null)), 1000);
    return () => clearTimeout(id);
  }, [scheduledLeft, startRinging]);

  // Active call timer
  useEffect(() => {
    if (callStage !== 'connected') return;
    const id = setInterval(() => setCallDuration((d) => d + 1), 1000);
    return () => clearInterval(id);
  }, [callStage]);

  const scheduleFakeCall = async (sec: number) => {
    if (sec === 0) {
      await startRinging();
      return;
    }
    setScheduledLeft(sec);
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: callerName || 'Mom',
          body: t('fakeCall.incomingCall'),
          sound: 'default',
          priority: Notifications.AndroidNotificationPriority.MAX,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: sec,
        },
      });
    } catch {
      // ignore
    }
  };

  const acceptCall = async () => {
    await stopRingtone();
    setCallStage('connected');
  };

  const endOrDecline = async () => {
    await stopRingtone();
    setCallStage('idle');
    setCallDuration(0);
  };

  const mm = Math.floor(callDuration / 60).toString().padStart(2, '0');
  const ss = (callDuration % 60).toString().padStart(2, '0');

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={styles.body}>
        <Text style={[styles.title, { color: colors.text }]}>{t('fakeCall.title')}</Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>{t('fakeCall.subtitle')}</Text>

        <Text style={[styles.label, { color: colors.text }]}>{t('fakeCall.callerNameLabel')}</Text>
        <TextInput
          style={[styles.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]}
          value={callerName}
          onChangeText={setCallerName}
          placeholder="Mom"
          placeholderTextColor={colors.textMuted}
        />

        <Text style={[styles.label, { color: colors.text }]}>{t('fakeCall.delayLabel')}</Text>
        <View style={styles.delayRow}>
          {DELAYS.map((d) => (
            <TouchableOpacity
              key={d.sec}
              onPress={() => setDelaySec(d.sec)}
              style={[
                styles.delayChip,
                { backgroundColor: delaySec === d.sec ? colors.primary : colors.cardAlt },
              ]}
            >
              <Text style={{ color: delaySec === d.sec ? '#FFFFFF' : colors.text, fontWeight: '700' }}>
                {t(d.labelKey)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {scheduledLeft !== null ? (
          <View style={[styles.schedBox, { backgroundColor: colors.cardAlt }]}>
            <Text style={{ color: colors.primary, fontWeight: '800', textAlign: 'center' }}>
              {t('fakeCall.scheduledNote', { sec: scheduledLeft })}
            </Text>
          </View>
        ) : null}

        <ActionButton
          label={t('fakeCall.startBtn')}
          icon="time"
          backgroundColor={colors.primary}
          onPress={() => scheduleFakeCall(delaySec)}
          style={{ marginTop: 14 }}
        />

        <ActionButton
          label={t('fakeCall.oneTapBtn')}
          icon="call"
          backgroundColor={colors.safeGreen}
          onPress={() => scheduleFakeCall(0)}
          style={{ marginTop: 12 }}
        />
      </View>

      {/* Realistic Full-Screen Incoming / Connected Call Modal */}
      <Modal visible={callStage !== 'idle'} animationType="slide" transparent={false}>
        <View style={styles.callScreen}>
          <View style={styles.callerTop}>
            <View style={styles.avatar}>
              <Ionicons name="person" size={58} color="#FFFFFF" />
            </View>
            <Text style={styles.callerTitle}>{callerName || 'Mom'}</Text>
            <Text style={styles.callState}>
              {callStage === 'ringing' ? t('fakeCall.incomingCall') : `${t('fakeCall.inCall')} • ${mm}:${ss}`}
            </Text>
          </View>

          {callStage === 'ringing' ? (
            <View style={styles.ringBtns}>
              <TouchableOpacity
                onPress={endOrDecline}
                accessibilityRole="button"
                accessibilityLabel={t('fakeCall.decline')}
                style={[styles.roundBtn, { backgroundColor: '#D3202F' }]}
              >
                <Ionicons name="call" size={32} color="#FFFFFF" style={{ transform: [{ rotate: '135deg' }] }} />
                <Text style={styles.roundLabel}>{t('fakeCall.decline')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={acceptCall}
                accessibilityRole="button"
                accessibilityLabel={t('fakeCall.accept')}
                style={[styles.roundBtn, { backgroundColor: '#1E7E34' }]}
              >
                <Ionicons name="call" size={32} color="#FFFFFF" />
                <Text style={styles.roundLabel}>{t('fakeCall.accept')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              onPress={endOrDecline}
              accessibilityRole="button"
              accessibilityLabel={t('fakeCall.endCall')}
              style={[styles.roundBtn, { backgroundColor: '#D3202F', alignSelf: 'center' }]}
            >
              <Ionicons name="call" size={32} color="#FFFFFF" style={{ transform: [{ rotate: '135deg' }] }} />
              <Text style={styles.roundLabel}>{t('fakeCall.endCall')}</Text>
            </TouchableOpacity>
          )}
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  body: { padding: 18, flex: 1 },
  title: { fontSize: 25, fontWeight: '800' },
  sub: { fontSize: 14, marginTop: 4, marginBottom: 20, lineHeight: 20 },
  label: { fontSize: 15, fontWeight: '700', marginBottom: 6 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, marginBottom: 16 },
  delayRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  delayChip: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  schedBox: { padding: 14, borderRadius: 12, marginTop: 8 },
  callScreen: { flex: 1, backgroundColor: '#111622', justifyContent: 'space-between', paddingVertical: 70, paddingHorizontal: 28 },
  callerTop: { alignItems: 'center' },
  avatar: { width: 112, height: 112, borderRadius: 56, backgroundColor: '#3B2A7A', alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  callerTitle: { color: '#FFFFFF', fontSize: 34, fontWeight: '800' },
  callState: { color: '#CBD5E1', fontSize: 18, marginTop: 8 },
  ringBtns: { flexDirection: 'row', justifyContent: 'space-around' },
  roundBtn: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center' },
  roundLabel: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', marginTop: 4 },
});
