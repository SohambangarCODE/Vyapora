import { ADVANCE_PAID_VIA, toLocalDateString, type AdvancePaidVia } from '@vyapora/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { DateField } from '@/components/date-field';
import { colors, radius, spacing } from '@/theme/tokens';

/** When and how a salary was paid. */
export function MarkPaidSheet({
  name,
  saving,
  error,
  onSave,
  onCancel,
}: {
  name: string;
  saving: boolean;
  error: string | null;
  onSave: (paidOn: string, paidVia: AdvancePaidVia) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [paidOn, setPaidOn] = useState(toLocalDateString());
  const [paidVia, setPaidVia] = useState<AdvancePaidVia>('cash');
  return (
    <Modal transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <AppText variant="heading">
            {t('payroll.markPaid')} · {name}
          </AppText>
          <DateField
            testID="paid-date"
            label={t('advances.date')}
            value={paidOn}
            onChange={setPaidOn}
          />
          <ChipGroup
            testID="paid-via"
            options={ADVANCE_PAID_VIA.map((v) => ({ value: v, label: t(`payroll.paidVia.${v}`) }))}
            value={paidVia}
            onChange={setPaidVia}
          />
          {error ? <AppText variant="error">{error}</AppText> : null}
          <Button
            testID="save-paid"
            label={t('common.save')}
            loading={saving}
            onPress={() => onSave(paidOn, paidVia)}
          />
          <Button variant="link" label={t('common.cancel')} onPress={onCancel} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheet: {
    gap: spacing.md,
    padding: spacing.xl,
    borderRadius: radius.md,
    backgroundColor: colors.background,
  },
});
