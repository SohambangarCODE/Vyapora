import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { useCategories, useDeleteCategory, useSaveCategory } from './use-inventory';

const NONE = 'none';

/** Pick an item's category; add one inline, or rename and delete them. */
export function CategoryPicker({
  businessId,
  value,
  onChange,
}: {
  businessId: string;
  value: string | undefined;
  onChange: (id: string | undefined) => void;
}) {
  const { t } = useTranslation();
  const categories = useCategories(businessId);
  const save = useSaveCategory();
  const remove = useDeleteCategory();
  const [editing, setEditing] = useState<{ id: string | null; name: string } | null>(null);
  const [managing, setManaging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    if (!editing) return;
    const name = editing.name.trim();
    if (!name || name.length > 60) return setError('inventory.invalidCategory');
    setError(null);
    save.mutate(
      { businessId, categoryId: editing.id, name },
      {
        onSuccess: (id) => {
          if (editing.id === null) onChange(id);
          setEditing(null);
        },
        onError: (e) => setError(mapRpcError(e)),
      },
    );
  };

  const del = (id: string) => {
    setError(null);
    remove.mutate(id, {
      onSuccess: () => value === id && onChange(undefined),
      onError: (e) => setError(mapRpcError(e)),
    });
  };

  const list = categories.data ?? [];
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="small">{t('inventory.category')}</AppText>
      <ChipGroup
        testID="item-category"
        options={[
          { value: NONE, label: t('inventory.noCategory') },
          ...list.map((c) => ({ value: c.id, label: c.name })),
        ]}
        value={value ?? NONE}
        onChange={(v) => onChange(v === NONE ? undefined : v)}
      />
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button
          testID="item-category-new"
          variant="link"
          label={t('inventory.newCategory')}
          onPress={() => setEditing({ id: null, name: '' })}
        />
        {list.length > 0 ? (
          <Button
            testID="item-category-manage"
            variant="link"
            label={t('inventory.manageCategories')}
            onPress={() => setManaging((m) => !m)}
          />
        ) : null}
      </View>
      {managing
        ? list.map((c) => (
            <View key={c.id} style={styles.row}>
              <AppText style={{ flex: 1 }}>{c.name}</AppText>
              <Button
                testID={`category-rename-${c.id}`}
                variant="link"
                label={t('inventory.rename')}
                onPress={() => setEditing({ id: c.id, name: c.name })}
              />
              <Button
                testID={`category-delete-${c.id}`}
                variant="link"
                label={t('inventory.delete')}
                onPress={() => del(c.id)}
              />
            </View>
          ))
        : null}
      {editing ? (
        <View style={{ gap: spacing.sm }}>
          <TextField
            testID="category-name"
            label={t('inventory.categoryName')}
            value={editing.name}
            onChangeText={(name) => setEditing({ ...editing, name })}
          />
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button
              testID="category-save"
              label={t('common.save')}
              loading={save.isPending}
              onPress={submit}
            />
            <Button
              testID="category-cancel"
              variant="secondary"
              label={t('common.cancel')}
              onPress={() => setEditing(null)}
            />
          </View>
        </View>
      ) : null}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
