import { formatMoney } from '@vyapora/payroll';
import { toLocalDateString } from '@vyapora/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { DateField } from '@/components/date-field';
import { Screen } from '@/components/screen';
import { colors, spacing } from '@/theme/tokens';
import { fullDate } from '@/workshop/format';
import { openWhatsApp } from '@/workshop/whatsapp';
import { AdjustSheet } from './adjust-sheet';
import { Card } from './card';
import { EnrolSheet } from './enrol-sheet';
import { monthLabel, scheduleLabel } from './format';
import { feeReminderText } from './messages';
import {
  useEndEnrollment,
  useSetStudentActive,
  useStudent,
  type Enrollment,
  type FeeDue,
} from './use-tuition';

/** One student: parent's contact, batches (add, leave), fees month by month, receipts and attendance. */
export function StudentScreen({ studentId }: { studentId: string }) {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const student = useStudent(active?.id, studentId);
  const setActive = useSetStudentActive();
  const [enrolling, setEnrolling] = useState(false);
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lang = i18n.language;

  if (!student.data) {
    return (
      <Screen>
        {student.isError ? (
          <AppText variant="error">{t(mapRpcError(student.error))}</AppText>
        ) : (
          <AppText variant="muted">{t('common.loading')}</AppText>
        )}
      </Screen>
    );
  }
  const s = student.data;
  const today = toLocalDateString(new Date());
  const open = s.enrollments.filter((e) => !e.ends_on || e.ends_on >= today);
  const past = s.enrollments.filter((e) => e.ends_on && e.ends_on < today);
  const batchName = new Map(s.enrollments.map((e) => [e.id, e.batch?.name ?? '']));
  const owed = s.dues.filter((d) => d.paid < d.amount && d.due_on <= today);

  const remind = async () => {
    setError(null);
    const ok = await openWhatsApp(
      s.guardian_phone ?? s.student_phone,
      feeReminderText(
        {
          parent: s.guardian_name,
          student: s.name,
          business: active?.name ?? '',
          amount: s.balance_due,
          periods: [...new Set(owed.map((d) => d.period))],
        },
        t,
        lang,
      ),
    );
    if (!ok) setError('tuition.student.noPhone');
  };

  return (
    <Screen onRefresh={() => void student.refetch()} refreshing={student.isRefetching}>
      <AppText variant="title">{s.name}</AppText>
      {!s.active ? <AppText style={{ color: colors.danger }}>{t('tuition.student.archivedBadge')}</AppText> : null}
      <Card>
        {s.class_label ? <AppText>{s.class_label}</AppText> : null}
        {s.guardian_name || s.guardian_phone ? (
          <AppText variant="small">
            {t('tuition.student.parentLine', {
              value: [s.guardian_name, s.guardian_phone].filter(Boolean).join(' · '),
            })}
          </AppText>
        ) : null}
        {s.student_phone ? <AppText variant="small">{s.student_phone}</AppText> : null}
        <AppText variant="small">{t('tuition.student.joined', { date: fullDate(s.joined_on, lang) })}</AppText>
        {s.note ? <AppText variant="small">{s.note}</AppText> : null}
        <AppText testID="student-balance" style={s.balance_due > 0 ? { color: colors.danger } : undefined}>
          {s.balance_due > 0
            ? t('tuition.student.owes', { amount: formatMoney(s.balance_due) })
            : t('tuition.student.noDues')}
        </AppText>
      </Card>

      {s.active ? (
        <View style={{ gap: spacing.sm }}>
          <Button
            testID="student-collect"
            label={t('tuition.student.collect')}
            onPress={() => router.push(`/m/tuition/students/${s.id}/collect`)}
          />
          {s.balance_due > 0 ? (
            <Button
              testID="student-remind"
              variant="secondary"
              label={t('tuition.dues.remind')}
              onPress={() => void remind()}
            />
          ) : null}
          <Button
            testID="student-edit"
            variant="secondary"
            label={t('tuition.student.edit')}
            onPress={() => router.push(`/m/tuition/students/${s.id}/edit`)}
          />
        </View>
      ) : null}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}

      <AppText variant="heading">{t('tuition.student.batchesTitle')}</AppText>
      {open.length === 0 ? <AppText variant="muted">{t('tuition.student.notInBatch')}</AppText> : null}
      {open.map((e) => (
        <EnrollmentRow
          key={e.id}
          e={e}
          leaving={leaving === e.id}
          onLeave={() => setLeaving(leaving === e.id ? null : e.id)}
          onDone={() => setLeaving(null)}
        />
      ))}
      {s.active && !enrolling ? (
        <Button testID="student-enrol" variant="secondary" label={t('tuition.student.addToBatch')} onPress={() => setEnrolling(true)} />
      ) : null}
      {enrolling && active ? (
        <EnrolSheet
          businessId={active.id}
          studentId={s.id}
          exclude={open.map((e) => e.batch_id)}
          onDone={() => setEnrolling(false)}
        />
      ) : null}
      {past.map((e) => (
        <AppText key={e.id} variant="small">
          {t('tuition.student.pastBatch', {
            name: e.batch?.name ?? '',
            from: fullDate(e.starts_on, lang),
            to: fullDate(e.ends_on!, lang),
          })}
        </AppText>
      ))}

      <AppText variant="heading">{t('tuition.student.feesTitle')}</AppText>
      {s.dues.length === 0 ? <AppText variant="muted">{t('tuition.student.noFees')}</AppText> : null}
      {[...s.dues].reverse().map((d) => (
        <DueRow
          key={d.id}
          d={d}
          batch={batchName.get(d.enrollment_id) ?? ''}
          today={today}
          adjusting={adjusting === d.id}
          onAdjust={() => setAdjusting(adjusting === d.id ? null : d.id)}
          onDone={() => setAdjusting(null)}
        />
      ))}

      <AppText variant="heading">{t('tuition.student.receiptsTitle')}</AppText>
      {s.receipts.length === 0 ? <AppText variant="muted">{t('tuition.student.noReceipts')}</AppText> : null}
      {s.receipts.map((r) => (
        <Card key={r.id} testID={`student-receipt-${r.id}`} onPress={() => router.push(`/m/tuition/receipts/${r.id}`)}>
          <AppText>
            {r.number} · {formatMoney(r.amount)}
          </AppText>
          <AppText variant="small">
            {[fullDate(r.paid_on, lang), t(`billing.methods.${r.method}`), r.status === 'cancelled' ? t('tuition.receipt.cancelledBadge') : null]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
        </Card>
      ))}

      <AppText variant="heading">{t('tuition.student.attendanceTitle')}</AppText>
      <AppText variant="small" testID="student-attendance">
        {s.attendance.total === 0
          ? t('tuition.student.noAttendance')
          : t('tuition.student.attendance', { present: s.attendance.present, total: s.attendance.total })}
      </AppText>

      <Button
        testID="student-archive"
        variant="link"
        label={t(s.active ? 'tuition.student.archive' : 'tuition.student.restore')}
        loading={setActive.isPending}
        onPress={() =>
          setActive.mutate(
            { studentId: s.id, active: !s.active },
            { onError: (e) => setError(mapRpcError(e)) },
          )
        }
      />
      {s.active ? <AppText variant="small">{t('tuition.student.archiveHint')}</AppText> : null}
    </Screen>
  );
}

function EnrollmentRow({
  e,
  leaving,
  onLeave,
  onDone,
}: {
  e: Enrollment;
  leaving: boolean;
  onLeave: () => void;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const end = useEndEnrollment();
  const [on, setOn] = useState(toLocalDateString(new Date()));
  const [error, setError] = useState<string | null>(null);
  const fee =
    e.fee_plan === 'free'
      ? t('tuition.plans.free')
      : e.fee_plan === 'course'
        ? t('tuition.student.courseFee', { amount: formatMoney(e.fee_amount), count: e.instalments })
        : t('tuition.student.monthlyFee', { amount: formatMoney(e.fee_amount) });
  return (
    <Card testID={`enrollment-${e.id}`}>
      <AppText>{e.batch?.name}</AppText>
      {e.batch ? <AppText variant="small">{scheduleLabel(e.batch, t)}</AppText> : null}
      <AppText variant="small">
        {[fee, t('tuition.student.since', { date: fullDate(e.starts_on, i18n.language) }), e.ends_on ? t('tuition.student.leaves', { date: fullDate(e.ends_on, i18n.language) }) : null]
          .filter(Boolean)
          .join(' · ')}
      </AppText>
      {!e.ends_on ? (
        <Button testID={`enrollment-leave-${e.id}`} variant="link" label={t('tuition.leave.button')} onPress={onLeave} />
      ) : null}
      {leaving ? (
        <View style={{ gap: spacing.sm }}>
          <DateField testID="leave-date" label={t('tuition.leave.on')} value={on} onChange={setOn} />
          <AppText variant="small">{t('tuition.leave.hint')}</AppText>
          {error ? <AppText variant="error">{t(error)}</AppText> : null}
          <Button
            testID="leave-confirm"
            label={t('tuition.leave.confirm')}
            loading={end.isPending}
            onPress={() =>
              end.mutate({ enrollmentId: e.id, on }, { onSuccess: onDone, onError: (x) => setError(mapRpcError(x)) })
            }
          />
        </View>
      ) : null}
    </Card>
  );
}

function DueRow({
  d,
  batch,
  today,
  adjusting,
  onAdjust,
  onDone,
}: {
  d: FeeDue;
  batch: string;
  today: string;
  adjusting: boolean;
  onAdjust: () => void;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const open = d.paid < d.amount;
  const late = open && d.due_on <= today;
  return (
    <View style={{ gap: spacing.xs }}>
      <Card testID={`due-${d.id}`} tone={late ? 'danger' : undefined}>
        <AppText>
          {monthLabel(d.period, lang)} · {batch} · {formatMoney(d.amount)}
        </AppText>
        <AppText variant="small" style={late ? { color: colors.danger } : undefined}>
          {open
            ? [
                t('tuition.student.dueOn', { date: fullDate(d.due_on, lang) }),
                d.paid > 0 ? t('tuition.student.paidOf', { paid: formatMoney(d.paid) }) : null,
              ]
                .filter(Boolean)
                .join(' · ')
            : t('tuition.student.paid')}
        </AppText>
        {d.adjust_reason ? <AppText variant="small">{t('tuition.student.adjusted', { reason: d.adjust_reason })}</AppText> : null}
        {open ? <Button testID={`due-adjust-${d.id}`} variant="link" label={t('tuition.student.adjust')} onPress={onAdjust} /> : null}
      </Card>
      {adjusting ? <AdjustSheet due={d} onDone={onDone} /> : null}
    </View>
  );
}
