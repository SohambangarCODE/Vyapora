import { zodResolver } from '@hookform/resolvers/zod';
import { customerSchema, type CustomerForm } from '@vyapora/shared';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import type { z } from 'zod';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { useCustomer, useSaveCustomer, useSetCustomerActive } from './use-billing';

type Values = z.input<typeof customerSchema>;
const text = (v: unknown) => (v === undefined || v === null ? '' : String(v));

/** Add a customer, or edit, archive or restore one. Phone is optional and saved as 10 digits. */
export function CustomerFormScreen({ customerId }: { customerId?: string }) {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const customer = useCustomer(customerId);
  const save = useSaveCustomer();
  const setActive = useSetCustomerActive();
  const submitting = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const {
    control,
    handleSubmit,
    formState,
    reset,
    setError: setFieldError,
  } = useForm<Values, unknown, CustomerForm>({
    resolver: zodResolver(customerSchema),
    defaultValues: { name: '', phone: '', gstin: '', address: '', note: '' },
  });

  const loaded = customer.data;
  useEffect(() => {
    if (loaded)
      reset({
        name: loaded.name,
        phone: loaded.phone ?? '',
        gstin: loaded.gstin ?? '',
        address: loaded.address ?? '',
        note: loaded.note ?? '',
      });
  }, [loaded, reset]);

  if (!active) return null;
  const editing = !!customerId;
  const fieldError = (name: keyof Values, fallback: string) => {
    const e = formState.errors[name];
    if (!e) return undefined;
    return t(e.message?.startsWith('errors.') ? e.message : fallback);
  };

  const submit = (v: CustomerForm) => {
    if (submitting.current) return;
    submitting.current = true;
    setError(null);
    save.mutate(
      { businessId: active.id, customerId: customerId ?? null, values: v },
      {
        onSuccess: (id) => (editing ? router.back() : router.replace(`/m/customers/${id}`)),
        onError: (e) => {
          const key = mapRpcError(e);
          if (key === 'errors.phoneTaken' || key === 'errors.phoneInvalid')
            setFieldError('phone', { message: key });
          else if (key === 'errors.gstinInvalid') setFieldError('gstin', { message: key });
          else if (key === 'errors.invalidName') setFieldError('name', { message: key });
          else setError(key);
        },
        onSettled: () => (submitting.current = false),
      },
    );
  };

  const change = (activeNow: boolean) =>
    setActive.mutate(
      { customerId: customerId!, active: activeNow },
      { onSuccess: () => router.back(), onError: (e) => setError(mapRpcError(e)) },
    );
  const archive = () =>
    Alert.alert(t('billing.customers.archiveTitle'), t('billing.customers.archiveBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('billing.customers.archive'), style: 'destructive', onPress: () => change(false) },
    ]);

  const field = (
    name: keyof Values,
    testID: string,
    label: string,
    fallback: string,
    extra: Partial<React.ComponentProps<typeof TextField>> = {},
  ) => (
    <Controller
      control={control}
      name={name}
      render={({ field: f }) => (
        <TextField
          testID={testID}
          label={label}
          value={text(f.value)}
          onChangeText={f.onChange}
          error={fieldError(name, fallback)}
          {...extra}
        />
      )}
    />
  );

  return (
    <Screen>
      <AppText variant="title">
        {t(editing ? 'billing.customers.editTitle' : 'billing.customers.newTitle')}
      </AppText>
      {field('name', 'customer-name', t('billing.customers.name'), 'billing.customers.invalidName')}
      {field(
        'phone',
        'customer-phone',
        t('billing.customers.phone'),
        'billing.customers.invalidPhone',
        {
          keyboardType: 'phone-pad',
        },
      )}
      {field('gstin', 'customer-gstin', t('billing.customers.gstin'), 'errors.gstinInvalid', {
        autoCapitalize: 'characters',
      })}
      {field('address', 'customer-address', t('billing.customers.address'), 'billing.tooLong', {
        multiline: true,
      })}
      {field('note', 'customer-note', t('billing.customers.note'), 'billing.tooLong')}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      <Button
        testID="customer-save"
        label={t('common.save')}
        loading={save.isPending}
        onPress={() => void handleSubmit(submit)()}
      />
      {editing && loaded ? (
        loaded.active ? (
          <Button
            testID="customer-archive"
            variant="link"
            label={t('billing.customers.archive')}
            onPress={archive}
          />
        ) : (
          <Button
            testID="customer-restore"
            variant="link"
            label={t('billing.customers.restore')}
            loading={setActive.isPending}
            onPress={() => change(true)}
          />
        )
      ) : null}
    </Screen>
  );
}
