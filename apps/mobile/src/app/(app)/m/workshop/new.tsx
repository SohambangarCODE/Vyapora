import { useLocalSearchParams } from 'expo-router';
import { NewJobScreen } from '@/workshop/new-job-screen';

export default function NewJobPage() {
  const { vehicleId } = useLocalSearchParams<{ vehicleId?: string }>();
  return <NewJobScreen vehicleId={vehicleId} />;
}
