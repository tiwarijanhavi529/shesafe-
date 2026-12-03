import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiRequest, setAuthToken } from '../api';
import { ActionButton } from '../components/ActionButton';
import { useApp } from '../context/AppContext';
import { UserProfile } from '../types';

export type SetupStackParamList = {
  SetupProfile: undefined;
  SetupContacts: { user: UserProfile };
  RestoreAccount: undefined;
};

type Props = NativeStackScreenProps<SetupStackParamList, 'SetupProfile'>;

export const SetupProfileScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, t, settings } = useApp();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+91');
  const [fatherName, setFatherName] = useState('');
  const [motherName, setMotherName] = useState('');
  const [houseStreet, setHouseStreet] = useState('');
  const [cityVillage, setCityVillage] = useState('');
  const [district, setDistrict] = useState('');
  const [stateName, setStateName] = useState('');
  const [pincode, setPincode] = useState('');
  const [email, setEmail] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [medicalNotes, setMedicalNotes] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleRequestOtp = async () => {
    try {
      await apiRequest('/auth/request-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: phone.trim() }),
      });
      setOtpRequested(true);
      Alert.alert(t('appName'), t('restore.otpSent'));
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to send OTP');
    }
  };

  const handleVerifyOtp = async () => {
    try {
      await apiRequest('/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: phone.trim(), code: otpCode.trim() }),
      });
      setPhoneVerified(true);
      setOtpRequested(false);
      Alert.alert(t('appName'), 'Phone verified!');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Invalid OTP');
    }
  };

  const handleSubmit = async () => {
    if (!name.trim()) {
      Alert.alert(t('appName'), t('setup.nameRequired'));
      return;
    }
    if (phone.replace(/\D/g, '').length < 10) {
      Alert.alert(t('appName'), t('setup.phoneRequired'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/register', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          father_name: fatherName.trim(),
          mother_name: motherName.trim(),
          permanent_address: {
            house_street: houseStreet.trim(),
            city_village: cityVillage.trim(),
            district: district.trim(),
            state: stateName.trim(),
            pincode: pincode.trim(),
          },
          email: email.trim() || null,
          blood_group: bloodGroup.trim(),
          medical_notes: medicalNotes.trim(),
          language: settings.language,
          phone_verified: phoneVerified,
        }),
      });
      await setAuthToken(res.token);
      navigation.navigate('SetupContacts', { user: res.user });
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Registration failed');
      // If server returned conflict, hint restore
    } finally {
      setSubmitting(false);
    }
  };

  const inputStyle = [
    styles.input,
    { backgroundColor: colors.card, color: colors.text, borderColor: colors.border },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={[styles.stepHint, { color: colors.primary }]}>{t('setup.step1Hint')}</Text>
          <Text style={[styles.title, { color: colors.text }]}>{t('setup.title')}</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>{t('setup.subtitle')}</Text>

          <TouchableOpacity
            onPress={() => navigation.navigate('RestoreAccount')}
            style={[styles.restoreBox, { backgroundColor: colors.cardAlt, borderColor: colors.border }]}
          >
            <Text style={{ color: colors.primary, fontWeight: '700', textAlign: 'center' }}>
              {t('setup.restoreLink')}
            </Text>
          </TouchableOpacity>

          <Text style={[styles.label, { color: colors.text }]}>{t('setup.fullName')}</Text>
          <TextInput style={inputStyle} value={name} onChangeText={setName} placeholder="Ananya Sharma" placeholderTextColor={colors.textMuted} />

          <Text style={[styles.label, { color: colors.text }]}>{t('setup.phone')}</Text>
          <TextInput style={inputStyle} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+919876543210" placeholderTextColor={colors.textMuted} />

          {!phoneVerified ? (
            <TouchableOpacity onPress={handleRequestOtp} style={{ marginBottom: 10 }}>
              <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13 }}>
                {t('setup.verifyPhoneOptional')}
              </Text>
            </TouchableOpacity>
          ) : (
            <Text style={{ color: colors.safeGreen, fontWeight: '700', marginBottom: 10 }}>Verified ✓</Text>
          )}

          {otpRequested ? (
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              <TextInput
                style={[...inputStyle, { flex: 1, marginBottom: 0 }]}
                value={otpCode}
                onChangeText={setOtpCode}
                keyboardType="number-pad"
                placeholder="OTP"
                placeholderTextColor={colors.textMuted}
              />
              <ActionButton label="Verify" icon="checkmark" backgroundColor={colors.primary} onPress={handleVerifyOtp} />
            </View>
          ) : null}

          <Text style={[styles.label, { color: colors.text }]}>{t('setup.fatherName')}</Text>
          <TextInput style={inputStyle} value={fatherName} onChangeText={setFatherName} placeholderTextColor={colors.textMuted} />

          <Text style={[styles.label, { color: colors.text }]}>{t('setup.motherName')}</Text>
          <TextInput style={inputStyle} value={motherName} onChangeText={setMotherName} placeholderTextColor={colors.textMuted} />

          <Text style={[styles.section, { color: colors.primary }]}>{t('setup.addressSection')}</Text>
          <TextInput style={inputStyle} value={houseStreet} onChangeText={setHouseStreet} placeholder={t('setup.houseStreet')} placeholderTextColor={colors.textMuted} />
          <TextInput style={inputStyle} value={cityVillage} onChangeText={setCityVillage} placeholder={t('setup.cityVillage')} placeholderTextColor={colors.textMuted} />
          <View style={styles.row}>
            <TextInput style={[...inputStyle, { flex: 1 }]} value={district} onChangeText={setDistrict} placeholder={t('setup.district')} placeholderTextColor={colors.textMuted} />
            <TextInput style={[...inputStyle, { flex: 1 }]} value={stateName} onChangeText={setStateName} placeholder={t('setup.state')} placeholderTextColor={colors.textMuted} />
          </View>
          <TextInput style={inputStyle} value={pincode} onChangeText={setPincode} keyboardType="number-pad" placeholder={t('setup.pincode')} placeholderTextColor={colors.textMuted} />

          <Text style={[styles.label, { color: colors.text }]}>{t('setup.emailOptional')}</Text>
          <TextInput style={inputStyle} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder="name@example.com" placeholderTextColor={colors.textMuted} />

          <Text style={[styles.label, { color: colors.text }]}>{t('setup.bloodGroup')}</Text>
          <TextInput style={inputStyle} value={bloodGroup} onChangeText={setBloodGroup} placeholder="O+" placeholderTextColor={colors.textMuted} />

          <Text style={[styles.label, { color: colors.text }]}>{t('setup.medicalNotes')}</Text>
          <TextInput style={[...inputStyle, { minHeight: 70 }]} value={medicalNotes} onChangeText={setMedicalNotes} multiline placeholderTextColor={colors.textMuted} />

          <ActionButton
            label={submitting ? t('common.loading') : t('setup.continueToContacts')}
            icon="arrow-forward"
            backgroundColor={colors.primary}
            disabled={submitting}
            onPress={handleSubmit}
            style={{ marginTop: 8, marginBottom: 28 }}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18 },
  stepHint: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase', marginBottom: 4 },
  title: { fontSize: 25, fontWeight: '800', marginBottom: 4 },
  subtitle: { fontSize: 14, marginBottom: 14, lineHeight: 20 },
  restoreBox: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 16 },
  section: { fontSize: 16, fontWeight: '800', marginTop: 8, marginBottom: 8 },
  label: { fontSize: 14, fontWeight: '700', marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    marginBottom: 12,
  },
  row: { flexDirection: 'row', gap: 10 },
});
