import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { openAppSystemSettings, PermissionKind } from '../services/permissions';
import { ActionButton } from './ActionButton';

interface Props {
  visible: boolean;
  kind: PermissionKind | null;
  deniedMode: boolean;
  onConfirm: () => void;
  onDismiss: () => void;
}

const TITLE_KEYS: Record<PermissionKind, string> = {
  location: 'permissions.locationTitle',
  backgroundLocation: 'permissions.bgLocationTitle',
  sms: 'permissions.smsTitle',
  phone: 'permissions.phoneTitle',
  notifications: 'permissions.notificationsTitle',
  microphone: 'permissions.micTitle',
  contacts: 'permissions.contactsTitle',
};

const DESC_KEYS: Record<PermissionKind, string> = {
  location: 'permissions.locationDesc',
  backgroundLocation: 'permissions.bgLocationDesc',
  sms: 'permissions.smsDesc',
  phone: 'permissions.phoneDesc',
  notifications: 'permissions.notificationsDesc',
  microphone: 'permissions.micDesc',
  contacts: 'permissions.contactsDesc',
};

export const PermissionModal: React.FC<Props> = ({
  visible,
  kind,
  deniedMode,
  onConfirm,
  onDismiss,
}) => {
  const { colors, t } = useApp();
  if (!kind) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="shield-checkmark" size={44} color={colors.primary} style={styles.icon} />
          <Text style={[styles.title, { color: colors.text }]}>{t(TITLE_KEYS[kind])}</Text>
          <Text style={[styles.desc, { color: colors.textMuted }]}>
            {deniedMode ? t('permissions.deniedHint') : t(DESC_KEYS[kind])}
          </Text>
          {deniedMode ? (
            <ActionButton
              label={t('common.openSettings')}
              icon="settings-outline"
              backgroundColor={colors.primary}
              onPress={() => {
                openAppSystemSettings();
                onDismiss();
              }}
              style={styles.btn}
            />
          ) : (
            <ActionButton
              label={t('permissions.allowBtn')}
              icon="checkmark-circle-outline"
              backgroundColor={colors.primary}
              onPress={onConfirm}
              style={styles.btn}
            />
          )}
          <ActionButton
            label={t('common.skip')}
            icon="close-outline"
            backgroundColor={colors.cardAlt}
            textColor={colors.text}
            onPress={onDismiss}
            style={styles.btn}
          />
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 18,
    padding: 22,
    borderWidth: 1,
  },
  icon: {
    alignSelf: 'center',
    marginBottom: 10,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
  },
  desc: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 18,
  },
  btn: {
    marginTop: 8,
  },
});
