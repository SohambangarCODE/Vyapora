import { useActiveBusiness } from '@/business/use-active-business';
import { LeaveInboxScreen } from '@/leave/leave-inbox-screen';
import { MyLeaveScreen } from '@/leave/my-leave-screen';

export default function LeaveHome() {
  const active = useActiveBusiness();
  return active?.role === 'staff' ? <MyLeaveScreen /> : <LeaveInboxScreen />;
}
