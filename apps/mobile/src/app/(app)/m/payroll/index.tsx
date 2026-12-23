import { useActiveBusiness } from '@/business/use-active-business';
import { MySalaryScreen } from '@/payroll/my-salary-screen';
import { PayrollHomeScreen } from '@/payroll/payroll-home-screen';

/** Owners and managers get the month list; workers get their own payslips. */
export default function PayrollHome() {
  const active = useActiveBusiness();
  return active?.role === 'staff' ? <MySalaryScreen /> : <PayrollHomeScreen />;
}
