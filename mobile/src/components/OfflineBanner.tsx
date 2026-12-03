import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useApp } from '../context/AppContext';

export const OfflineBanner: React.FC = () => {
  const { isOffline, queuedCount, isSyncing, colors, t } = useApp();
  if (!isOffline && queuedCount === 0 && !isSyncing) return null;

  return (
    <View style={[styles.bar, { backgroundColor: colors.warningAmber }]}>
      <Ionicons name="cloud-offline-outline" size={18} color="#FFFFFF" />
      <Text style={styles.text} maxFontSizeMultiplier={1.2}>
        {t('common.offlineBanner')}
        {queuedCount > 0 ? ` (${queuedCount})` : ''}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    gap: 8,
  },
  text: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
