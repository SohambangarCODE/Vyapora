import { useLocalSearchParams } from 'expo-router';
import { StudentScreen } from '@/tuition/student-screen';

export default function StudentPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <StudentScreen studentId={id} />;
}
