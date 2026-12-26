import { formatMoney } from '@vyapora/payroll';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { colors } from '@/theme/tokens';
import { Card } from './card';
import { useStudents, type ActiveFilter } from './use-tuition';

/** Students: search by name, class or parent's phone; current or archived; what each owes. */
export function StudentsScreen() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const [filter, setFilter] = useState<ActiveFilter>('active');
  const [search, setSearch] = useState('');
  const students = useStudents(active?.id, search, filter);
  const rows = students.data ?? [];

  return (
    <Screen onRefresh={() => void students.refetch()} refreshing={students.isRefetching}>
      <AppText variant="title">{t('tuition.student.title')}</AppText>
      <Button testID="students-add" label={t('tuition.student.add')} onPress={() => router.push('/m/tuition/students/new')} />
      <TextField testID="students-search" label={t('tuition.student.search')} value={search} onChangeText={setSearch} />
      <ChipGroup
        testID="students-filter"
        options={[
          { value: 'active', label: t('tuition.student.active') },
          { value: 'archived', label: t('tuition.student.archived') },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {students.isError ? <AppText variant="error">{t(mapRpcError(students.error))}</AppText> : null}
      {students.data && rows.length === 0 ? (
        <AppText variant="muted">{t(search.trim() ? 'tuition.student.noMatch' : 'tuition.student.empty')}</AppText>
      ) : null}
      {rows.map((s) => (
        <Card key={s.id} testID={`student-row-${s.id}`} onPress={() => router.push(`/m/tuition/students/${s.id}`)}>
          <AppText variant="heading">{s.name}</AppText>
          <AppText variant="small">
            {[s.class_label, s.batch_names.join(', ') || t('tuition.student.notInBatch')].filter(Boolean).join(' · ')}
          </AppText>
          {s.balance_due > 0 ? (
            <AppText style={{ color: colors.danger }}>{t('tuition.student.owes', { amount: formatMoney(s.balance_due) })}</AppText>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
