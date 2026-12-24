import { zodResolver } from '@hookform/resolvers/zod';
import { supplierSchema, type SupplierFormInput, type SupplierFormValues } from '@vyapora/shared';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { useSaveSupplier, useSupplier } from './use-inventory';

const text = (v: unknown) => (v === undefined || v === null ? '' : String(v));

/** Add a supplier, or edit one. GSTIN is optional and saved in capitals. */
export function SupplierFormScreen({ supplierId }: { supplierId?: string }) {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const supplier = useSupplier(supplierId);
  const save = useSaveSupplier();
  const submitting = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const {
    control,
    handleSubmit,
    formState,
    reset,
    setError: setFieldError,
  } = useForm<SupplierFormValues, unknown, SupplierFormInput>({
    resolver: zodResolver(supplierSchema),
    defaultValues: { name: '', phone: '', gstin: '', note: '' },
  });

  const loaded = supplier.data;
  useEffect(() => {
    if (loaded)
      reset({
        name: loaded.name,
        phone: loaded.phone ?? '',
        gstin: loaded.gstin ?? '',
        note: loaded.note ?? '',
      });
  }, [loaded, reset]);

  if (!active) return null;
  const editing = !!supplierId;
  const fieldError = (name: keyof SupplierFormValues, fallback: string) => {
    const e = formState.errors[name];
    if (!e) return undefined;
    return t(e.message?.startsWith('errors.') ? e.message : fallback);
  };

  const submit = (v: SupplierFormInput) => {
    if (submitting.current) return;
    submitting.current = true;
    setError(null);
    save.mutate(
      { businessId: active.id, supplierId: supplierId ?? null, values: v },
      {
        onSuccess: (id) =>
          editing ? router.back() : router.replace(`/m/inventory/suppliers/${id}`),
        onError: (e) => {
          const key = mapRpcError(e);
          if (key === 'errors.supplierNameTaken') setFieldError('name', { message: key });
          else if (key === 'errors.gstinInvalid') setFieldError('gstin', { message: key });
          else setError(key);
        },
        onSettled: () => (submitting.current = false),
      },
    );
  };

  const field = (
    name: keyof SupplierFormValues,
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
        {t(editing ? 'inventory.suppliers.editTitle' : 'inventory.suppliers.newTitle')}
      </AppText>
      {field('name', 'supplier-name', t('inventory.name'), 'inventory.invalidName')}
      {field(
        'phone',
        'supplier-phone',
        t('inventory.suppliers.phone'),
        'inventory.suppliers.invalidPhone',
        {
          keyboardType: 'phone-pad',
        },
      )}
      {field('gstin', 'supplier-gstin', t('inventory.suppliers.gstin'), 'errors.gstinInvalid', {
        autoCapitalize: 'characters',
      })}
      {field('note', 'supplier-note', t('inventory.note'), 'inventory.suppliers.invalidNote')}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      <Button
        testID="supplier-save"
        label={t('common.save')}
        loading={save.isPending}
        onPress={() => void handleSubmit(submit)()}
      />
    </Screen>
  );
}
