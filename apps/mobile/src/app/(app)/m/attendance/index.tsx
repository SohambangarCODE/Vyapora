import { useActiveBusiness } from '@/business/use-active-business';
import { MyAttendanceScreen } from '@/attendance/my-attendance-screen';
import { ModulePlaceholder } from '@/navigation/module-placeholder';

export default function AttendanceHome() {
  const active = useActiveBusiness();
  if (active?.role === 'staff') return <MyAttendanceScreen />;
  return <ModulePlaceholder module="attendance" />;
}
