import { useLocalSearchParams } from 'expo-router';
import { StaffDetailScreen } from '@/staff/staff-detail-screen';

export default function StaffDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <StaffDetailScreen staffId={id} />;
}
