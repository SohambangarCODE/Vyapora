import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { colors, radius, spacing } from '@/theme/tokens';
import { useActiveBusinessStore } from './active-business-store';
import { useActiveBusiness } from './use-active-business';
import { useMyBusinesses } from './use-my-businesses';

export function BusinessSwitcher() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const active = useActiveBusiness();
  const { data: businesses = [] } = useMyBusinesses();
  const setActive = useActiveBusinessStore((s) => s.setActiveBusinessId);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('home.switchBusiness')}
        onPress={() => setOpen(true)}
        style={styles.header}
      >
        <View style={{ flex: 1 }}>
          <AppText variant="title" numberOfLines={1}>
            {active?.name ?? ''}
          </AppText>
          {active ? (
            <AppText variant="small">
              {t(`dashboard.types.${active.type}`)} · {t(`home.role.${active.role}`)}
            </AppText>
          ) : null}
        </View>
        <Ionicons name="chevron-down" size={20} color={colors.textMuted} />
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel={t('common.cancel')} />
        <View style={styles.sheet}>
          <AppText variant="heading">{t('home.yourBusinesses')}</AppText>
          {businesses.map((b) => (
            <Pressable
              key={b.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: b.id === active?.id }}
              onPress={() => {
                setActive(b.id);
                setOpen(false);
              }}
              style={[styles.row, b.id === active?.id && styles.rowSelected]}
            >
              <AppText style={{ flex: 1 }}>{b.name}</AppText>
              <AppText variant="small">{t(`home.role.${b.role}`)}</AppText>
            </Pressable>
          ))}
          <Button
            variant="secondary"
            label={t('home.addBusiness')}
            onPress={() => {
              setOpen(false);
              router.push('/create-business');
            }}
          />
          <Button
            variant="secondary"
            label={t('home.joinBusiness')}
            onPress={() => {
              setOpen(false);
              router.push('/join');
            }}
          />
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)' },
  sheet: {
    backgroundColor: colors.surface,
    padding: spacing.xl,
    gap: spacing.md,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowSelected: { borderColor: colors.primary, borderWidth: 2 },
});
