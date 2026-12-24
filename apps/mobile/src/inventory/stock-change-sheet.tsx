import { zodResolver } from '@hookform/resolvers/zod';
import {
  DECIMAL_UNITS,
  OUT_KINDS,
  countSchema,
  formatQty,
  stockInSchema,
  stockOutSchema,
  type CountFormInput,
  type CountFormValues,
  type StockInFormInput,
  type StockInFormValues,
  type StockOutFormInput,
  type StockOutFormValues,
} from '@vyapora/shared';
import { useRef, useState } from 'react';
import {
  Controller,
  useForm,
  useWatch,
  type Control,
  type FieldValues,
  type Path,
} from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { signedQty } from './format';
import { useCountStock, useStockIn, useStockOut, useSuppliers, type Item } from './use-inventory';

export type StockChangeMode = 'in' | 'out' | 'count';
const NONE = 'none';
const text = (v: unknown) => (v === undefined || v === null ? '' : String(v));

/** Stock in, stock out or count for one item. Stock changes need a connection; the error says so. */
export function StockChangeSheet({
  mode,
  item,
  onDone,
}: {
  mode: StockChangeMode;
  item: Item;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const onError = (e: unknown) => setError(mapRpcError(e as { message?: string }));
  const keyboard = DECIMAL_UNITS.includes(item.unit) ? 'decimal-pad' : 'number-pad';
  const props = { item, keyboard, onDone, onError, clearError: () => setError(null) } as const;
  return (
    <View style={styles.sheet}>
      <AppText variant="heading">{t(`inventory.change.${mode}`)}</AppText>
      {mode === 'in' ? (
        <StockInForm {...props} />
      ) : mode === 'out' ? (
        <StockOutForm {...props} />
      ) : (
        <CountForm {...props} />
      )}
      {error === 'errors.network' ? (
        <AppText testID="offline-error" variant="error">
          {t('inventory.needsConnection')}
        </AppText>
      ) : error ? (
        <AppText testID="stock-error" variant="error">
          {t(error)}
        </AppText>
      ) : null}
      <Button testID="stock-cancel" variant="link" label={t('common.cancel')} onPress={onDone} />
    </View>
  );
}

interface FormProps {
  item: Item;
  keyboard: 'decimal-pad' | 'number-pad';
  onDone: () => void;
  onError: (e: unknown) => void;
  clearError: () => void;
}

function Field<T extends FieldValues>({
  control,
  name,
  testID,
  label,
  keyboard,
  error,
}: {
  control: Control<T>;
  name: Path<T>;
  testID: string;
  label: string;
  keyboard?: 'decimal-pad' | 'number-pad';
  error?: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <TextField
          testID={testID}
          label={label}
          value={text(field.value)}
          onChangeText={field.onChange}
          keyboardType={keyboard}
          error={error}
        />
      )}
    />
  );
}

function useOnce() {
  const busy = useRef(false);
  return (run: (release: () => void) => void) => {
    if (busy.current) return;
    busy.current = true;
    run(() => (busy.current = false));
  };
}

function StockInForm({ item, keyboard, onDone, onError, clearError }: FormProps) {
  const { t } = useTranslation();
  const suppliers = useSuppliers(item.business_id);
  const stockIn = useStockIn();
  const once = useOnce();
  const { control, handleSubmit, formState } = useForm<
    StockInFormValues,
    unknown,
    StockInFormInput
  >({
    resolver: zodResolver(stockInSchema),
    defaultValues: { qty: '', unitCost: '', supplierId: undefined, note: '' },
  });
  const submit = (v: StockInFormInput) =>
    once((release) => {
      clearError();
      stockIn.mutate({ itemId: item.id, ...v }, { onSuccess: onDone, onError, onSettled: release });
    });
  const list = suppliers.data ?? [];
  return (
    <>
      <Field
        control={control}
        name="qty"
        testID="stock-qty"
        label={t('inventory.qty')}
        keyboard={keyboard}
        error={formState.errors.qty ? t('inventory.invalidQty') : undefined}
      />
      <Field
        control={control}
        name="unitCost"
        testID="stock-cost"
        label={t('inventory.unitCost')}
        keyboard="decimal-pad"
        error={formState.errors.unitCost ? t('inventory.invalidAmount') : undefined}
      />
      {list.length > 0 ? (
        <View style={{ gap: spacing.sm }}>
          <AppText variant="small">{t('inventory.supplier')}</AppText>
          <Controller
            control={control}
            name="supplierId"
            render={({ field }) => (
              <ChipGroup
                testID="stock-supplier"
                options={[
                  { value: NONE, label: t('inventory.noSupplier') },
                  ...list.map((s) => ({ value: s.id, label: s.name })),
                ]}
                value={(field.value as string | undefined) ?? NONE}
                onChange={(v) => field.onChange(v === NONE ? undefined : v)}
              />
            )}
          />
        </View>
      ) : null}
      <Field control={control} name="note" testID="stock-note" label={t('inventory.note')} />
      <Button
        testID="stock-save"
        label={t('common.save')}
        loading={stockIn.isPending}
        onPress={() => void handleSubmit(submit)()}
      />
    </>
  );
}

function StockOutForm({ item, keyboard, onDone, onError, clearError }: FormProps) {
  const { t } = useTranslation();
  const stockOut = useStockOut();
  const once = useOnce();
  const { control, handleSubmit, formState } = useForm<
    StockOutFormValues,
    unknown,
    StockOutFormInput
  >({
    resolver: zodResolver(stockOutSchema),
    defaultValues: { qty: '', kind: 'used', note: '' },
  });
  const submit = (v: StockOutFormInput) =>
    once((release) => {
      clearError();
      stockOut.mutate(
        { itemId: item.id, ...v },
        { onSuccess: onDone, onError, onSettled: release },
      );
    });
  return (
    <>
      <Field
        control={control}
        name="qty"
        testID="stock-qty"
        label={t('inventory.qty')}
        keyboard={keyboard}
        error={formState.errors.qty ? t('inventory.invalidQty') : undefined}
      />
      <Controller
        control={control}
        name="kind"
        render={({ field }) => (
          <ChipGroup
            testID="stock-kind"
            options={OUT_KINDS.map((k) => ({ value: k, label: t(`inventory.kinds.${k}`) }))}
            value={field.value}
            onChange={field.onChange}
          />
        )}
      />
      <Field
        control={control}
        name="note"
        testID="stock-note"
        label={t('inventory.note')}
        error={formState.errors.note ? t('inventory.noteRequired') : undefined}
      />
      <Button
        testID="stock-save"
        label={t('common.save')}
        loading={stockOut.isPending}
        onPress={() => void handleSubmit(submit)()}
      />
    </>
  );
}

function CountForm({ item, keyboard, onDone, onError, clearError }: FormProps) {
  const { t } = useTranslation();
  const count = useCountStock();
  const once = useOnce();
  const { control, handleSubmit, formState } = useForm<CountFormValues, unknown, CountFormInput>({
    resolver: zodResolver(countSchema),
    defaultValues: { counted: '', note: '' },
  });
  const counted = useWatch({ control, name: 'counted' });
  const n = Number(counted);
  const diff =
    text(counted).trim() !== '' && Number.isFinite(n)
      ? Math.round((n - item.stock_qty) * 1000) / 1000
      : null;
  const submit = (v: CountFormInput) =>
    once((release) => {
      clearError();
      count.mutate({ itemId: item.id, ...v }, { onSuccess: onDone, onError, onSettled: release });
    });
  return (
    <>
      <AppText variant="small">
        {t('inventory.countNow', {
          qty: `${formatQty(item.stock_qty)} ${t(`inventory.units.${item.unit}`)}`,
        })}
      </AppText>
      <Field
        control={control}
        name="counted"
        testID="stock-counted"
        label={t('inventory.counted')}
        keyboard={keyboard}
        error={formState.errors.counted ? t('inventory.invalidCount') : undefined}
      />
      {diff !== null ? (
        <AppText testID="count-diff" variant="heading">
          {diff === 0
            ? t('inventory.countMatches')
            : `${signedQty(diff)} ${t(`inventory.units.${item.unit}`)}`}
        </AppText>
      ) : null}
      <Field
        control={control}
        name="note"
        testID="stock-note"
        label={t('inventory.note')}
        error={formState.errors.note ? t('inventory.noteRequired') : undefined}
      />
      <Button
        testID="stock-save"
        label={t('common.save')}
        loading={count.isPending}
        onPress={() => void handleSubmit(submit)()}
      />
    </>
  );
}

const styles = StyleSheet.create({
  sheet: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
