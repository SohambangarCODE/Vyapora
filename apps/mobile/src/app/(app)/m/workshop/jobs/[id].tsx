import { useLocalSearchParams } from 'expo-router';
import { JobScreen } from '@/workshop/job-screen';

export default function JobPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <JobScreen jobId={id} />;
}
