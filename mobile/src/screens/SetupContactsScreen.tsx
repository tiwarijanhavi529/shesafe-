import { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as Contacts from 'expo-contacts';
import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiRequest } from '../api';
import { ActionButton } from '../components/ActionButton';
import { ContactPickerModal } from '../components/ContactPickerModal';
import { useApp } from '../context/AppContext';
import { requestSystemPermission } from '../services/permissions';
import { EmergencyContact } from '../types';
import { SetupStackParamList } from './SetupProfileScreen';

type Props = NativeStackScreenProps<SetupStackParamList, 'SetupContacts'>;

export const SetupContactsScreen: React.FC<Props> = ({ route }) => {
  const { user } = route.params;
  const { colors, t, setProfileAndContacts } = useApp();
  const [saved, setSaved] = useState<EmergencyContact[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+91');
  const [email, setEmail] = useState('');
  const [relation, setRelation] = useState('');
  const [isPrimary, setIsPrimary] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [phoneContacts, setPhoneContacts] = useState<Contacts.Contact[]>([]);

  const pickPhoneContact = async () => {
    const granted = await requestSystemPermission('contacts');
    if (!granted) {
      Alert.alert(t('permissions.contactsTitle'), t('permissions.deniedHint'));
      return;
    }
    const { data } = await Contacts.getContactsAsync({
      fields: [Contacts.Fields.PhoneNumbers, Contacts.Fields.Emails],
    });
    if (!data || data.length === 0) {
      Alert.alert(t('appName'), 'No phone contacts found.');
      return;
    }
    setPhoneContacts(data);
    setPickerOpen(true);
  };

  const addContact = async () => {
    if (saved.length >= 5) {
      Alert.alert(t('appName'), t('contacts.maxReached'));
      return;
    }
    if (!name.trim()) return;
    const cleanPhone = phone.replace(/[^\d+]/g, '');
    const hasPhone = cleanPhone.length >= 8;
    const hasEmail = email.trim().length > 3;
    if (!hasPhone && !hasEmail) {
      Alert.alert(t('appName'), t('contacts.needPhoneOrEmail'));
      return;
    }

    setBusy(true);
    try {
      const created = await apiRequest<EmergencyContact>('/contacts', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          phone: hasPhone ? phone.trim() : null,
          email: hasEmail ? email.trim() : null,
          relation: relation.trim(),
          is_primary: isPrimary || saved.length === 0,
        }),
      });
      setSaved((prev) => [...prev, created]);
      setName('');
      setPhone('+91');
      setEmail('');
      setRelation('');
      setIsPrimary(false);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to save contact');
    } finally {
      setBusy(false);
    }
  };

  const finishSetup = async () => {
    await setProfileAndContacts(user, saved);
  };

  const inputStyle = [
    styles.input,
    { backgroundColor: colors.card, color: colors.text, borderColor: colors.border },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.stepHint, { color: colors.primary }]}>{t('setup.step2Hint')}</Text>
        <Text style={[styles.title, { color: colors.text }]}>{t('contacts.title', { count: saved.length })}</Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>{t('setup.atLeastOneContactHint')}</Text>

        <ActionButton
          label={t('contacts.pickFromPhone')}
          icon="people"
          backgroundColor={colors.cardAlt}
          textColor={colors.primary}
          onPress={pickPhoneContact}
          style={{ marginBottom: 14 }}
        />

        <TextInput style={inputStyle} value={name} onChangeText={setName} placeholder={t('contacts.nameLabel')} placeholderTextColor={colors.textMuted} />
        <TextInput style={inputStyle} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder={t('contacts.phoneLabel')} placeholderTextColor={colors.textMuted} />
        <TextInput style={inputStyle} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder={t('contacts.emailLabel')} placeholderTextColor={colors.textMuted} />
        <TextInput style={inputStyle} value={relation} onChangeText={setRelation} placeholder={t('contacts.relationLabel')} placeholderTextColor={colors.textMuted} />

        <TouchableOpacity onPress={() => setIsPrimary((v) => !v)} style={styles.checkRow}>
          <View style={[styles.checkBox, { borderColor: colors.primary, backgroundColor: isPrimary ? colors.primary : 'transparent' }]} />
          <Text style={{ color: colors.text, fontWeight: '600' }}>{t('contacts.setPrimary')}</Text>
        </TouchableOpacity>

        <ActionButton
          label={busy ? t('common.loading') : t('contacts.addBtn')}
          icon="person-add"
          backgroundColor={colors.primary}
          disabled={busy}
          onPress={addContact}
        />

        {saved.map((c) => (
          <View key={c.contact_id} style={[styles.item, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.itemTitle, { color: colors.text }]}>
              {c.name} {c.is_primary ? `(${t('sos.primaryBadge')})` : ''}
            </Text>
            <Text style={{ color: colors.textMuted }}>{[c.phone, c.email, c.relation].filter(Boolean).join(' • ')}</Text>
          </View>
        ))}

        <ActionButton
          label={saved.length > 0 ? t('setup.finishSetup') : t('setup.skipForNow')}
          icon="checkmark-done"
          backgroundColor={saved.length > 0 ? colors.sosRed : colors.cardAlt}
          textColor={saved.length > 0 ? '#FFFFFF' : colors.text}
          onPress={finishSetup}
          style={{ marginTop: 20, marginBottom: 28 }}
        />
      </ScrollView>
      <ContactPickerModal
        visible={pickerOpen}
        contactsList={phoneContacts}
        onClose={() => setPickerOpen(false)}
        onSelect={(picked) => {
          setName(picked.name);
          setPhone(picked.phone);
          setEmail(picked.email);
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18 },
  stepHint: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase', marginBottom: 4 },
  title: { fontSize: 24, fontWeight: '800', marginBottom: 4 },
  sub: { fontSize: 14, marginBottom: 14, lineHeight: 20 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, marginBottom: 10 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 10 },
  checkBox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2 },
  item: { borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 10 },
  itemTitle: { fontSize: 16, fontWeight: '700' },
});
