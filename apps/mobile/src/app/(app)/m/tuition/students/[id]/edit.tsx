import { useLocalSearchParams } from 'expo-router';
import { StudentFormScreen } from '@/tuition/student-form-screen';

export default function EditStudentPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <StudentFormScreen studentId={id} />;
}
