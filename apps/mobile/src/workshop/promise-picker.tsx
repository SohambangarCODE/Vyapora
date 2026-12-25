import { toLocalDateString } from '@vyapora/shared';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { AppText } from '@/components/app-text';
import { ChipGroup } from '@/components/chip-group';
import { DateField } from '@/components/date-field';
import { spacing } from '@/theme/tokens';

export type PromiseDay = 'none' | 'today' | 'tomorrow' | 'date';
export interface PromiseValue {
  day: PromiseDay;
  /** YYYY-MM-DD when day is 'date'. */
  date: string;
  hour: string;
}

const HOURS = ['10', '12', '14', '16', '18', '20'];

export const NO_PROMISE: PromiseValue = { day: 'none', date: toLocalDateString(), hour: '18' };

/** The promised delivery as an ISO timestamp, or null when nothing was promised or the date isn't valid. */
export function promisedAt(p: PromiseValue, now = new Date()): string | null {
  if (p.day === 'none') return null;
  let y = now.getFullYear();
  let m = now.getMonth();
  let d = now.getDate() + (p.day === 'tomorrow' ? 1 : 0);
  if (p.day === 'date') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.date);
    if (!match) return null;
    [y, m, d] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  }
  return new Date(y, m, d, Number(p.hour)).toISOString();
}

/** When the car was promised: no promise, today, tomorrow or another day, at a round hour. */
export function PromisePicker({
  value,
  onChange,
  testID,
}: {
  value: PromiseValue;
  onChange: (v: PromiseValue) => void;
  testID: string;
}) {
  const { t, i18n } = useTranslation();
  const hourLabel = (h: string) =>
    new Date(2000, 0, 1, Number(h)).toLocaleTimeString(`${i18n.language}-IN`, { hour: 'numeric' });
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="small">{t('workshop.newJob.promised')}</AppText>
      <ChipGroup
        testID={`${testID}-promise`}
        options={[
          { value: 'none', label: t('workshop.newJob.noPromise') },
          { value: 'today', label: t('workshop.newJob.today') },
          { value: 'tomorrow', label: t('workshop.newJob.tomorrow') },
          { value: 'date', label: t('workshop.newJob.otherDay') },
        ]}
        value={value.day}
        onChange={(day) => onChange({ ...value, day })}
      />
      {value.day === 'date' ? (
        <DateField
          testID={`${testID}-promise-day`}
          label={t('workshop.newJob.promisedDate')}
          value={value.date}
          onChange={(date) => onChange({ ...value, date })}
          minimumDate={new Date()}
        />
      ) : null}
      {value.day !== 'none' ? (
        <ChipGroup
          testID={`${testID}-time`}
          options={HOURS.map((h) => ({ value: h, label: hourLabel(h) }))}
          value={value.hour}
          onChange={(hour) => onChange({ ...value, hour })}
        />
      ) : null}
    </View>
  );
}
