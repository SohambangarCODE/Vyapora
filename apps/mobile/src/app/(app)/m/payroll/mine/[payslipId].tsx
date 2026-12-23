import { useLocalSearchParams } from 'expo-router';
import { MyPayslipScreen } from '@/payroll/my-salary-screen';

export default function MyPayslip() {
  const { payslipId } = useLocalSearchParams<{ payslipId: string }>();
  return <MyPayslipScreen payslipId={payslipId} />;
}
