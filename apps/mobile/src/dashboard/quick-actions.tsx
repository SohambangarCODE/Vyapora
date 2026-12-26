import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { spacing } from '@/theme/tokens';

export interface QuickAction {
  key: string;
  label: string;
  onPress: () => void;
}

/** The trade's everyday actions, one tap each. */
export function QuickActions({ actions }: { actions: QuickAction[] }) {
  const { t } = useTranslation();
  if (actions.length === 0) return null;
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="heading">{t('dashboard.quick')}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {actions.map((a, i) => (
          <Button key={a.key} testID={`quick-${a.key}`} variant={i === 0 ? 'primary' : 'secondary'} label={a.label} onPress={a.onPress} />
        ))}
      </View>
    </View>
  );
}
