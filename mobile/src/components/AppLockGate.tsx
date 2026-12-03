import { Ionicons } from '@expo/vector-icons';
import * as LocalAuthentication from 'expo-local-authentication';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { ActionButton } from './ActionButton';

interface Props {
  children: React.ReactNode;
}

export const AppLockGate: React.FC<Props> = ({ children }) => {
  const { settings, colors, t } = useApp();
  const [unlocked, setUnlocked] = useState(!settings.appLockEnabled);
  const [pinInput, setPinInput] = useState('');
  const [error, setError] = useState('');

  const tryBiometric = useCallback(async () => {
    try {
      const hasHw = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (hasHw && enrolled) {
        const res = await LocalAuthentication.authenticateAsync({
          promptMessage: t('settings.lockedTitle'),
          fallbackLabel: 'PIN',
        });
        if (res.success) {
          setUnlocked(true);
          return;
        }
      } else if (!settings.appLockPin) {
        // Neither biometrics nor PIN is configured; avoid locking the user out
        setUnlocked(true);
      }
    } catch {
      // fall back to PIN
    }
  }, [t, settings.appLockPin]);

  useEffect(() => {
    if (!settings.appLockEnabled) {
      setUnlocked(true);
    } else if (!unlocked) {
      tryBiometric().catch(() => {});
    }
  }, [settings.appLockEnabled, unlocked, tryBiometric]);

  if (!settings.appLockEnabled || unlocked) {
    return <>{children}</>;
  }

  const verifyPin = () => {
    if (!settings.appLockPin || pinInput === settings.appLockPin) {
      setUnlocked(true);
      setError('');
    } else {
      setError('Incorrect PIN');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Ionicons name="lock-closed" size={54} color={colors.primary} />
      <Text style={[styles.title, { color: colors.text }]}>{t('settings.lockedTitle')}</Text>
      {settings.appLockPin ? (
        <View style={styles.pinWrap}>
          <TextInput
            value={pinInput}
            onChangeText={setPinInput}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            placeholder="PIN"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
          />
          {error ? <Text style={[styles.err, { color: colors.sosRed }]}>{error}</Text> : null}
          <ActionButton
            label={t('common.ok')}
            icon="checkmark-outline"
            backgroundColor={colors.primary}
            onPress={verifyPin}
          />
        </View>
      ) : null}
      <ActionButton
        label={t('settings.unlockBtn')}
        icon="finger-print"
        backgroundColor={colors.cardAlt}
        textColor={colors.primary}
        onPress={tryBiometric}
        style={{ marginTop: 12 }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: 12,
    marginBottom: 18,
  },
  pinWrap: {
    width: '100%',
    maxWidth: 280,
    gap: 10,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    fontSize: 18,
    textAlign: 'center',
    letterSpacing: 6,
  },
  err: {
    textAlign: 'center',
    fontWeight: '600',
  },
});
