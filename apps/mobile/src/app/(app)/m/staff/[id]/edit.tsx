import { useLocalSearchParams } from 'expo-router';
import { StaffFormScreen } from '@/staff/staff-form-screen';

export default function EditStaff() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <StaffFormScreen staffId={id} />;
}
