import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { colors, radius, spacing } from '@/theme/tokens';
import { formatClock } from './format';
import { useFailedPunches } from './use-punch-sync';

/** The signed-in person's punches the server refused, each with the reason and an OK to clear it. */
export function FailedPunches() {
  const { t } = useTranslation();
  const { failed, dismiss } = useFailedPunches();
  if (failed.length === 0) return null;
  return (
    <View style={{ gap: spacing.sm }}>
      {failed.map((p) => (
        <View key={p.clientUuid} style={styles.card}>
          <AppText>
            {t('clock.failed', {
              kind: t(p.kind === 'in' ? 'clock.in' : 'clock.out'),
              time: formatClock(p.deviceTime),
            })}{' '}
            {t(p.lastError ?? 'errors.generic')}
          </AppText>
          <Button
            testID={`dismiss-failed-${p.clientUuid}`}
            variant="link"
            label={t('clock.dismiss')}
            onPress={() => dismiss(p)}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: colors.surface,
  },
});
