import { useLocalSearchParams } from 'expo-router';
import { PayslipEditScreen } from '@/payroll/payslip-edit-screen';

export default function PayrollPayslip() {
  const { month, staffId } = useLocalSearchParams<{ month: string; staffId: string }>();
  return <PayslipEditScreen month={month} staffId={staffId} />;
}
