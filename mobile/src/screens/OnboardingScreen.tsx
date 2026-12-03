import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton } from '../components/ActionButton';
import { useApp } from '../context/AppContext';

const SLIDES = [
  { icon: 'alert-circle' as const, titleKey: 'onboarding.slide1Title', descKey: 'onboarding.slide1Desc' },
  { icon: 'phone-portrait-outline' as const, titleKey: 'onboarding.slide2Title', descKey: 'onboarding.slide2Desc' },
  { icon: 'time-outline' as const, titleKey: 'onboarding.slide3Title', descKey: 'onboarding.slide3Desc' },
];

export const OnboardingScreen: React.FC = () => {
  const { colors, t, settings, updateSettings } = useApp();
  const [index, setIndex] = useState(0);
  const slide = SLIDES[index];

  const finish = () => {
    updateSettings({ onboardingDone: true });
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={() => updateSettings({ language: settings.language === 'en' ? 'hi' : 'en' })}
          style={[styles.langBtn, { backgroundColor: colors.cardAlt }]}
        >
          <Text style={{ color: colors.primary, fontWeight: '700' }}>
            {settings.language === 'en' ? 'हिंदी' : 'English'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={finish} accessibilityRole="button" accessibilityLabel={t('common.skip')}>
          <Text style={[styles.skip, { color: colors.primary }]}>{t('common.skip')}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.center}>
        <View style={[styles.iconCircle, { backgroundColor: colors.cardAlt }]}>
          <Ionicons name={slide.icon} size={76} color={index === 0 ? colors.sosRed : colors.primary} />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>{t(slide.titleKey)}</Text>
        <Text style={[styles.desc, { color: colors.textMuted }]}>{t(slide.descKey)}</Text>

        <View style={styles.dots}>
          {SLIDES.map((_, i) => (
            <View
              key={i}
              style={[
                styles.dot,
                { backgroundColor: i === index ? colors.primary : colors.border, width: i === index ? 24 : 8 },
              ]}
            />
          ))}
        </View>
      </View>

      <View style={styles.footer}>
        {index < SLIDES.length - 1 ? (
          <ActionButton
            label={t('common.next')}
            icon="arrow-forward"
            backgroundColor={colors.primary}
            onPress={() => setIndex((i) => i + 1)}
          />
        ) : (
          <ActionButton
            label={t('onboarding.getStarted')}
            icon="shield-checkmark"
            backgroundColor={colors.sosRed}
            onPress={finish}
          />
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  langBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20 },
  skip: { fontSize: 16, fontWeight: '700', padding: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  iconCircle: {
    width: 148,
    height: 148,
    borderRadius: 74,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
  },
  title: { fontSize: 26, fontWeight: '800', textAlign: 'center', marginBottom: 12 },
  desc: { fontSize: 16, lineHeight: 24, textAlign: 'center' },
  dots: { flexDirection: 'row', gap: 8, marginTop: 28 },
  dot: { height: 8, borderRadius: 4 },
  footer: { paddingBottom: 12 },
});
