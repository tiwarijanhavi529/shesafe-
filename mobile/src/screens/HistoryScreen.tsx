import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiRequest } from '../api';
import { ActionButton } from '../components/ActionButton';
import { useApp } from '../context/AppContext';
import { SosHistoryItem } from '../types';

interface Props {
  onBack: () => void;
}

export const HistoryScreen: React.FC<Props> = ({ onBack }) => {
  const { colors, t } = useApp();
  const [events, setEvents] = useState<SosHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRoute, setSelectedRoute] = useState<SosHistoryItem | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiRequest<SosHistoryItem[]>('/sos');
      setEvents(list || []);
    } catch {
      setEvents([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory().catch(() => {});
  }, [loadHistory]);

  const deleteEvent = (eventId: string) => {
    Alert.alert(t('history.deleteEvent'), 'Permanently delete this SOS event?', [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await apiRequest(`/sos/${eventId}`, { method: 'DELETE' });
            setEvents((prev) => prev.filter((e) => e.event_id !== eventId));
          } catch (err) {
            Alert.alert('Error', err instanceof Error ? err.message : 'Failed to delete');
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={styles.hdr}>
        <TouchableOpacity onPress={onBack}>
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 16 }}>← {t('common.back')}</Text>
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>{t('history.title')}</Text>
      </View>

      {loading ? <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 24 }} /> : null}

      <FlatList
        data={events}
        keyExtractor={(item) => item.event_id}
        contentContainerStyle={{ padding: 16, paddingBottom: 30 }}
        ListEmptyComponent={
          !loading ? (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={{ color: colors.textMuted, textAlign: 'center' }}>{t('history.empty')}</Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          const dur = item.duration_seconds ?? 0;
          const mins = Math.floor(dur / 60);
          const secs = dur % 60;
          return (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.dateText, { color: colors.text }]}>
                  {new Date(item.created_at).toLocaleString()}
                </Text>
                <View style={[styles.badge, { backgroundColor: item.is_test ? colors.warningAmber : item.active ? colors.sosRed : colors.safeGreen }]}>
                  <Text style={styles.badgeText}>
                    {item.is_test ? t('history.testBadge') : item.active ? t('history.activeBadge') : t('history.endedBadge')}
                  </Text>
                </View>
              </View>

              <Text style={{ color: colors.textMuted, marginTop: 4 }}>
                {t('history.duration', { min: mins, sec: secs })} • {item.trail.length} GPS pts
              </Text>

              <View style={styles.btnRow}>
                {item.trail.length > 0 ? (
                  <ActionButton
                    label={t('history.viewRoute')}
                    icon="map"
                    backgroundColor={colors.primary}
                    onPress={() => setSelectedRoute(item)}
                    style={{ flex: 1 }}
                  />
                ) : null}
                <ActionButton
                  label={t('common.delete')}
                  icon="trash"
                  backgroundColor={colors.dangerBg}
                  textColor={colors.dangerText}
                  onPress={() => deleteEvent(item.event_id)}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          );
        }}
      />

      <Modal visible={Boolean(selectedRoute)} animationType="slide" onRequestClose={() => setSelectedRoute(null)}>
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
          <View style={styles.hdr}>
            <TouchableOpacity onPress={() => setSelectedRoute(null)}>
              <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 16 }}>← {t('common.back')}</Text>
            </TouchableOpacity>
            <Text style={[styles.title, { color: colors.text }]}>{t('history.viewRoute')}</Text>
          </View>
          {selectedRoute && selectedRoute.trail.length > 0 ? (
            <MapView
              style={{ flex: 1 }}
              initialRegion={{
                latitude: selectedRoute.trail[0].lat,
                longitude: selectedRoute.trail[0].lng,
                latitudeDelta: 0.02,
                longitudeDelta: 0.02,
              }}
            >
              <Polyline
                coordinates={selectedRoute.trail.map((p) => ({ latitude: p.lat, longitude: p.lng }))}
                strokeColor="#D3202F"
                strokeWidth={4}
              />
              <Marker
                coordinate={{
                  latitude: selectedRoute.trail[0].lat,
                  longitude: selectedRoute.trail[0].lng,
                }}
                title="Start"
              />
              <Marker
                coordinate={{
                  latitude: selectedRoute.trail[selectedRoute.trail.length - 1].lat,
                  longitude: selectedRoute.trail[selectedRoute.trail.length - 1].lng,
                }}
                title="Latest"
              />
            </MapView>
          ) : null}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  hdr: { paddingHorizontal: 16, paddingVertical: 10 },
  title: { fontSize: 23, fontWeight: '800', marginTop: 6 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dateText: { fontSize: 15, fontWeight: '700', flex: 1 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
});
