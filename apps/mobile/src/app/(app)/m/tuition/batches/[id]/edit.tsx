import { useLocalSearchParams } from 'expo-router';
import { BatchFormScreen } from '@/tuition/batch-form-screen';

export default function EditBatchPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BatchFormScreen batchId={id} />;
}
