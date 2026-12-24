import { zodResolver } from '@hookform/resolvers/zod';
import {
  billingSettingsSchema,
  financialYear,
  formatInvoiceNo,
  toLocalDateString,
  type BillingSettingsForm,
} from '@vyapora/shared';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Switch, View } from 'react-native';
import type { z } from 'zod';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { colors, spacing } from '@/theme/tokens';
import {
  useBillingSettings,
  useHasInvoicesInYear,
  useSaveBillingSettings,
  useSetNextInvoiceNumber,
} from './use-billing';

type Values = z.input<typeof billingSettingsSchema>;
const EMPTY: Values = {
  name: '',
  address: '',
  gstin: '',
  chargeGst: false,
  upiId: '',
  invoicePhone: '',
  invoiceFooter: '',
};
const text = (v: unknown) => (v === undefined || v === null ? '' : String(v));

/** Owner only: business name and address, GSTIN and whether to charge GST, UPI ID, invoice extras, first number. */
export function BillingSettingsScreen() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const isOwner = active?.role === 'owner';
  const settings = useBillingSettings(isOwner ? active?.id : null);
  const save = useSaveBillingSettings();
  const submitting = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const {
    control,
    handleSubmit,
    formState,
    reset,
    setValue,
    setError: setFieldError,
  } = useForm<Values, unknown, BillingSettingsForm>({
    resolver: zodResolver(billingSettingsSchema),
    defaultValues: EMPTY,
  });
  const gstin = useWatch({ control, name: 'gstin' });
  const hasGstin = text(gstin).trim() !== '';

  const loaded = settings.data;
  useEffect(() => {
    if (loaded)
      reset({
        name: loaded.name,
        address: loaded.address ?? '',
        gstin: loaded.gstin ?? '',
        chargeGst: loaded.chargeGst,
        upiId: loaded.upiId ?? '',
        invoicePhone: loaded.invoicePhone ?? '',
        invoiceFooter: loaded.invoiceFooter ?? '',
      });
  }, [loaded, reset]);
  // GST can only be charged with a GSTIN: clearing it turns charging off.
  useEffect(() => {
    if (!hasGstin) setValue('chargeGst', false);
  }, [hasGstin, setValue]);

  if (!active) return null;
  if (!isOwner) {
    return (
      <Screen>
        <AppText variant="title">{t('billing.settings.title')}</AppText>
        <AppText testID="settings-owner-only" variant="muted">
          {t('billing.settings.ownerOnly')}
        </AppText>
      </Screen>
    );
  }

  const fieldError = (name: keyof Values, fallback: string) => {
    const e = formState.errors[name];
    if (!e) return undefined;
    return t(e.message?.startsWith('errors.') ? e.message : fallback);
  };

  const submit = (v: BillingSettingsForm) => {
    if (submitting.current) return;
    submitting.current = true;
    setError(null);
    setSaved(false);
    save.mutate(
      { businessId: active.id, values: v },
      {
        onSuccess: () => setSaved(true),
        onError: (e) => {
          const key = mapRpcError(e);
          if (key === 'errors.gstinInvalid') setFieldError('gstin', { message: key });
          else if (key === 'errors.upiIdInvalid') setFieldError('upiId', { message: key });
          else if (key === 'errors.gstNeedsGstin') setFieldError('chargeGst', { message: key });
          else if (key === 'errors.invalidName') setFieldError('name', { message: key });
          else setError(key);
        },
        onSettled: () => (submitting.current = false),
      },
    );
  };

  const field = (
    name: Exclude<keyof Values, 'chargeGst'>,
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
          onChangeText={(v) => {
            setSaved(false);
            f.onChange(v);
          }}
          error={fieldError(name, fallback)}
          {...extra}
        />
      )}
    />
  );

  return (
    <Screen>
      <AppText variant="title">{t('billing.settings.title')}</AppText>
      {settings.isError ? (
        <AppText variant="error">{t(mapRpcError(settings.error))}</AppText>
      ) : null}
      {field('name', 'settings-name', t('billing.settings.name'), 'billing.settings.invalidName')}
      {field('address', 'settings-address', t('billing.settings.address'), 'billing.tooLong', {
        multiline: true,
      })}
      {field('gstin', 'settings-gstin', t('billing.settings.gstin'), 'errors.gstinInvalid', {
        autoCapitalize: 'characters',
      })}
      <Controller
        control={control}
        name="chargeGst"
        render={({ field: f }) => (
          <View style={{ gap: spacing.xs }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <AppText style={{ flex: 1 }}>{t('billing.settings.chargeGst')}</AppText>
              <Switch
                testID="settings-charge-gst"
                accessibilityLabel={t('billing.settings.chargeGst')}
                value={!!f.value && hasGstin}
                disabled={!hasGstin}
                onValueChange={(v) => {
                  setSaved(false);
                  f.onChange(v);
                }}
                trackColor={{ true: colors.primary }}
              />
            </View>
            <AppText variant="small">
              {t(hasGstin ? 'billing.settings.chargeGstHint' : 'billing.settings.needsGstin')}
            </AppText>
            {fieldError('chargeGst', 'errors.gstNeedsGstin') ? (
              <AppText variant="error">{fieldError('chargeGst', 'errors.gstNeedsGstin')}</AppText>
            ) : null}
          </View>
        )}
      />
      {field('upiId', 'settings-upi', t('billing.settings.upiId'), 'errors.upiIdInvalid', {
        autoCapitalize: 'none',
        keyboardType: 'email-address',
      })}
      <AppText variant="small">{t('billing.settings.upiHint')}</AppText>
      {field(
        'invoicePhone',
        'settings-phone',
        t('billing.settings.invoicePhone'),
        'billing.tooLong',
        {
          keyboardType: 'phone-pad',
        },
      )}
      {field(
        'invoiceFooter',
        'settings-footer',
        t('billing.settings.invoiceFooter'),
        'billing.tooLong',
        {
          multiline: true,
        },
      )}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      {saved ? (
        <AppText testID="settings-saved" variant="muted">
          {t('billing.settings.saved')}
        </AppText>
      ) : null}
      <Button
        testID="settings-save"
        label={t('common.save')}
        loading={save.isPending}
        onPress={() => void handleSubmit(submit)()}
      />
      <NextInvoiceNumber businessId={active.id} />
    </Screen>
  );
}

/** Where this year's numbering starts; only before the year's first invoice. */
function NextInvoiceNumber({ businessId }: { businessId: string }) {
  const { t } = useTranslation();
  const fy = financialYear(toLocalDateString());
  const hasInvoices = useHasInvoicesInYear(businessId, fy);
  const setNext = useSetNextInvoiceNumber();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (hasInvoices.data !== false) return null;
  const n = /^[0-9]{1,6}$/.test(value.trim()) ? Number(value.trim()) : NaN;
  const valid = Number.isInteger(n) && n >= 1 && n <= 999999;

  const submit = () => {
    setSaved(false);
    if (!valid) return setError('billing.settings.invalidNumber');
    setError(null);
    setNext.mutate(
      { businessId, next: n },
      { onSuccess: () => setSaved(true), onError: (e) => setError(mapRpcError(e)) },
    );
  };

  return (
    <View style={{ gap: spacing.sm, marginTop: spacing.lg }}>
      <AppText variant="heading">{t('billing.settings.nextTitle')}</AppText>
      <AppText variant="small">{t('billing.settings.nextHint')}</AppText>
      <TextField
        testID="settings-next-number"
        label={t('billing.settings.nextNumber')}
        value={value}
        onChangeText={(v) => {
          setSaved(false);
          setValue(v);
        }}
        keyboardType="number-pad"
        error={error ? t(error) : undefined}
      />
      {valid ? (
        <AppText testID="settings-next-preview" variant="muted">
          {t('billing.settings.nextPreview', { no: formatInvoiceNo(fy, n) })}
        </AppText>
      ) : null}
      {saved ? <AppText variant="muted">{t('billing.settings.saved')}</AppText> : null}
      <Button
        testID="settings-next-save"
        variant="secondary"
        label={t('billing.settings.nextSave')}
        loading={setNext.isPending}
        onPress={submit}
      />
    </View>
  );
}
