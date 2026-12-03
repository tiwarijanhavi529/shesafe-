import React from 'react';
import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { API_URL } from '../api';
import { ActionButton } from '../components/ActionButton';
import { useApp } from '../context/AppContext';

interface Props {
  onBack: () => void;
}

export const PrivacyScreen: React.FC<Props> = ({ onBack }) => {
  const { colors, t } = useApp();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <TouchableOpacity onPress={onBack} style={{ marginBottom: 10 }}>
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 16 }}>← {t('common.back')}</Text>
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>{t('privacy.title')}</Text>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.h2, { color: colors.primary }]}>{t('privacy.point1Title')}</Text>
          <Text style={[styles.p, { color: colors.text }]}>{t('privacy.point1Body')}</Text>
        </View>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.h2, { color: colors.primary }]}>{t('privacy.point2Title')}</Text>
          <Text style={[styles.p, { color: colors.text }]}>{t('privacy.point2Body')}</Text>
        </View>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.h2, { color: colors.primary }]}>{t('privacy.point3Title')}</Text>
          <Text style={[styles.p, { color: colors.text }]}>{t('privacy.point3Body')}</Text>
        </View>

        <ActionButton
          label="Open Full Privacy Policy"
          icon="document-text-outline"
          backgroundColor={colors.primary}
          onPress={() => Linking.openURL(`${API_URL}/privacy`)}
          style={{ marginTop: 10 }}
        />
        <ActionButton
          label="Open Terms of Service"
          icon="shield-outline"
          backgroundColor={colors.cardAlt}
          textColor={colors.primary}
          onPress={() => Linking.openURL(`${API_URL}/terms`)}
          style={{ marginTop: 10 }}
        />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18 },
  title: { fontSize: 24, fontWeight: '800', marginBottom: 14 },
  card: { borderWidth: 1, borderRadius: 14, padding: 16, marginBottom: 12 },
  h2: { fontSize: 17, fontWeight: '800', marginBottom: 6 },
  p: { fontSize: 15, lineHeight: 22 },
});
