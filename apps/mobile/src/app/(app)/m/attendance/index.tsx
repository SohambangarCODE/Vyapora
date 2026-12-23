import { AttendanceBoardScreen } from '@/attendance/attendance-board-screen';
import { MyAttendanceScreen } from '@/attendance/my-attendance-screen';
import { useActiveBusiness } from '@/business/use-active-business';

export default function AttendanceHome() {
  const active = useActiveBusiness();
  return active?.role === 'staff' ? <MyAttendanceScreen /> : <AttendanceBoardScreen />;
}
