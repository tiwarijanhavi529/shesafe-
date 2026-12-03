import React, { useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiRequest, setAuthToken } from '../api';
import { ActionButton } from '../components/ActionButton';
import { AppLockGate } from '../components/AppLockGate';
import { useApp } from '../context/AppContext';
import { ShakeSensitivity, UserProfile } from '../types';
import { HistoryScreen } from './HistoryScreen';
import { PrivacyScreen } from './PrivacyScreen';

interface Props {
  onRunTestSos: () => void;
}

export const SettingsScreen: React.FC<Props> = ({ onRunTestSos }) => {
  const {
    colors,
    t,
    profile,
    settings,
    updateSettings,
    setProfileAndContacts,
    logoutAndWipeLocal,
  } = useApp();

  const [subView, setSubView] = useState<'main' | 'profile' | 'history' | 'privacy'>('main');

  // Editable Profile state
  const [name, setName] = useState(profile?.name || '');
  const [phone, setPhone] = useState(profile?.phone || '+91');
  const [fatherName, setFatherName] = useState(profile?.father_name || '');
  const [motherName, setMotherName] = useState(profile?.mother_name || '');
  const [houseStreet, setHouseStreet] = useState(profile?.permanent_address?.house_street || '');
  const [cityVillage, setCityVillage] = useState(profile?.permanent_address?.city_village || '');
  const [district, setDistrict] = useState(profile?.permanent_address?.district || '');
  const [stateName, setStateName] = useState(profile?.permanent_address?.state || '');
  const [pincode, setPincode] = useState(profile?.permanent_address?.pincode || '');
  const [email, setEmail] = useState(profile?.email || '');
  const [bloodGroup, setBloodGroup] = useState(profile?.blood_group || '');
  const [medicalNotes, setMedicalNotes] = useState(profile?.medical_notes || '');
  const [pinDraft, setPinDraft] = useState(settings.appLockPin || '');
  const [busy, setBusy] = useState(false);

  const openProfile = () => {
    setName(profile?.name || '');
    setPhone(profile?.phone || '+91');
    setFatherName(profile?.father_name || '');
    setMotherName(profile?.mother_name || '');
    setHouseStreet(profile?.permanent_address?.house_street || '');
    setCityVillage(profile?.permanent_address?.city_village || '');
    setDistrict(profile?.permanent_address?.district || '');
    setStateName(profile?.permanent_address?.state || '');
    setPincode(profile?.permanent_address?.pincode || '');
    setEmail(profile?.email || '');
    setBloodGroup(profile?.blood_group || '');
    setMedicalNotes(profile?.medical_notes || '');
    setSubView('profile');
  };

  const saveProfile = async () => {
    setBusy(true);
    try {
      const updated = await apiRequest<UserProfile>('/me', {
        method: 'PUT',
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
        }),
      });
      await setProfileAndContacts(updated);
      Alert.alert(t('appName'), 'Profile updated!');
      setSubView('main');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  };

  const changeLanguage = async (lang: 'en' | 'hi') => {
    await updateSettings({ language: lang });
    try {
      const updated = await apiRequest<UserProfile>('/me', {
        method: 'PUT',
        body: JSON.stringify({ language: lang }),
      });
      await setProfileAndContacts(updated);
    } catch {
      // local setting already saved
    }
  };

  const sendTestEmail = async () => {
    try {
      const res = await apiRequest<{ sent: boolean; to: string }>('/me/test-email', {
        method: 'POST',
      });
      Alert.alert(t('appName'), `Test email sent to ${res.to}`);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not send test email');
    }
  };

  const logoutOtherDevices = async () => {
    try {
      const res = await apiRequest<{ token: string; message: string }>('/auth/logout-other-devices', {
        method: 'POST',
      });
      await setAuthToken(res.token);
      Alert.alert(t('appName'), res.message);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed');
    }
  };

  const deleteAllData = () => {
    Alert.alert(t('settings.deleteAll'), t('settings.deleteAllConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await apiRequest('/me', { method: 'DELETE' });
          } catch {
            // still wipe local device
          }
          await logoutAndWipeLocal();
        },
      },
    ]);
  };

  const renderContent = () => {
    if (subView === 'history') {
      return <HistoryScreen onBack={() => setSubView('main')} />;
    }
    if (subView === 'privacy') {
      return <PrivacyScreen onBack={() => setSubView('main')} />;
    }
    if (subView === 'profile') {
      const inputStyle = [
        styles.input,
        { backgroundColor: colors.card, color: colors.text, borderColor: colors.border },
      ];
      return (
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
          <ScrollView contentContainerStyle={styles.scroll}>
            <TouchableOpacity onPress={() => setSubView('main')} style={{ marginBottom: 10 }}>
              <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 16 }}>← {t('common.back')}</Text>
            </TouchableOpacity>
            <Text style={[styles.title, { color: colors.text }]}>{t('settings.myProfile')}</Text>
            <TextInput style={inputStyle} value={name} onChangeText={setName} placeholder={t('setup.fullName')} placeholderTextColor={colors.textMuted} />
            <TextInput style={inputStyle} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder={t('setup.phone')} placeholderTextColor={colors.textMuted} />
            <TextInput style={inputStyle} value={fatherName} onChangeText={setFatherName} placeholder={t('setup.fatherName')} placeholderTextColor={colors.textMuted} />
            <TextInput style={inputStyle} value={motherName} onChangeText={setMotherName} placeholder={t('setup.motherName')} placeholderTextColor={colors.textMuted} />
            <TextInput style={inputStyle} value={houseStreet} onChangeText={setHouseStreet} placeholder={t('setup.houseStreet')} placeholderTextColor={colors.textMuted} />
            <TextInput style={inputStyle} value={cityVillage} onChangeText={setCityVillage} placeholder={t('setup.cityVillage')} placeholderTextColor={colors.textMuted} />
            <TextInput style={inputStyle} value={district} onChangeText={setDistrict} placeholder={t('setup.district')} placeholderTextColor={colors.textMuted} />
            <TextInput style={inputStyle} value={stateName} onChangeText={setStateName} placeholder={t('setup.state')} placeholderTextColor={colors.textMuted} />
            <TextInput style={inputStyle} value={pincode} onChangeText={setPincode} keyboardType="number-pad" placeholder={t('setup.pincode')} placeholderTextColor={colors.textMuted} />
            <TextInput style={inputStyle} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder={t('setup.emailOptional')} placeholderTextColor={colors.textMuted} />
            <TextInput style={inputStyle} value={bloodGroup} onChangeText={setBloodGroup} placeholder={t('setup.bloodGroup')} placeholderTextColor={colors.textMuted} />
            <TextInput style={inputStyle} value={medicalNotes} onChangeText={setMedicalNotes} placeholder={t('setup.medicalNotes')} placeholderTextColor={colors.textMuted} />

            <ActionButton
              label={busy ? t('common.loading') : t('common.save')}
              icon="save"
              backgroundColor={colors.primary}
              disabled={busy}
              onPress={saveProfile}
              style={{ marginBottom: 28 }}
            />
          </ScrollView>
        </SafeAreaView>
      );
    }

    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={[styles.title, { color: colors.text }]}>{t('settings.title')}</Text>

          <ActionButton
            label={t('settings.myProfile')}
            icon="person"
            backgroundColor={colors.primary}
            onPress={openProfile}
            style={{ marginBottom: 12 }}
          />

          {/* Language */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardHdr, { color: colors.text }]}>{t('settings.language')}</Text>
            <View style={styles.row}>
              <TouchableOpacity
                onPress={() => changeLanguage('en')}
                style={[styles.chip, { backgroundColor: settings.language === 'en' ? colors.primary : colors.cardAlt }]}
              >
                <Text style={{ color: settings.language === 'en' ? '#FFFFFF' : colors.text, fontWeight: '700' }}>English</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => changeLanguage('hi')}
                style={[styles.chip, { backgroundColor: settings.language === 'hi' ? colors.primary : colors.cardAlt }]}
              >
                <Text style={{ color: settings.language === 'hi' ? '#FFFFFF' : colors.text, fontWeight: '700' }}>हिंदी (Hindi)</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Appearance & Quick Access */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.switchRow}>
              <Text style={[styles.cardHdr, { color: colors.text, flex: 1 }]}>{t('settings.darkMode')}</Text>
              <Switch value={settings.darkMode} onValueChange={(v) => updateSettings({ darkMode: v })} />
            </View>
            <View style={[styles.switchRow, { marginTop: 12 }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardHdr, { color: colors.text }]}>{t('settings.quickSosNotif')}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>{t('settings.quickSosDesc')}</Text>
              </View>
              <Switch value={settings.quickSosNotification} onValueChange={(v) => updateSettings({ quickSosNotification: v })} />
            </View>
          </View>

          {/* Shake to SOS */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardHdr, { color: colors.text }]}>{t('settings.shakeSos')}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>{t('settings.shakeDesc')}</Text>
              </View>
              <Switch value={settings.shakeEnabled} onValueChange={(v) => updateSettings({ shakeEnabled: v })} />
            </View>
            <Text style={{ color: colors.text, fontWeight: '700', marginTop: 10, marginBottom: 6 }}>
              {t('settings.sensitivity')}
            </Text>
            <View style={styles.row}>
              {(['low', 'medium', 'high'] as ShakeSensitivity[]).map((lvl) => (
                <TouchableOpacity
                  key={lvl}
                  onPress={() => updateSettings({ shakeSensitivity: lvl })}
                  style={[styles.chip, { backgroundColor: settings.shakeSensitivity === lvl ? colors.primary : colors.cardAlt }]}
                >
                  <Text style={{ color: settings.shakeSensitivity === lvl ? '#FFFFFF' : colors.text, fontWeight: '700' }}>
                    {t(`settings.${lvl}`)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Fake Call Default */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardHdr, { color: colors.text, marginBottom: 6 }]}>{t('settings.fakeCallDefault')}</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border, marginBottom: 0 }]}
              value={settings.fakeCallDefaultName}
              onChangeText={(txt) => updateSettings({ fakeCallDefaultName: txt })}
              placeholder="Mom"
              placeholderTextColor={colors.textMuted}
            />
          </View>

          {/* App Lock */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardHdr, { color: colors.text }]}>{t('settings.appLock')}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>{t('settings.appLockDesc')}</Text>
              </View>
              <Switch
                value={settings.appLockEnabled}
                onValueChange={(v) => updateSettings({ appLockEnabled: v })}
              />
            </View>
            {settings.appLockEnabled ? (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
                  value={pinDraft}
                  onChangeText={setPinDraft}
                  keyboardType="number-pad"
                  maxLength={6}
                  secureTextEntry
                  placeholder={t('settings.setPinPrompt')}
                  placeholderTextColor={colors.textMuted}
                />
                <ActionButton
                  label={t('common.save')}
                  icon="key"
                  backgroundColor={colors.primary}
                  onPress={() => {
                    updateSettings({ appLockPin: pinDraft.trim() });
                    Alert.alert(t('appName'), 'PIN saved.');
                  }}
                />
              </View>
            ) : null}
          </View>

          {/* Practice & Tests */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={{ color: colors.textMuted, fontSize: 13, marginBottom: 8 }}>{t('settings.testSosDesc')}</Text>
            <ActionButton
              label={t('settings.testSos')}
              icon="flask"
              backgroundColor={colors.warningAmber}
              onPress={onRunTestSos}
            />
            <ActionButton
              label={t('settings.testEmail')}
              icon="mail"
              backgroundColor={colors.cardAlt}
              textColor={colors.primary}
              onPress={sendTestEmail}
              style={{ marginTop: 10 }}
            />
          </View>

          <ActionButton
            label={t('settings.history')}
            icon="time"
            backgroundColor={colors.cardAlt}
            textColor={colors.primary}
            onPress={() => setSubView('history')}
            style={{ marginBottom: 10 }}
          />

          <ActionButton
            label={t('settings.privacy')}
            icon="shield-checkmark"
            backgroundColor={colors.cardAlt}
            textColor={colors.primary}
            onPress={() => setSubView('privacy')}
            style={{ marginBottom: 10 }}
          />

          <ActionButton
            label={t('settings.logoutOthers')}
            icon="log-out-outline"
            backgroundColor={colors.cardAlt}
            textColor={colors.text}
            onPress={logoutOtherDevices}
            style={{ marginBottom: 10 }}
          />

          <ActionButton
            label={t('settings.deleteAll')}
            icon="trash"
            backgroundColor={colors.sosRed}
            onPress={deleteAllData}
            style={{ marginBottom: 20 }}
          />

          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardHdr, { color: colors.text }]}>{t('settings.about')}</Text>
            <Text style={{ color: colors.textMuted, marginTop: 4 }}>{t('disclaimer')}</Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  };

  return <AppLockGate>{renderContent()}</AppLockGate>;
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 36 },
  title: { fontSize: 25, fontWeight: '800', marginBottom: 14 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 },
  cardHdr: { fontSize: 16, fontWeight: '700' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  row: { flexDirection: 'row', gap: 8, marginTop: 8 },
  chip: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, marginBottom: 10 },
});
