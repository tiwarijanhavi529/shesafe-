import * as Contacts from 'expo-contacts';
import React, { useMemo, useState } from 'react';
import { FlatList, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';

export interface PickedContact {
  name: string;
  phone: string;
  email: string;
}

interface Props {
  visible: boolean;
  contactsList: Contacts.Contact[];
  onSelect: (picked: PickedContact) => void;
  onClose: () => void;
}

export const ContactPickerModal: React.FC<Props> = ({
  visible,
  contactsList,
  onSelect,
  onClose,
}) => {
  const { colors, t } = useApp();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return contactsList
      .filter((c) => (c.phoneNumbers && c.phoneNumbers.length > 0) || (c.emails && c.emails.length > 0))
      .filter((c) => {
        if (!q) return true;
        const nameMatch = (c.name || '').toLowerCase().includes(q);
        const phoneMatch = c.phoneNumbers?.some((p) => (p.number || '').includes(q));
        return nameMatch || Boolean(phoneMatch);
      })
      .slice(0, 100);
  }, [contactsList, query]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <View style={styles.hdr}>
          <TouchableOpacity onPress={onClose}>
            <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 16 }}>← {t('common.back')}</Text>
          </TouchableOpacity>
          <Text style={[styles.title, { color: colors.text }]}>{t('contacts.pickFromPhone')}</Text>
        </View>

        <TextInput
          style={[styles.search, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]}
          value={query}
          onChangeText={setQuery}
          placeholder="Search name or number..."
          placeholderTextColor={colors.textMuted}
        />

        <FlatList
          data={filtered}
          keyExtractor={(item, idx) => item.id || `${item.name}-${idx}`}
          contentContainerStyle={{ padding: 16 }}
          ListEmptyComponent={
            <Text style={{ color: colors.textMuted, textAlign: 'center', marginTop: 20 }}>
              No matching contacts found.
            </Text>
          }
          renderItem={({ item }) => {
            const phone = item.phoneNumbers?.[0]?.number || '';
            const email = item.emails?.[0]?.email || '';
            return (
              <TouchableOpacity
                onPress={() => {
                  onSelect({ name: item.name || '', phone: phone || '+91', email });
                  setQuery('');
                  onClose();
                }}
                style={[styles.row, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <Text style={[styles.name, { color: colors.text }]}>{item.name || 'Unnamed'}</Text>
                <Text style={{ color: colors.textMuted, marginTop: 2 }}>
                  {[phone, email].filter(Boolean).join(' • ')}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  hdr: { paddingHorizontal: 16, paddingVertical: 10 },
  title: { fontSize: 21, fontWeight: '800', marginTop: 6 },
  search: { marginHorizontal: 16, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15 },
  row: { borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 8 },
  name: { fontSize: 16, fontWeight: '700' },
});
