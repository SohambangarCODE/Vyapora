import { formatMoney } from '@vyapora/payroll';
import {
  invoiceTotals,
  isOverdue,
  lineTotals,
  toLocalDateString,
  type TaxOptions,
} from '@vyapora/shared';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { ReasonBox } from '@/billing/payment-sheet';
import { useBillingSettings } from '@/billing/use-billing';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { useStaffList } from '@/staff/use-staff';
import { colors, radius, spacing } from '@/theme/tokens';
import { ApprovalSheet } from './approval-sheet';
import { dateTime, km } from './format';
import { STATUS_COLOR } from './job-board-screen';
import { JobLineSheet, type LineDraft } from './job-line-sheet';
import { JobPhotos } from './job-photos';
import { MechanicChips } from './mechanic-chips';
import { NO_PROMISE, PromisePicker, promisedAt, type PromiseValue } from './promise-picker';
import {
  carName,
  useCancelJob,
  useJob,
  useRemoveJobLine,
  useSetJobStatus,
  useUpdateJob,
  type JobDetail,
  type JobLine,
} from './use-workshop';

type Panel = 'none' | 'line' | 'approve' | 'details' | 'cancel';
const qtyText = (n: number) => String(Number(n.toFixed(3)));

function promiseOf(iso: string | null): PromiseValue {
  if (!iso) return NO_PROMISE;
  const d = new Date(iso);
  return { day: 'date', date: toLocalDateString(d), hour: String(d.getHours()) };
}

/**
 * One job card: the check-in record written at the counter (read-only), parts and labour with which
 * lines the customer has agreed to, the work status, photos, and — once delivered — the bill.
 */
export function JobScreen({
  jobId,
  footer,
}: {
  jobId: string;
  footer?: (job: JobDetail) => ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const job = useJob(jobId);
  const settings = useBillingSettings(active?.id);
  const setStatus = useSetJobStatus();
  const removeLine = useRemoveJobLine();
  const cancel = useCancelJob();
  const [panel, setPanel] = useState<Panel>('none');
  const [draft, setDraft] = useState<LineDraft | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!active) return <Screen>{null}</Screen>;
  if (job.isError) {
    return (
      <Screen onRefresh={() => void job.refetch()} refreshing={job.isRefetching}>
        <AppText variant="error">{t(mapRpcError(job.error))}</AppText>
      </Screen>
    );
  }
  if (job.data === null) {
    return (
      <Screen>
        <AppText variant="muted">{t('workshop.job.notFound')}</AppText>
      </Screen>
    );
  }
  if (!job.data || !settings.data) return <Screen>{null}</Screen>;

  const j = job.data;
  const closed = j.status === 'delivered' || j.status === 'cancelled';
  const tax: TaxOptions = {
    chargeGst: settings.data.chargeGst,
    pricesIncludeGst: j.prices_include_gst,
  };
  const asInput = (l: JobLine) => ({
    qty: l.qty,
    rate: l.rate,
    discount: l.discount,
    gstRate: l.gst_rate,
  });
  const totals = invoiceTotals(j.lines.map(asInput), tax);
  const pending = j.lines.filter((l) => !l.approval_id);
  const pendingTotal = pending.reduce((s, l) => s + lineTotals(asInput(l), tax).total, 0);
  const late = isOverdue(j.promised_at, j.status, new Date());
  const fail = (e: Error) => setError(mapRpcError(e));
  const close = () => {
    setPanel('none');
    setDraft(null);
  };
  const openLine = (d: LineDraft) => {
    setError(null);
    setDraft(d);
    setPanel('line');
  };

  return (
    <Screen onRefresh={() => void job.refetch()} refreshing={job.isRefetching}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <AppText variant="title" style={{ flex: 1 }}>
          {j.number}
        </AppText>
        <AppText variant="small" style={{ color: STATUS_COLOR[j.status], fontWeight: '700' }}>
          {t(`workshop.status.${j.status}`)}
        </AppText>
      </View>

      <View testID="job-vehicle" style={styles.box}>
        <AppText variant="heading">{[j.reg_no, carName(j)].filter(Boolean).join(' · ')}</AppText>
        <AppText>{[j.customer_name, j.customer_phone].filter(Boolean).join(' · ')}</AppText>
        {j.rework_number ? (
          <AppText variant="small" style={{ color: colors.warning, fontWeight: '700' }}>
            {t('workshop.job.reworkOf', { number: j.rework_number })}
          </AppText>
        ) : null}
      </View>

      <View testID="job-checkin" style={styles.box}>
        <AppText variant="heading">{t('workshop.job.checkIn')}</AppText>
        <AppText>
          {[
            t('workshop.job.odometer', { km: km(j.odometer_km) }),
            t('workshop.job.fuel', { level: t(`workshop.fuelLevels.${j.fuel_level}`) }),
          ].join(' · ')}
        </AppText>
        <AppText variant="small">{t('workshop.job.complaint')}</AppText>
        <AppText>{j.complaint}</AppText>
        {j.condition_note ? (
          <>
            <AppText variant="small">{t('workshop.job.condition')}</AppText>
            <AppText>{j.condition_note}</AppText>
          </>
        ) : null}
        {j.belongings ? (
          <>
            <AppText variant="small">{t('workshop.job.belongings')}</AppText>
            <AppText>{j.belongings}</AppText>
          </>
        ) : null}
        <AppText variant="small">{dateTime(j.created_at, i18n.language)}</AppText>
      </View>

      {closed ? (
        <View testID="job-closed" style={styles.box}>
          {j.status === 'delivered' ? (
            <>
              <AppText variant="heading">
                {t('workshop.job.delivered', {
                  when: dateTime(j.delivered_at ?? j.created_at, i18n.language),
                })}
              </AppText>
              {j.parts_returned ? <AppText>{t('workshop.job.partsReturned')}</AppText> : null}
              {j.invoice_id ? (
                <Button
                  testID="job-open-invoice"
                  variant="secondary"
                  label={t('workshop.job.openInvoice')}
                  onPress={() => router.push(`/m/invoices/${j.invoice_id}`)}
                />
              ) : null}
            </>
          ) : (
            <>
              <AppText variant="heading" style={{ color: colors.danger }}>
                {t('workshop.job.cancelled')}
              </AppText>
              {j.cancel_reason ? <AppText>{j.cancel_reason}</AppText> : null}
            </>
          )}
        </View>
      ) : (
        <View style={{ gap: spacing.xs }}>
          <AppText variant="small">{t('workshop.job.status')}</AppText>
          <ChipGroup
            testID="job-status"
            options={(['open', 'in_progress', 'ready'] as const).map((s) => ({
              value: s,
              label: t(`workshop.status.${s}`),
            }))}
            value={j.status as 'open' | 'in_progress' | 'ready'}
            onChange={(status) => {
              if (status === j.status || setStatus.isPending) return;
              setError(null);
              setStatus.mutate({ jobId, status }, { onError: fail });
            }}
          />
        </View>
      )}

      <View style={styles.box}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <AppText variant="heading" style={{ flex: 1 }}>
            {t('workshop.job.details')}
          </AppText>
          {!closed && panel !== 'details' ? (
            <Button
              testID="job-edit-details"
              variant="link"
              label={t('workshop.job.editDetails')}
              onPress={() => setPanel('details')}
            />
          ) : null}
        </View>
        {panel === 'details' ? (
          <DetailsForm job={j} businessId={active.id} onDone={close} />
        ) : (
          <>
            <AppText style={late ? { color: colors.danger, fontWeight: '700' } : undefined}>
              {j.promised_at
                ? t('workshop.job.promised', { when: dateTime(j.promised_at, i18n.language) })
                : t('workshop.job.notPromised')}
            </AppText>
            <AppText>
              {t('workshop.job.mechanics', {
                names: j.mechanic_names.length
                  ? j.mechanic_names.join(', ')
                  : t('workshop.board.noMechanic'),
              })}
            </AppText>
            {j.note ? <AppText variant="small">{j.note}</AppText> : null}
          </>
        )}
      </View>

      <AppText variant="heading">{t('workshop.job.estimate')}</AppText>
      {j.lines.length === 0 ? <AppText variant="muted">{t('workshop.job.noLines')}</AppText> : null}
      {j.lines.map((l) => {
        const lineTotal = lineTotals(asInput(l), tax).total;
        return (
          <View key={l.id} testID={`job-line-${l.id}`} style={styles.line}>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <AppText style={{ flex: 1 }}>{l.description}</AppText>
              <AppText>{formatMoney(lineTotal)}</AppText>
            </View>
            <AppText variant="small">
              {[
                t(l.kind === 'part' ? 'workshop.job.part' : 'workshop.job.labour'),
                `${qtyText(l.qty)} × ${formatMoney(l.rate)}`,
                l.discount > 0 ? `− ${formatMoney(l.discount)}` : null,
                tax.chargeGst && l.gst_rate > 0 ? `GST ${l.gst_rate}%` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <AppText
                testID={`job-line-state-${l.id}`}
                variant="small"
                style={{
                  flex: 1,
                  fontWeight: '700',
                  color: l.approval_id ? colors.success : colors.warning,
                }}
              >
                {t(l.approval_id ? 'workshop.job.approved' : 'workshop.job.needsOk')}
              </AppText>
              {!closed && !l.approval_id ? (
                <Button
                  testID={`job-line-edit-${l.id}`}
                  variant="link"
                  label={t('workshop.job.edit')}
                  onPress={() => openLine({ mode: 'edit', line: l })}
                />
              ) : null}
              {!closed ? (
                <Button
                  testID={`job-line-remove-${l.id}`}
                  variant="link"
                  label={t('workshop.job.remove')}
                  onPress={() => {
                    setError(null);
                    removeLine.mutate({ lineId: l.id }, { onError: fail });
                  }}
                />
              ) : null}
            </View>
          </View>
        );
      })}
      {j.lines.length > 0 ? (
        <View style={{ gap: spacing.xs }}>
          {tax.chargeGst ? (
            <AppText variant="small" style={{ textAlign: 'right' }}>
              {`CGST ${formatMoney(totals.cgst)} · SGST ${formatMoney(totals.sgst)}`}
            </AppText>
          ) : null}
          <AppText testID="job-total" variant="heading" style={{ textAlign: 'right' }}>
            {t('workshop.job.total', { amount: formatMoney(totals.grandTotal) })}
          </AppText>
        </View>
      ) : null}
      {!closed && pending.length > 0 ? (
        <View style={[styles.box, { borderColor: colors.warning }]}>
          <AppText testID="job-pending" style={{ fontWeight: '700' }}>
            {t('workshop.job.waitingOk', { amount: formatMoney(pendingTotal) })}
          </AppText>
          {panel === 'approve' ? (
            <ApprovalSheet
              jobId={jobId}
              amount={pendingTotal}
              customerName={j.customer_name}
              onDone={close}
            />
          ) : (
            <Button
              testID="job-approve"
              label={t('workshop.job.approve')}
              onPress={() => {
                setError(null);
                setPanel('approve');
              }}
            />
          )}
        </View>
      ) : null}

      {panel === 'line' && draft ? (
        <JobLineSheet businessId={active.id} jobId={jobId} draft={draft} tax={tax} onDone={close} />
      ) : !closed ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          <Button
            testID="job-add-part"
            variant="secondary"
            label={t('workshop.job.addPart')}
            onPress={() => openLine({ mode: 'stock' })}
          />
          <Button
            testID="job-add-other-part"
            variant="secondary"
            label={t('workshop.job.addOtherPart')}
            onPress={() => openLine({ mode: 'new', kind: 'part' })}
          />
          <Button
            testID="job-add-labour"
            variant="secondary"
            label={t('workshop.job.addLabour')}
            onPress={() => openLine({ mode: 'new', kind: 'labour' })}
          />
        </View>
      ) : null}

      {j.approvals.length > 0 ? (
        <View style={{ gap: spacing.xs }}>
          <AppText variant="heading">{t('workshop.job.approvals')}</AppText>
          {j.approvals.map((a) => (
            <View key={a.id}>
              <AppText testID={`job-approval-${a.id}`}>
                {t('workshop.job.approvalLine', {
                  by: a.approved_by,
                  method: t(`workshop.methods.${a.method}`),
                  amount: formatMoney(a.total),
                })}
              </AppText>
              <AppText variant="small">
                {[dateTime(a.approved_at, i18n.language), a.note].filter(Boolean).join(' · ')}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}

      {error ? <AppText variant="error">{t(error)}</AppText> : null}

      {footer ? footer(j) : null}

      <JobPhotos businessId={j.business_id} jobId={jobId} photos={j.photos} canAdd={!closed} />

      {!closed ? (
        panel === 'cancel' ? (
          <ReasonBox
            testID="job-cancel-box"
            title={t('workshop.job.cancelTitle')}
            hint={t('workshop.job.cancelHint')}
            confirmLabel={t('workshop.job.cancel')}
            loading={cancel.isPending}
            serverError={error}
            onConfirm={(reason) =>
              cancel.mutate({ jobId, reason }, { onSuccess: close, onError: fail })
            }
            onCancel={close}
          />
        ) : (
          <Button
            testID="job-cancel"
            variant="link"
            label={t('workshop.job.cancel')}
            onPress={() => {
              setError(null);
              setPanel('cancel');
            }}
          />
        )
      ) : null}
    </Screen>
  );
}

/** Change what may change after check-in: the promised time, the mechanics and the note. */
function DetailsForm({
  job,
  businessId,
  onDone,
}: {
  job: JobDetail;
  businessId: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const staff = useStaffList(businessId);
  const update = useUpdateJob();
  const [promise, setPromise] = useState<PromiseValue>(() => promiseOf(job.promised_at));
  const [mechanics, setMechanics] = useState<string[]>(job.mechanic_ids);
  const [note, setNote] = useState(job.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const activeStaff = (staff.data ?? []).filter((s) => s.active || job.mechanic_ids.includes(s.id));

  const save = () => {
    if (note.trim().length > 200) return setError('billing.tooLong');
    setError(null);
    update.mutate(
      {
        jobId: job.id,
        promisedAt: promisedAt(promise),
        mechanicIds: mechanics,
        note: note.trim() || null,
        pricesIncludeGst: job.prices_include_gst,
      },
      { onSuccess: onDone, onError: (e) => setError(mapRpcError(e)) },
    );
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <PromisePicker value={promise} onChange={setPromise} testID="jobedit" />
      <AppText variant="small">{t('workshop.newJob.mechanics')}</AppText>
      <MechanicChips
        staff={activeStaff}
        value={mechanics}
        onChange={setMechanics}
        testID="jobedit-mech"
      />
      <TextField
        testID="jobedit-note"
        label={t('workshop.job.note')}
        value={note}
        onChangeText={setNote}
      />
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button
          testID="jobedit-save"
          label={t('workshop.job.saveDetails')}
          loading={update.isPending}
          onPress={save}
        />
        <Button variant="link" label={t('common.cancel')} onPress={onDone} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  line: {
    gap: 2,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
});
