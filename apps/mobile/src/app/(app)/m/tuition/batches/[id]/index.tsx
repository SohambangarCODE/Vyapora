import { useLocalSearchParams } from 'expo-router';
import { BatchScreen } from '@/tuition/batch-screen';

export default function BatchPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BatchScreen batchId={id} />;
}
