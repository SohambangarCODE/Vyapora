import { invoiceLineSchema, type StockUnit, type TaxOptions } from '@vyapora/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import {
  InvoiceLineEditor,
  ItemPicker,
  LINE_FIELD_ERRORS,
  itemLine,
  textLine,
  type InvoiceLine,
} from '@/billing/invoice-line-sheet';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { useItems } from '@/inventory/use-inventory';
import { colors, radius, spacing } from '@/theme/tokens';
import { useSaveJobLine, type JobLine } from './use-workshop';

/** What the sheet is editing: a new part from stock, a new other part or labour, or an existing line. */
export type LineDraft =
  { mode: 'stock' } | { mode: 'new'; kind: 'part' | 'labour' } | { mode: 'edit'; line: JobLine };

const fromJobLine = (l: JobLine): InvoiceLine => ({
  key: 0,
  kind: l.item_id ? 'item' : 'text',
  itemId: l.item_id ?? undefined,
  itemName: l.description,
  description: l.item_id ? '' : l.description,
  unit: (l.unit ?? '') as StockUnit | '',
  qty: String(l.qty),
  rate: String(l.rate),
  discount: l.discount ? String(l.discount) : '',
  gstRate: String(l.gst_rate),
  hsn: l.hsn ?? '',
});

/** Add or change one part or labour line on a job card. Saved lines wait for the customer's OK. */
export function JobLineSheet({
  businessId,
  jobId,
  draft,
  tax,
  onDone,
}: {
  businessId: string;
  jobId: string;
  draft: LineDraft;
  tax: TaxOptions;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const save = useSaveJobLine();
  const items = useItems(draft.mode === 'stock' ? businessId : null, 'all');
  const [line, setLine] = useState<InvoiceLine | null>(() =>
    draft.mode === 'edit' ? fromJobLine(draft.line) : draft.mode === 'new' ? textLine(0) : null,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const kind = draft.mode === 'new' ? draft.kind : draft.mode === 'edit' ? draft.line.kind : 'part';

  if (!line) {
    return (
      <ItemPicker
        items={items.data ?? []}
        loading={items.isLoading}
        onPick={(item) => setLine(itemLine(0, item))}
        onCancel={onDone}
      />
    );
  }

  const submit = () => {
    if (save.isPending) return;
    const common = {
      qty: line.qty,
      rate: line.rate,
      discount: line.discount,
      gstRate: line.gstRate,
      hsn: line.hsn,
    };
    const parsed = invoiceLineSchema.safeParse(
      line.kind === 'item'
        ? { kind: 'item', itemId: line.itemId, ...common }
        : { kind: 'text', description: line.description, unit: line.unit, ...common },
    );
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[0] ?? '');
        errs[`${field}-0`] = LINE_FIELD_ERRORS[field] ?? 'errors.invalidLine';
      }
      setErrors(errs);
      return;
    }
    setErrors({});
    setError(null);
    const v = parsed.data;
    save.mutate(
      {
        jobId,
        lineId: draft.mode === 'edit' ? draft.line.id : null,
        kind,
        itemId: v.kind === 'item' ? v.itemId : null,
        description: v.kind === 'text' ? v.description : null,
        unit: v.kind === 'text' ? (v.unit ?? null) : null,
        hsn: v.hsn ?? null,
        qty: v.qty,
        rate: v.rate,
        discount: v.discount,
        gstRate: v.gstRate,
      },
      {
        onSuccess: onDone,
        onError: (e) => {
          const key = mapRpcError(e);
          setError(key === 'errors.network' ? 'billing.needsConnection' : key);
        },
      },
    );
  };

  return (
    <View style={styles.box}>
      <AppText variant="heading">
        {t(kind === 'part' ? 'workshop.job.part' : 'workshop.job.labour')}
      </AppText>
      <InvoiceLineEditor
        line={line}
        index={0}
        tax={tax}
        errors={errors}
        onChange={(patch) => setLine({ ...line, ...patch })}
        onRemove={onDone}
      />
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button
          testID="job-line-save"
          label={t('workshop.job.saveLine')}
          loading={save.isPending}
          onPress={submit}
        />
        <Button variant="link" label={t('common.cancel')} onPress={onDone} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
});
