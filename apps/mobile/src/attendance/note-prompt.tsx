import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';

/**
 * Asks for the reason behind a correction. Save stays disabled until the note has text
 * (and `canSave`, for extra fields such as a time, is true). Notes are kept to 200 characters, as on the server.
 */
export function NotePrompt({
  title,
  onCancel,
  onSave,
  canSave = true,
  saving = false,
  error,
  children,
}: {
  title: string;
  onCancel: () => void;
  onSave: (note: string) => void;
  canSave?: boolean;
  saving?: boolean;
  error?: string | null;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const [note, setNote] = useState('');
  const ready = note.trim().length > 0 && canSave;
  return (
    <Modal transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <AppText variant="heading">{title}</AppText>
          {children}
          <TextField testID="note-input" label={t('review.note')} value={note} onChangeText={setNote} maxLength={200} multiline />
          {error ? <AppText variant="error">{error}</AppText> : null}
          <Button testID="note-save" label={t('common.save')} disabled={!ready} loading={saving} onPress={() => onSave(note.trim())} />
          <Button variant="link" label={t('common.cancel')} onPress={onCancel} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: spacing.xl, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { gap: spacing.md, padding: spacing.xl, borderRadius: radius.md, backgroundColor: colors.background },
});
