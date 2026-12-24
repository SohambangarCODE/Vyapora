import { useLocalSearchParams } from 'expo-router';
import { ItemFormScreen } from '@/inventory/item-form-screen';

export default function EditItem() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ItemFormScreen itemId={id} />;
}
