import { formatMoney } from '@vyapora/payroll';
import { canUndo, formatQty } from '@vyapora/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { shortDate, signedQty } from './format';
import { StockChangeSheet, type StockChangeMode } from './stock-change-sheet';
import {
  HISTORY_LIMIT,
  useItem,
  useItemMovements,
  useUndoMovement,
  type Movement,
} from './use-inventory';

/** One item: stock, details, stock in / out / count, and its full history with Undo. */
export function ItemScreen({ itemId }: { itemId: string }) {
  const { t, i18n } = useTranslation();
  const item = useItem(itemId);
  const moves = useItemMovements(itemId);
  const undo = useUndoMovement();
  const [mode, setMode] = useState<StockChangeMode | null>(null);
  const [undoing, setUndoing] = useState<{ id: string; reason: string; error?: string } | null>(
    null,
  );

  const it = item.data;
  if (item.isError) {
    return (
      <Screen>
        <AppText variant="error">{t(mapRpcError(item.error))}</AppText>
      </Screen>
    );
  }
  if (!it) return <Screen>{null}</Screen>;

  const unit = t(`inventory.units.${it.unit}`);
  const list = moves.data ?? [];
  const byId = new Map(list.map((m) => [m.id, m]));
  const undoneIds = new Set(list.flatMap((m) => (m.reverses_id ? [m.reverses_id] : [])));
  const date = (iso: string) => shortDate(iso, i18n.language);

  const confirmUndo = () => {
    if (!undoing) return;
    const reason = undoing.reason.trim();
    if (!reason) return setUndoing({ ...undoing, error: 'inventory.noteRequired' });
    undo.mutate(
      { movementId: undoing.id, note: reason },
      {
        onSuccess: () => setUndoing(null),
        onError: (e) => {
          const key = mapRpcError(e);
          setUndoing({
            ...undoing,
            error: key === 'errors.network' ? 'inventory.needsConnection' : key,
          });
        },
      },
    );
  };

  const describe = (m: Movement) => {
    if (m.kind === 'reversal' && m.reverses_id) {
      const orig = byId.get(m.reverses_id);
      return orig
        ? t('inventory.undoOf', { date: date(orig.created_at) })
        : t('inventory.kinds.reversal');
    }
    return t(`inventory.kinds.${m.kind}`);
  };

  return (
    <Screen
      onRefresh={() => void Promise.all([item.refetch(), moves.refetch()])}
      refreshing={item.isRefetching}
    >
      <AppText variant="title">{it.name}</AppText>
      {!it.active ? (
        <AppText testID="item-archived" variant="error">
          {t('inventory.archivedBanner')}
        </AppText>
      ) : null}
      <AppText
        testID="item-stock"
        variant="title"
        style={it.is_low ? { color: colors.danger } : undefined}
      >
        {`${formatQty(it.stock_qty)} ${unit}`}
      </AppText>
      {it.stock_qty < 0 ? (
        <AppText testID="item-recount" variant="error">
          {t('inventory.recountHint')}
        </AppText>
      ) : null}
      <View testID="item-details" style={{ gap: spacing.xs }}>
        {it.category_name ? (
          <AppText variant="small">{`${t('inventory.category')}: ${it.category_name}`}</AppText>
        ) : null}
        {it.sku ? <AppText variant="small">{`SKU: ${it.sku}`}</AppText> : null}
        <AppText variant="small">
          {`${t('inventory.costPrice')}: ${it.cost_price === null ? '—' : formatMoney(it.cost_price)}`}
        </AppText>
        <AppText variant="small">
          {`${t('inventory.salePrice')}: ${it.sale_price === null ? '—' : formatMoney(it.sale_price)}`}
        </AppText>
        <AppText variant="small">{`${t('inventory.reorderLevel')}: ${formatQty(it.reorder_level)} ${unit}`}</AppText>
      </View>
      <Button
        testID="item-edit"
        variant="link"
        label={t('inventory.editTitle')}
        onPress={() => router.push(`/m/inventory/items/${it.id}/edit`)}
      />
      {it.active && !mode ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
          <Button
            testID="stock-in-open"
            label={t('inventory.change.in')}
            onPress={() => setMode('in')}
          />
          <Button
            testID="stock-out-open"
            variant="secondary"
            label={t('inventory.change.out')}
            onPress={() => setMode('out')}
          />
          <Button
            testID="count-open"
            variant="secondary"
            label={t('inventory.change.count')}
            onPress={() => setMode('count')}
          />
        </View>
      ) : null}
      {it.active && mode ? (
        <StockChangeSheet mode={mode} item={it} onDone={() => setMode(null)} />
      ) : null}

      <AppText variant="heading">{t('inventory.history')}</AppText>
      {moves.isError ? <AppText variant="error">{t(mapRpcError(moves.error))}</AppText> : null}
      {moves.data && list.length === 0 ? (
        <AppText variant="muted">{t('inventory.noHistory')}</AppText>
      ) : null}
      {list.map((m) => (
        <View key={m.id} testID={`movement-${m.id}`} style={styles.row}>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <AppText variant="heading" style={{ flex: 1 }}>
              {describe(m)}
            </AppText>
            <AppText variant="heading">{signedQty(m.qty)}</AppText>
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <AppText variant="small" style={{ flex: 1 }}>
              {[date(m.created_at), m.by_name, m.supplier_name].filter(Boolean).join(' · ')}
            </AppText>
            <AppText testID={`balance-${m.id}`} variant="small">
              {formatQty(m.balance)}
            </AppText>
          </View>
          {m.note ? <AppText variant="small">{m.note}</AppText> : null}
          {undoneIds.has(m.id) ? (
            <AppText testID={`undone-${m.id}`} variant="small">
              {t('inventory.undone')}
            </AppText>
          ) : null}
          {canUndo(m, undoneIds) && undoing?.id !== m.id ? (
            <Button
              testID={`undo-${m.id}`}
              variant="link"
              label={t('inventory.undo')}
              onPress={() => setUndoing({ id: m.id, reason: '' })}
            />
          ) : null}
          {undoing?.id === m.id ? (
            <View style={{ gap: spacing.sm }}>
              <TextField
                testID="undo-reason"
                label={t('inventory.undoReason')}
                value={undoing.reason}
                onChangeText={(reason) => setUndoing({ ...undoing, reason, error: undefined })}
              />
              {undoing.error ? <AppText variant="error">{t(undoing.error)}</AppText> : null}
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Button
                  testID="undo-confirm"
                  label={t('inventory.undo')}
                  loading={undo.isPending}
                  onPress={confirmUndo}
                />
                <Button
                  variant="secondary"
                  label={t('common.cancel')}
                  onPress={() => setUndoing(null)}
                />
              </View>
            </View>
          ) : null}
        </View>
      ))}
      {list.length >= HISTORY_LIMIT ? (
        <AppText testID="history-cut" variant="small">
          {t('inventory.historyCut', { count: HISTORY_LIMIT })}
        </AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
