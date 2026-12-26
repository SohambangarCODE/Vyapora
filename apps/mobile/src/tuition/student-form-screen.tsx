import { studentSchema, toLocalDateString } from '@vyapora/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { DateField } from '@/components/date-field';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { useSaveStudent, useStudent } from './use-tuition';

type Errors = { name?: string; guardianPhone?: string; studentPhone?: string; form?: string };

/** Add or edit a student: name, class, parent's name and phone, joining date. */
export function StudentFormScreen({ studentId }: { studentId?: string }) {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const existing = useStudent(active?.id, studentId);
  if (studentId && !existing.data) {
    return (
      <Screen>
        {existing.isError ? <AppText variant="error">{t(mapRpcError(existing.error))}</AppText> : <AppText variant="muted">{t('common.loading')}</AppText>}
      </Screen>
    );
  }
  return <StudentForm key={existing.data?.id ?? 'new'} businessId={active?.id ?? ''} student={existing.data ?? null} />;
}

function StudentForm({ businessId, student }: { businessId: string; student: ReturnType<typeof useStudent>['data'] | null }) {
  const { t } = useTranslation();
  const save = useSaveStudent();
  const [name, setName] = useState(student?.name ?? '');
  const [classLabel, setClassLabel] = useState(student?.class_label ?? '');
  const [guardianName, setGuardianName] = useState(student?.guardian_name ?? '');
  const [guardianPhone, setGuardianPhone] = useState(student?.guardian_phone ?? '');
  const [studentPhone, setStudentPhone] = useState(student?.student_phone ?? '');
  const [joinedOn, setJoinedOn] = useState(student?.joined_on ?? toLocalDateString(new Date()));
  const [note, setNote] = useState(student?.note ?? '');
  const [errors, setErrors] = useState<Errors>({});

  const submit = () => {
    if (save.isPending) return;
    const parsed = studentSchema.safeParse({ name, classLabel, guardianName, guardianPhone, studentPhone, joinedOn, note });
    if (!parsed.success) {
      const e: Errors = {};
      for (const issue of parsed.error.issues) {
        const f = issue.path[0];
        if (f === 'name') e.name = 'tuition.student.invalidName';
        else if (f === 'guardianPhone') e.guardianPhone = 'tuition.student.invalidPhone';
        else if (f === 'studentPhone') e.studentPhone = 'tuition.student.invalidPhone';
        else e.form = 'billing.tooLong';
      }
      return setErrors(e);
    }
    setErrors({});
    save.mutate(
      { businessId, studentId: student?.id ?? null, values: parsed.data },
      {
        onSuccess: (id) => router.replace(`/m/tuition/students/${id}`),
        onError: (err) => setErrors({ form: mapRpcError(err) }),
      },
    );
  };

  return (
    <Screen>
      <AppText variant="title">{t(student ? 'tuition.student.editTitle' : 'tuition.student.newTitle')}</AppText>
      <TextField testID="student-name" label={t('tuition.student.name')} value={name} onChangeText={setName} error={errors.name ? t(errors.name) : undefined} />
      <TextField testID="student-class" label={t('tuition.student.classLabel')} value={classLabel} onChangeText={setClassLabel} />
      <TextField testID="student-guardian" label={t('tuition.student.guardianName')} value={guardianName} onChangeText={setGuardianName} />
      <TextField
        testID="student-guardian-phone"
        label={t('tuition.student.guardianPhone')}
        value={guardianPhone}
        onChangeText={setGuardianPhone}
        keyboardType="phone-pad"
        error={errors.guardianPhone ? t(errors.guardianPhone) : undefined}
      />
      <TextField
        testID="student-phone"
        label={t('tuition.student.studentPhone')}
        value={studentPhone}
        onChangeText={setStudentPhone}
        keyboardType="phone-pad"
        error={errors.studentPhone ? t(errors.studentPhone) : undefined}
      />
      <DateField testID="student-joined" label={t('tuition.student.joinedOn')} value={joinedOn} onChange={setJoinedOn} />
      <TextField testID="student-note" label={t('tuition.student.note')} value={note} onChangeText={setNote} />
      {errors.form ? <AppText variant="error">{t(errors.form)}</AppText> : null}
      <Button testID="student-save" label={t('tuition.student.save')} loading={save.isPending} onPress={submit} />
      <Button variant="link" label={t('common.cancel')} onPress={() => router.back()} />
    </Screen>
  );
}
