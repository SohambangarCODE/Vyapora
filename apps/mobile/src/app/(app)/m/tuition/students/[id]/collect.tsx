import { useLocalSearchParams } from 'expo-router';
import { CollectFeeScreen } from '@/tuition/collect-fee-screen';

export default function CollectFeePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CollectFeeScreen studentId={id} />;
}
