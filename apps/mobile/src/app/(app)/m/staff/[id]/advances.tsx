import { useLocalSearchParams } from 'expo-router';
import { AdvancesList } from '@/payroll/advances-list';

export default function StaffAdvances() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AdvancesList staffId={id} />;
}
