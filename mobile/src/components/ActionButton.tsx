import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleProp, StyleSheet, Text, TouchableOpacity, ViewStyle } from 'react-native';

interface Props {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  backgroundColor: string;
  textColor?: string;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  accessibilityHint?: string;
}

export const ActionButton: React.FC<Props> = ({
  label,
  icon,
  onPress,
  backgroundColor,
  textColor = '#FFFFFF',
  style,
  disabled = false,
  accessibilityHint,
}) => {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      style={[
        styles.btn,
        { backgroundColor, opacity: disabled ? 0.55 : 1 },
        style,
      ]}
    >
      <Ionicons name={icon} size={22} color={textColor} style={styles.icon} />
      <Text style={[styles.label, { color: textColor }]} maxFontSizeMultiplier={1.4}>
        {label}
      </Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  btn: {
    minHeight: 52,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    marginRight: 8,
  },
  label: {
    fontSize: 16,
    fontWeight: '700',
  },
});
