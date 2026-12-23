import { useLocalSearchParams } from 'expo-router';
import { ClockScreen } from '@/attendance/clock-screen';

export default function Clock() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  return <ClockScreen kind={kind === 'out' ? 'out' : 'in'} />;
}
