import { useLocalSearchParams } from 'expo-router';
import { ItemsListScreen } from '@/inventory/items-list-screen';

export default function Inventory() {
  const { filter } = useLocalSearchParams<{ filter?: string }>();
  return <ItemsListScreen initialFilter={filter === 'low' ? 'low' : undefined} />;
}
