import { useLocalSearchParams } from 'expo-router';
import { AttendanceScreen } from '@/tuition/attendance-screen';

export default function AttendancePage() {
  const { id, name } = useLocalSearchParams<{ id: string; name: string }>();
  return <AttendanceScreen batchId={id} batchName={name} />;
}
