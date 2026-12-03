import { Audio } from 'expo-av';
import React, { useEffect, useRef, useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, Vibration, View } from 'react-native';
import { useApp } from '../context/AppContext';

interface Props {
  visible: boolean;
  onCancel: () => void;
  onConfirmTrigger: () => void;
}

export const ShakeCountdownModal: React.FC<Props> = ({
  visible,
  onCancel,
  onConfirmTrigger,
}) => {
  const { colors, t } = useApp();
  const [seconds, setSeconds] = useState(5);
  const triggerRef = useRef(onConfirmTrigger);
  triggerRef.current = onConfirmTrigger;

  useEffect(() => {
    if (!visible) {
      setSeconds(5);
      return;
    }

    let soundObj: Audio.Sound | null = null;
    (async () => {
      try {
        const { sound } = await Audio.Sound.createAsync(
          require('../../assets/beep.wav')
        );
        soundObj = sound;
        await sound.playAsync();
      } catch {
        // ignore audio failure
      }
    })();

    Vibration.vibrate([0, 300, 200, 300, 200, 300]);
    const interval = setInterval(() => {
      setSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          triggerRef.current();
          return 0;
        }
        Vibration.vibrate(250);
        soundObj?.replayAsync().catch(() => {});
        return prev - 1;
      });
    }, 1000);

    return () => {
      clearInterval(interval);
      soundObj?.unloadAsync().catch(() => {});
    };
  }, [visible]);

  return (
    <Modal visible={visible} animationType="slide" transparent={false}>
      <View style={[styles.container, { backgroundColor: colors.sosRed }]}>
        <Text style={styles.title}>{t('shake.title')}</Text>
        <Text style={styles.subtitle}>{t('shake.subtitle')}</Text>
        <Text style={styles.count}>{seconds}</Text>

        <TouchableOpacity
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel={t('shake.cancelBig')}
          style={styles.cancelBtn}
        >
          <Text style={[styles.cancelText, { color: colors.sosRed }]}>
            {t('shake.cancelBig')}
          </Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 30,
    fontWeight: '900',
    textAlign: 'center',
  },
  subtitle: {
    color: '#FFE5E7',
    fontSize: 18,
    marginTop: 10,
  },
  count: {
    color: '#FFFFFF',
    fontSize: 96,
    fontWeight: '900',
    marginVertical: 28,
  },
  cancelBtn: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 20,
    paddingHorizontal: 40,
    borderRadius: 20,
    minWidth: '85%',
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 24,
    fontWeight: '900',
  },
});
