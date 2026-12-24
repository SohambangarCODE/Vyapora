import { useLocalSearchParams } from 'expo-router';
import { ItemScreen } from '@/inventory/item-screen';

export default function ItemPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ItemScreen itemId={id} />;
}
