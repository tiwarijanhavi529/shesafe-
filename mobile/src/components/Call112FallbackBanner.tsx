import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useApp } from '../context/AppContext';

interface Props {
  message: string;
}

export const Call112FallbackBanner: React.FC<Props> = ({ message }) => {
  const { colors, t } = useApp();
  return (
    <View style={[styles.box, { backgroundColor: colors.dangerBg, borderColor: colors.sosRed }]}>
      <Text style={[styles.msg, { color: colors.dangerText }]}>{message}</Text>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('common.call112')}
        onPress={() => Linking.openURL('tel:112')}
        style={[styles.btn, { backgroundColor: colors.sosRed }]}
      >
        <Ionicons name="call" size={18} color="#FFFFFF" />
        <Text style={styles.btnText}>{t('common.call112')}</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    borderWidth: 1.5,
    borderRadius: 12,
    padding: 12,
    marginVertical: 8,
  },
  msg: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    borderRadius: 10,
    gap: 8,
  },
  btnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
  },
});
