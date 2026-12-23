import { useLocalSearchParams } from 'expo-router';
import { AdvanceFormScreen } from '@/payroll/advance-form-screen';

export default function GiveAdvance() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AdvanceFormScreen staffId={id} />;
}
