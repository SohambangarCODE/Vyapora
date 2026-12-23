import { useLocalSearchParams } from 'expo-router';
import { StaffDayScreen } from '@/attendance/staff-day-screen';

export default function StaffDay() {
  const { staffId, date } = useLocalSearchParams<{ staffId: string; date: string }>();
  return <StaffDayScreen staffId={staffId} date={date} />;
}
