import { zodResolver } from '@hookform/resolvers/zod';
import { createBusinessSchema, GEOFENCE_DEFAULT_M } from '@vyapora/shared';
import { randomUUID } from 'expo-crypto';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import type { z } from 'zod';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { spacing } from '@/theme/tokens';
import { BusinessTypeCards } from './business-type-cards';
import { mapRpcError } from './map-rpc-error';
import { useCreateBusiness } from './use-create-business';

type FormIn = z.input<typeof createBusinessSchema>;
type FormOut = z.output<typeof createBusinessSchema>;
type LocationState = 'none' | 'locating' | 'set' | 'skipped';

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

export function CreateBusinessScreen() {
  const { t } = useTranslation();
  const createBusiness = useCreateBusiness();
  const submitting = useRef(false);
  // One id per visit: retries after a lost response return the same business instead of a duplicate.
  const [requestId] = useState(() => randomUUID());
  const [locationState, setLocationState] = useState<LocationState>('none');
  const { control, handleSubmit, setValue, formState } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(createBusinessSchema),
    defaultValues: { name: '', address: '', geofenceRadiusM: GEOFENCE_DEFAULT_M },
  });
  const type = useWatch({ control, name: 'type' });

  const useMyLocation = async () => {
    setLocationState('locating');
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      setLocationState('skipped');
      return;
    }
    try {
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setValue('lat', round6(pos.coords.latitude));
      setValue('lng', round6(pos.coords.longitude));
      setLocationState('set');
    } catch {
      setLocationState('skipped');
    }
  };

  const submit = (values: FormOut) => {
    // Guard against double taps before the button re-renders as disabled.
    if (submitting.current) return;
    submitting.current = true;
    createBusiness.mutate({ ...values, requestId }, {
      onSuccess: () => router.replace('/'),
      onSettled: () => {
        submitting.current = false;
      },
    });
  };

  return (
    <Screen>
      <AppText variant="title">{t('onboarding.title')}</AppText>
      <Controller
        control={control}
        name="name"
        render={({ field }) => (
          <TextField
            testID="business-name-input"
            label={t('onboarding.nameLabel')}
            placeholder={t('onboarding.namePlaceholder')}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={formState.errors.name ? t('onboarding.nameInvalid') : undefined}
          />
        )}
      />
      <View style={{ gap: spacing.sm }}>
        <AppText variant="small">{t('onboarding.typeLabel')}</AppText>
        <BusinessTypeCards value={type} onChange={(v) => setValue('type', v, { shouldValidate: true })} />
        {formState.errors.type ? <AppText variant="error">{t('onboarding.typeRequired')}</AppText> : null}
      </View>
      <Controller
        control={control}
        name="address"
        render={({ field }) => (
          <TextField
            label={t('onboarding.addressLabel')}
            value={field.value ?? ''}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            multiline
          />
        )}
      />
      <View style={{ gap: spacing.sm }}>
        <AppText variant="small">{t('onboarding.locationLabel')}</AppText>
        <Button
          testID="use-location-button"
          variant="secondary"
          label={t('onboarding.useLocation')}
          onPress={useMyLocation}
          loading={locationState === 'locating'}
        />
        {locationState === 'set' ? <AppText variant="small">{t('onboarding.locationSet')}</AppText> : null}
        {locationState === 'skipped' ? <AppText variant="small">{t('onboarding.locationSkipped')}</AppText> : null}
      </View>
      {createBusiness.error ? <AppText variant="error">{t(mapRpcError(createBusiness.error))}</AppText> : null}
      <Button
        testID="create-business-button"
        label={t('onboarding.create')}
        onPress={() => void handleSubmit(submit)()}
        loading={createBusiness.isPending}
      />
    </Screen>
  );
}
