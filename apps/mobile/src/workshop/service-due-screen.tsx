import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';
import { fullDate, km } from './format';
import { carName, useMarkReminded, useServiceDue, type ServiceDue } from './use-workshop';
import { openWhatsApp } from './whatsapp';

/** Cars due for service soon or overdue: remind the customer on WhatsApp, then mark them reminded. */
export function ServiceDueScreen() {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const due = useServiceDue(active?.id);
  const mark = useMarkReminded();
  const [error, setError] = useState<string | null>(null);
  const rows = due.data ?? [];

  const remind = (d: ServiceDue) =>
    void openWhatsApp(
      d.customer_phone,
      t('workshop.messages.reminder', {
        name: d.customer_name,
        car: carName(d) || d.reg_no,
        reg: d.reg_no,
        date: fullDate(d.next_service_on, i18n.language),
        business: active?.name ?? '',
      }),
    );

  return (
    <Screen onRefresh={() => void due.refetch()} refreshing={due.isRefetching}>
      <AppText variant="title">{t('workshop.due.title')}</AppText>
      <AppText variant="small">{t('workshop.due.hint')}</AppText>
      {due.isError ? <AppText variant="error">{t(mapRpcError(due.error))}</AppText> : null}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      {due.data && rows.length === 0 ? (
        <AppText variant="muted">{t('workshop.due.empty')}</AppText>
      ) : null}
      {rows.map((d) => (
        <View key={d.id} testID={`due-row-${d.id}`} style={styles.box}>
          <AppText variant="heading">{d.reg_no}</AppText>
          {carName(d) ? <AppText>{carName(d)}</AppText> : null}
          <AppText variant="small">
            {[d.customer_name, d.customer_phone].filter(Boolean).join(' · ')}
          </AppText>
          <AppText variant="small">
            {[
              t('workshop.due.dueOn', { date: fullDate(d.next_service_on, i18n.language) }),
              d.next_service_km !== null
                ? t('workshop.vehicle.nextServiceKm', { km: km(d.next_service_km) })
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
          <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
            {d.customer_phone ? (
              <Button
                testID={`due-remind-${d.id}`}
                label={t('workshop.due.remind')}
                onPress={() => remind(d)}
              />
            ) : null}
            <Button
              testID={`due-mark-${d.id}`}
              variant="secondary"
              label={t('workshop.due.markReminded')}
              onPress={() => {
                setError(null);
                mark.mutate({ vehicleId: d.id }, { onError: (e) => setError(mapRpcError(e)) });
              }}
            />
          </View>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
