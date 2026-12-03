import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiRequest, setAuthToken } from '../api';
import { ActionButton } from '../components/ActionButton';
import { useApp } from '../context/AppContext';
import { EmergencyContact, UserProfile } from '../types';
import { SetupStackParamList } from './SetupProfileScreen';

type Props = NativeStackScreenProps<SetupStackParamList, 'RestoreAccount'>;

export const RestoreAccountScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, t, setProfileAndContacts } = useApp();
  const [phone, setPhone] = useState('+91');
  const [code, setCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const requestOtp = async () => {
    setBusy(true);
    try {
      await apiRequest('/auth/request-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: phone.trim() }),
      });
      setOtpSent(true);
      Alert.alert(t('appName'), t('restore.otpSent'));
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to request OTP');
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async () => {
    setBusy(true);
    try {
      const res = await apiRequest<{
        verified: boolean;
        account_exists: boolean;
        token?: string;
        user?: UserProfile;
        contacts?: EmergencyContact[];
      }>('/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: phone.trim(), code: code.trim() }),
      });
      if (!res.account_exists || !res.token || !res.user) {
        Alert.alert(t('appName'), 'No existing profile found for this number. Please register first.');
        navigation.goBack();
        return;
      }
      await setAuthToken(res.token);
      await setProfileAndContacts(res.user, res.contacts || []);
      Alert.alert(t('appName'), t('restore.restoredSuccess'));
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Invalid OTP');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={styles.body}>
        <Text style={[styles.title, { color: colors.text }]}>{t('restore.title')}</Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>{t('restore.subtitle')}</Text>

        <TextInput
          style={[styles.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder="+919876543210"
          placeholderTextColor={colors.textMuted}
        />

        <ActionButton
          label={busy ? t('common.loading') : t('restore.sendOtp')}
          icon="send"
          backgroundColor={colors.primary}
          disabled={busy}
          onPress={requestOtp}
        />

        {otpSent ? (
          <View style={{ marginTop: 20, gap: 10 }}>
            <TextInput
              style={[styles.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]}
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              maxLength={6}
              placeholder={t('restore.enterOtp')}
              placeholderTextColor={colors.textMuted}
            />
            <ActionButton
              label={t('restore.verifyAndRestore')}
              icon="checkmark-circle"
              backgroundColor={colors.safeGreen}
              disabled={busy}
              onPress={verifyOtp}
            />
          </View>
        ) : null}

        <ActionButton
          label={t('common.back')}
          icon="arrow-back"
          backgroundColor={colors.cardAlt}
          textColor={colors.text}
          onPress={() => navigation.goBack()}
          style={{ marginTop: 24 }}
        />
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  body: { flex: 1, padding: 20, justifyContent: 'center' },
  title: { fontSize: 26, fontWeight: '800', marginBottom: 8 },
  sub: { fontSize: 15, marginBottom: 20, lineHeight: 22 },
  input: { borderWidth: 1, borderRadius: 12, padding: 14, fontSize: 16, marginBottom: 12 },
});
