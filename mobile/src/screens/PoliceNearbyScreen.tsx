import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiRequest } from '../api';
import { ActionButton } from '../components/ActionButton';
import { useApp } from '../context/AppContext';
import { useLocation } from '../hooks/useLocation';
import { loadCachedPlaces, saveCachedPlaces } from '../services/storage';
import { PlaceCategory, PoliceStation } from '../types';

interface Props {
  onAskLocationPermission?: () => Promise<boolean>;
}

export const PoliceNearbyScreen: React.FC<Props> = ({ onAskLocationPermission }) => {
  const { colors, t } = useApp();
  const { getBestLocation } = useLocation();
  const [category, setCategory] = useState<PlaceCategory>('police');
  const [places, setPlaces] = useState<PoliceStation[]>([]);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [usingCache, setUsingCache] = useState(false);

  const loadPlaces = useCallback(
    async (cat: PlaceCategory) => {
      setLoading(true);
      setUsingCache(false);
      try {
        if (onAskLocationPermission) {
          await onAskLocationPermission();
        }
        const gps = await getBestLocation();
        if (gps.lat != null && gps.lng != null) {
          setCoords({ lat: gps.lat, lng: gps.lng });
          const res = await apiRequest<{ results: PoliceStation[] }>(
            `/nearby/police?lat=${gps.lat}&lng=${gps.lng}&category=${cat}`
          );
          setPlaces(res.results || []);
          if (cat === 'police' && res.results?.length) {
            await saveCachedPlaces(res.results);
          }
        } else {
          const cached = await loadCachedPlaces();
          setPlaces(cached);
          setUsingCache(true);
        }
      } catch {
        const cached = await loadCachedPlaces();
        setPlaces(cached);
        setUsingCache(true);
      } finally {
        setLoading(false);
      }
    },
    [getBestLocation, onAskLocationPermission]
  );

  useEffect(() => {
    loadPlaces(category).catch(() => {});
  }, [category, loadPlaces]);

  const categories: { id: PlaceCategory; label: string }[] = [
    { id: 'police', label: t('police.policeFilter') },
    { id: 'hospital', label: t('police.hospitalFilter') },
    { id: 'pharmacy', label: t('police.pharmacyFilter') },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={styles.hdr}>
        <Text style={[styles.title, { color: colors.text }]}>{t('police.title')}</Text>
        <TouchableOpacity onPress={() => loadPlaces(category)}>
          <Text style={{ color: colors.primary, fontWeight: '700' }}>{t('police.refresh')}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.filterRow}>
        {categories.map((c) => (
          <TouchableOpacity
            key={c.id}
            onPress={() => setCategory(c.id)}
            style={[
              styles.chip,
              { backgroundColor: category === c.id ? colors.primary : colors.cardAlt },
            ]}
          >
            <Text style={{ color: category === c.id ? '#FFFFFF' : colors.text, fontWeight: '700' }}>
              {c.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {usingCache ? (
        <Text style={{ color: colors.warningAmber, fontWeight: '700', paddingHorizontal: 16, marginBottom: 6 }}>
          {t('police.cachedNotice')}
        </Text>
      ) : null}

      {coords ? (
        <MapView
          style={styles.map}
          region={{
            latitude: coords.lat,
            longitude: coords.lng,
            latitudeDelta: 0.05,
            longitudeDelta: 0.05,
          }}
          showsUserLocation
        >
          {places.map((p, idx) => (
            <Marker
              key={`${p.name}-${idx}`}
              coordinate={{ latitude: p.lat, longitude: p.lng }}
              title={p.name}
              description={p.phone || t('sos.noPhoneListed')}
            />
          ))}
        </MapView>
      ) : null}

      {loading ? <ActivityIndicator size="large" color={colors.primary} style={{ margin: 16 }} /> : null}

      <FlatList
        data={places}
        keyExtractor={(item, idx) => `${item.name}-${idx}`}
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        ListEmptyComponent={
          !loading ? (
            <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={{ color: colors.textMuted, textAlign: 'center', marginBottom: 10 }}>
                {t('police.empty')}
              </Text>
              <ActionButton
                label={t('common.call112')}
                icon="call"
                backgroundColor={colors.sosRed}
                onPress={() => Linking.openURL('tel:112')}
              />
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.placeName, { color: colors.text }]}>{item.name}</Text>
            <Text style={{ color: colors.primary, fontWeight: '700', marginTop: 2 }}>
              {t('police.awayKm', { km: item.distance_km })}
            </Text>
            <Text style={{ color: colors.textMuted, marginTop: 4 }}>
              {item.phone ? item.phone : t('sos.noPhoneListed')}
            </Text>
            {item.opening_hours ? (
              <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }}>
                {item.opening_hours}
              </Text>
            ) : null}

            <View style={styles.btnRow}>
              <ActionButton
                label={t('sos.callBtn')}
                icon="call"
                backgroundColor={colors.primary}
                onPress={() => Linking.openURL(`tel:${item.phone || '112'}`)}
                style={{ flex: 1 }}
              />
              <ActionButton
                label={t('sos.navigateBtn')}
                icon="navigate"
                backgroundColor={colors.cardAlt}
                textColor={colors.primary}
                onPress={() =>
                  Linking.openURL(
                    `https://www.google.com/maps/dir/?api=1&destination=${item.lat},${item.lng}`
                  )
                }
                style={{ flex: 1 }}
              />
            </View>
          </View>
        )}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  hdr: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  title: { fontSize: 22, fontWeight: '800' },
  filterRow: { flexDirection: 'row', paddingHorizontal: 16, gap: 8, marginBottom: 10 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20 },
  map: { height: 200, marginHorizontal: 16, borderRadius: 14, overflow: 'hidden', marginBottom: 8 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 10 },
  emptyCard: { borderWidth: 1, borderRadius: 14, padding: 18 },
  placeName: { fontSize: 17, fontWeight: '800' },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
});
