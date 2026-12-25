import { formatMoney } from '@vyapora/payroll';
import { customerSchema } from '@vyapora/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { useCustomers, useSaveCustomer } from './use-billing';

export interface PickedCustomer {
  id: string;
  name: string;
}

/** Who the invoice is for: a customer (search, or add one here) or, unless `allowWalkIn` is false, a walk-in. */
export function CustomerPicker({
  businessId,
  value,
  onChange,
  allowWalkIn = true,
  label,
  error,
}: {
  businessId: string;
  value: PickedCustomer | null;
  onChange: (c: PickedCustomer | null) => void;
  allowWalkIn?: boolean;
  label?: string;
  error?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState('');
  const customers = useCustomers(open ? businessId : null, 'all', search);

  const choose = (c: PickedCustomer | null) => {
    onChange(c);
    setOpen(false);
    setAdding(false);
    setSearch('');
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="small">{label ?? t('billing.invoices.customer')}</AppText>
      <Pressable
        testID="invoice-customer"
        accessibilityRole="button"
        onPress={() => setOpen((o) => !o)}
        style={styles.field}
      >
        <AppText style={{ flex: 1 }}>
          {value
            ? value.name
            : allowWalkIn
              ? t('billing.invoices.walkIn')
              : t('workshop.vehicle.pickOwner')}
        </AppText>
        <AppText variant="small">{t('billing.invoices.change')}</AppText>
      </Pressable>
      {error ? <AppText variant="error">{error}</AppText> : null}
      {open ? (
        <View style={styles.box}>
          {adding ? (
            <NewCustomer
              businessId={businessId}
              onSaved={choose}
              onCancel={() => setAdding(false)}
            />
          ) : (
            <>
              <TextField
                testID="pick-customer-search"
                label={t('billing.customers.search')}
                value={search}
                onChangeText={setSearch}
                autoCorrect={false}
              />
              <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
                {allowWalkIn ? (
                  <Button
                    testID="pick-walk-in"
                    variant="secondary"
                    label={t('billing.invoices.walkIn')}
                    onPress={() => choose(null)}
                  />
                ) : null}
                <Button
                  testID="pick-customer-new"
                  variant="secondary"
                  label={t('billing.customers.add')}
                  onPress={() => setAdding(true)}
                />
              </View>
              {customers.isError ? (
                <AppText variant="error">{t(mapRpcError(customers.error))}</AppText>
              ) : null}
              {customers.data && customers.data.length === 0 ? (
                <AppText variant="muted">{t('billing.customers.noMatch')}</AppText>
              ) : null}
              {(customers.data ?? []).map((c) => (
                <Pressable
                  key={c.id}
                  testID={`pick-customer-${c.id}`}
                  accessibilityRole="button"
                  onPress={() => choose({ id: c.id, name: c.name })}
                  style={styles.pick}
                >
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <AppText style={{ flex: 1 }}>{c.name}</AppText>
                    {c.due > 0 ? (
                      <AppText variant="small" style={{ color: colors.danger }}>
                        {formatMoney(c.due)}
                      </AppText>
                    ) : null}
                  </View>
                  {c.phone ? <AppText variant="small">{c.phone}</AppText> : null}
                </Pressable>
              ))}
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

/** A quick add: name and optional phone; the full form is on the customer's page. */
function NewCustomer({
  businessId,
  onSaved,
  onCancel,
}: {
  businessId: string;
  onSaved: (c: PickedCustomer) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const save = useSaveCustomer();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<{ name?: string; phone?: string; form?: string }>({});

  const submit = () => {
    const parsed = customerSchema.safeParse({ name, phone });
    if (!parsed.success) {
      const e: typeof errors = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'name') e.name = 'billing.customers.invalidName';
        if (issue.path[0] === 'phone') e.phone = 'billing.customers.invalidPhone';
      }
      return setErrors(e);
    }
    setErrors({});
    save.mutate(
      { businessId, customerId: null, values: parsed.data },
      {
        onSuccess: (id) => onSaved({ id, name: parsed.data.name }),
        onError: (err) => {
          const key = mapRpcError(err);
          setErrors(
            key === 'errors.phoneTaken' || key === 'errors.phoneInvalid'
              ? { phone: key }
              : { form: key },
          );
        },
      },
    );
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="heading">{t('billing.customers.newTitle')}</AppText>
      <TextField
        testID="new-customer-name"
        label={t('billing.customers.name')}
        value={name}
        onChangeText={setName}
        error={errors.name ? t(errors.name) : undefined}
      />
      <TextField
        testID="new-customer-phone"
        label={t('billing.customers.phone')}
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        error={errors.phone ? t(errors.phone) : undefined}
      />
      {errors.form ? <AppText variant="error">{t(errors.form)}</AppText> : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button
          testID="new-customer-save"
          label={t('common.save')}
          loading={save.isPending}
          onPress={submit}
        />
        <Button variant="link" label={t('common.cancel')} onPress={onCancel} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  box: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pick: { paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
});
