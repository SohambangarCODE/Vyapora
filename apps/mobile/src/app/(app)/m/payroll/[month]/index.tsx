import { useLocalSearchParams } from 'expo-router';
import { PayrollDraftScreen } from '@/payroll/payroll-draft-screen';

export default function PayrollMonth() {
  const { month } = useLocalSearchParams<{ month: string }>();
  return <PayrollDraftScreen month={month} />;
}
