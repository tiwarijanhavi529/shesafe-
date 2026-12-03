import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useApp } from '../context/AppContext';

const SIZE = 230;
const STROKE = 12;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const HOLD_MS = 1500;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface Props {
  onTriggered: () => void;
  disabled?: boolean;
}

export const HoldSosButton: React.FC<Props> = ({ onTriggered, disabled = false }) => {
  const { colors, t } = useApp();
  const [holding, setHolding] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const animRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      animRef.current?.stop();
    };
  }, []);

  const handlePressIn = () => {
    if (disabled) return;
    setHolding(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    Vibration.vibrate(80);
    progress.setValue(0);

    animRef.current = Animated.timing(progress, {
      toValue: 1,
      duration: HOLD_MS,
      useNativeDriver: false,
    });
    animRef.current.start();

    timerRef.current = setTimeout(() => {
      setHolding(false);
      progress.setValue(0);
      Vibration.vibrate([0, 250, 100, 250]);
      onTriggered();
    }, HOLD_MS);
  };

  const handlePressOut = () => {
    setHolding(false);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    animRef.current?.stop();
    progress.setValue(0);
  };

  const strokeDashoffset = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [CIRCUMFERENCE, 0],
  });

  return (
    <View style={styles.container}>
      <View style={styles.ringWrap}>
        <Svg width={SIZE} height={SIZE} style={styles.svg}>
          <Circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            stroke={colors.border}
            strokeWidth={STROKE}
            fill="none"
          />
          <AnimatedCircle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            stroke={colors.sosRed}
            strokeWidth={STROKE}
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            fill="none"
            rotation="-90"
            origin={`${SIZE / 2}, ${SIZE / 2}`}
          />
        </Svg>

        <Pressable
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="SOS Emergency Button"
          accessibilityHint={t('sos.holdHint')}
          style={[
            styles.circle,
            {
              backgroundColor: holding ? colors.sosRedPressed : colors.sosRed,
              transform: [{ scale: holding ? 0.95 : 1 }],
            },
          ]}
        >
          <Text style={styles.sosText}>SOS</Text>
          <Text style={styles.subText} maxFontSizeMultiplier={1.2}>
            {holding ? t('sos.holdingHint') : '1.5s'}
          </Text>
        </Pressable>
      </View>

      <Text style={[styles.caption, { color: colors.text }]} maxFontSizeMultiplier={1.3}>
        {holding ? t('sos.holdingHint') : t('sos.holdHint')}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 10,
  },
  ringWrap: {
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  svg: {
    position: 'absolute',
  },
  circle: {
    width: SIZE - 34,
    height: SIZE - 34,
    borderRadius: (SIZE - 34) / 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
    shadowColor: '#D3202F',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
  },
  sosText: {
    color: '#FFFFFF',
    fontSize: 48,
    fontWeight: '900',
    letterSpacing: 3,
  },
  subText: {
    color: '#FFE5E7',
    fontSize: 15,
    fontWeight: '700',
    marginTop: 4,
  },
  caption: {
    marginTop: 12,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
});
