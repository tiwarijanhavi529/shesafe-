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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const ContactsScreen: React.FC = () => {
  const { colors, t, contacts, refreshFromServer } = useApp();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+91');
  const [email, setEmail] = useState('');
  const [relation, setRelation] = useState('');
  const [isPrimary, setIsPrimary] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [phoneContacts, setPhoneContacts] = useState<Contacts.Contact[]>([]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setPhone('+91');
    setEmail('');
    setRelation('');
    setIsPrimary(false);
  };

  const pickFromPhone = async () => {
    const ok = await requestSystemPermission('contacts');
    if (!ok) {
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

  const saveContact = async () => {
    if (!editingId && contacts.length >= 5) {
      Alert.alert(t('appName'), t('contacts.maxReached'));
      return;
    }
    if (!name.trim()) return;
    const rawPhone = phone.trim();
    const cleanPhone = rawPhone.replace(/[^\d+]/g, '');
    const phoneLeftBlank = !rawPhone || rawPhone === '+91' || rawPhone === '+';
    const hasPhone = !phoneLeftBlank && cleanPhone.replace(/\D/g, '').length >= 10;
    if (!phoneLeftBlank && !hasPhone) {
      Alert.alert(t('appName'), t('setup.phoneRequired'));
      return;
    }
    const hasEmail = email.trim().length > 0;
    if (!hasPhone && !hasEmail) {
      Alert.alert(t('appName'), t('contacts.needPhoneOrEmail'));
      return;
    }
    if (hasEmail && !EMAIL_RE.test(email.trim())) {
      Alert.alert(t('appName'), t('contacts.invalidEmail'));
      return;
    }

    setBusy(true);
    try {
      const body = {
        name: name.trim(),
        phone: hasPhone ? phone.trim() : null,
        email: hasEmail ? email.trim() : null,
        relation: relation.trim(),
        is_primary: isPrimary,
      };
      if (editingId) {
        await apiRequest<EmergencyContact>(`/contacts/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
      } else {
        await apiRequest<EmergencyContact>('/contacts', {
          method: 'POST',
          body: JSON.stringify(body),
        });
      }
      resetForm();
      await refreshFromServer();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to save contact');
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (c: EmergencyContact) => {
    setEditingId(c.contact_id);
    setName(c.name);
    setPhone(c.phone || '+91');
    setEmail(c.email || '');
    setRelation(c.relation || '');
    setIsPrimary(c.is_primary);
  };

  const deleteContact = (c: EmergencyContact) => {
    Alert.alert(t('common.delete'), t('contacts.deleteConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await apiRequest(`/contacts/${c.contact_id}`, { method: 'DELETE' });
            await refreshFromServer();
          } catch (err) {
            Alert.alert('Error', err instanceof Error ? err.message : 'Delete failed');
          }
        },
      },
    ]);
  };

  const inputStyle = [
    styles.input,
    { backgroundColor: colors.card, color: colors.text, borderColor: colors.border },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: colors.text }]}>{t('contacts.title', { count: contacts.length })}</Text>

        {contacts.length === 0 ? (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={{ color: colors.textMuted }}>{t('contacts.empty')}</Text>
          </View>
        ) : (
          contacts.map((c) => (
            <View key={c.contact_id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={[styles.cName, { color: colors.text }]}>{c.name}</Text>
                {c.is_primary ? (
                  <View style={[styles.badge, { backgroundColor: colors.sosRed }]}>
                    <Text style={styles.badgeText}>{t('sos.primaryBadge')}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={{ color: colors.textMuted, marginTop: 4 }}>
                {[c.phone, c.email, c.relation].filter(Boolean).join(' • ')}
              </Text>
              <View style={styles.rowBtns}>
                <TouchableOpacity onPress={() => startEdit(c)} style={[styles.smBtn, { backgroundColor: colors.cardAlt }]}>
                  <Text style={{ color: colors.primary, fontWeight: '700' }}>{t('common.edit')}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => deleteContact(c)} style={[styles.smBtn, { backgroundColor: colors.dangerBg }]}>
                  <Text style={{ color: colors.dangerText, fontWeight: '700' }}>{t('common.delete')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, marginTop: 12 }]}>
          <ActionButton
            label={t('contacts.pickFromPhone')}
            icon="people"
            backgroundColor={colors.cardAlt}
            textColor={colors.primary}
            onPress={pickFromPhone}
            style={{ marginBottom: 12 }}
          />
          <TextInput style={inputStyle} value={name} onChangeText={setName} placeholder={t('contacts.nameLabel')} placeholderTextColor={colors.textMuted} />
          <TextInput style={inputStyle} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder={t('contacts.phoneLabel')} placeholderTextColor={colors.textMuted} />
          <TextInput style={inputStyle} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder={t('contacts.emailLabel')} placeholderTextColor={colors.textMuted} />
          <TextInput style={inputStyle} value={relation} onChangeText={setRelation} placeholder={t('contacts.relationLabel')} placeholderTextColor={colors.textMuted} />

          <TouchableOpacity onPress={() => setIsPrimary((v) => !v)} style={styles.checkRow}>
            <View style={[styles.box, { borderColor: colors.primary, backgroundColor: isPrimary ? colors.primary : 'transparent' }]} />
            <Text style={{ color: colors.text, fontWeight: '600' }}>{t('contacts.setPrimary')}</Text>
          </TouchableOpacity>

          <ActionButton
            label={busy ? t('common.loading') : editingId ? t('common.save') : t('contacts.addBtn')}
            icon="save"
            backgroundColor={colors.primary}
            disabled={busy}
            onPress={saveContact}
          />
          {editingId ? (
            <ActionButton
              label={t('common.cancel')}
              icon="close"
              backgroundColor={colors.cardAlt}
              textColor={colors.text}
              onPress={resetForm}
              style={{ marginTop: 8 }}
            />
          ) : null}
        </View>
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
  scroll: { padding: 16, paddingBottom: 32 },
  title: { fontSize: 24, fontWeight: '800', marginBottom: 12 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 10 },
  cName: { fontSize: 17, fontWeight: '800' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  rowBtns: { flexDirection: 'row', gap: 10, marginTop: 10 },
  smBtn: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, marginBottom: 10 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2 },
});
