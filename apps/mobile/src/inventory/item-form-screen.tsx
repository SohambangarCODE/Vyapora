import { zodResolver } from '@hookform/resolvers/zod';
import {
  DECIMAL_UNITS,
  GST_RATES,
  STOCK_UNITS,
  itemGstSchema,
  type ItemGstFormInput as ItemFormInput,
  type ItemGstFormValues as ItemFormValues,
} from '@vyapora/shared';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Alert, View } from 'react-native';
import { useBillingSettings } from '@/billing/use-billing';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { spacing } from '@/theme/tokens';
import { CategoryPicker } from './category-picker';
import { useHasMovements, useItem, useSaveItem, useSetItemActive } from './use-inventory';

const EMPTY: ItemFormValues = {
  name: '',
  categoryId: undefined,
  unit: 'pcs',
  sku: '',
  costPrice: '',
  salePrice: '',
  reorderLevel: '',
  openingQty: '',
  gstRate: '0',
  hsn: '',
};
const text = (v: unknown) => (v === undefined || v === null ? '' : String(v));

/** Add an item (with optional opening stock) or edit one (unit locked once it has stock history). */
export function ItemFormScreen({ itemId }: { itemId?: string }) {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const item = useItem(itemId);
  const moved = useHasMovements(itemId);
  const save = useSaveItem();
  const setActive = useSetItemActive();
  const billing = useBillingSettings(active?.id);
  const submitting = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState,
    reset,
    setError: setFieldError,
  } = useForm<ItemFormValues, unknown, ItemFormInput>({
    resolver: zodResolver(itemGstSchema),
    defaultValues: EMPTY,
  });
  const unit = useWatch({ control, name: 'unit' });

  const loaded = item.data;
  useEffect(() => {
    if (loaded)
      reset({
        name: loaded.name,
        categoryId: loaded.category_id ?? undefined,
        unit: loaded.unit,
        sku: loaded.sku ?? '',
        costPrice: text(loaded.cost_price),
        salePrice: text(loaded.sale_price),
        reorderLevel: text(loaded.reorder_level),
        openingQty: '',
        gstRate: String(loaded.gst_rate),
        hsn: loaded.hsn ?? '',
      });
  }, [loaded, reset]);

  if (!active) return null;
  const editing = !!itemId;
  const unitLocked = editing && moved.data === true;
  const qtyKeyboard = DECIMAL_UNITS.includes(unit) ? 'decimal-pad' : 'number-pad';
  const fieldError = (name: keyof ItemFormValues, fallback: string) => {
    const e = formState.errors[name];
    if (!e) return undefined;
    return t(e.message?.startsWith('errors.') ? e.message : fallback);
  };

  const submit = (v: ItemFormInput) => {
    if (submitting.current) return;
    submitting.current = true;
    setError(null);
    save.mutate(
      { businessId: active.id, itemId: itemId ?? null, values: v },
      {
        onSuccess: (id) => (editing ? router.back() : router.replace(`/m/inventory/items/${id}`)),
        onError: (e) => {
          const key = mapRpcError(e);
          if (key === 'errors.itemNameTaken') setFieldError('name', { message: key });
          else if (key === 'errors.skuTaken') setFieldError('sku', { message: key });
          else if (key === 'errors.hsnInvalid') setFieldError('hsn', { message: key });
          else setError(key);
        },
        onSettled: () => (submitting.current = false),
      },
    );
  };

  const archive = () =>
    Alert.alert(t('inventory.archiveTitle'), t('inventory.archiveBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('inventory.archive'),
        style: 'destructive',
        onPress: () =>
          setActive.mutate(
            { itemId: itemId!, active: false },
            { onSuccess: () => router.back(), onError: (e) => setError(mapRpcError(e)) },
          ),
      },
    ]);
  const restore = () =>
    setActive.mutate(
      { itemId: itemId!, active: true },
      { onSuccess: () => router.back(), onError: (e) => setError(mapRpcError(e)) },
    );

  return (
    <Screen>
      <AppText variant="title">{t(editing ? 'inventory.editTitle' : 'inventory.newTitle')}</AppText>
      <Controller
        control={control}
        name="name"
        render={({ field }) => (
          <TextField
            testID="item-name"
            label={t('inventory.name')}
            value={text(field.value)}
            onChangeText={field.onChange}
            error={fieldError('name', 'inventory.invalidName')}
          />
        )}
      />
      <View style={{ gap: spacing.sm }}>
        <AppText variant="small">{t('inventory.unit')}</AppText>
        {unitLocked ? (
          <AppText testID="item-unit-locked">
            {t(`inventory.units.${unit}`)} · {t('inventory.unitLocked')}
          </AppText>
        ) : (
          <Controller
            control={control}
            name="unit"
            render={({ field }) => (
              <ChipGroup
                testID="item-unit"
                options={STOCK_UNITS.map((u) => ({ value: u, label: t(`inventory.units.${u}`) }))}
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
        )}
      </View>
      <Controller
        control={control}
        name="categoryId"
        render={({ field }) => (
          <CategoryPicker
            businessId={active.id}
            value={field.value as string | undefined}
            onChange={field.onChange}
          />
        )}
      />
      <Controller
        control={control}
        name="sku"
        render={({ field }) => (
          <TextField
            testID="item-sku"
            label={t('inventory.sku')}
            value={text(field.value)}
            onChangeText={field.onChange}
            autoCapitalize="characters"
            error={fieldError('sku', 'inventory.invalidSku')}
          />
        )}
      />
      <Controller
        control={control}
        name="costPrice"
        render={({ field }) => (
          <TextField
            testID="item-cost"
            label={t('inventory.costPrice')}
            value={text(field.value)}
            onChangeText={field.onChange}
            keyboardType="decimal-pad"
            error={fieldError('costPrice', 'inventory.invalidAmount')}
          />
        )}
      />
      <Controller
        control={control}
        name="salePrice"
        render={({ field }) => (
          <TextField
            testID="item-sale"
            label={t('inventory.salePrice')}
            value={text(field.value)}
            onChangeText={field.onChange}
            keyboardType="decimal-pad"
            error={fieldError('salePrice', 'inventory.invalidAmount')}
          />
        )}
      />
      <Controller
        control={control}
        name="reorderLevel"
        render={({ field }) => (
          <TextField
            testID="item-reorder"
            label={t('inventory.reorderLevel')}
            value={text(field.value)}
            onChangeText={field.onChange}
            keyboardType={qtyKeyboard}
            error={fieldError('reorderLevel', 'inventory.invalidQty')}
          />
        )}
      />
      <AppText variant="small">{t('inventory.reorderHint')}</AppText>
      {billing.data?.chargeGst ? (
        <>
          <View style={{ gap: spacing.sm }}>
            <AppText variant="small">{t('billing.gstRate')}</AppText>
            <Controller
              control={control}
              name="gstRate"
              render={({ field }) => (
                <ChipGroup
                  testID="item-gst"
                  options={GST_RATES.map((r) => ({ value: String(r), label: `${r}%` }))}
                  value={text(field.value)}
                  onChange={field.onChange}
                />
              )}
            />
          </View>
          <Controller
            control={control}
            name="hsn"
            render={({ field }) => (
              <TextField
                testID="item-hsn"
                label={t('billing.hsn')}
                value={text(field.value)}
                onChangeText={field.onChange}
                keyboardType="number-pad"
                error={fieldError('hsn', 'errors.hsnInvalid')}
              />
            )}
          />
        </>
      ) : null}
      {!editing ? (
        <Controller
          control={control}
          name="openingQty"
          render={({ field }) => (
            <TextField
              testID="item-opening"
              label={t('inventory.openingQty')}
              value={text(field.value)}
              onChangeText={field.onChange}
              keyboardType={qtyKeyboard}
              error={fieldError('openingQty', 'inventory.invalidQty')}
            />
          )}
        />
      ) : null}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      <Button
        testID="item-save"
        label={t('common.save')}
        loading={save.isPending}
        onPress={() => void handleSubmit(submit)()}
      />
      {editing && loaded ? (
        loaded.active ? (
          <Button
            testID="item-archive"
            variant="link"
            label={t('inventory.archive')}
            onPress={archive}
          />
        ) : (
          <Button
            testID="item-restore"
            variant="link"
            label={t('inventory.restore')}
            onPress={restore}
          />
        )
      ) : null}
    </Screen>
  );
}
