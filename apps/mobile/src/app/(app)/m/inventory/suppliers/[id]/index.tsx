import { useLocalSearchParams } from 'expo-router';
import { SupplierScreen } from '@/inventory/supplier-screen';

export default function SupplierPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SupplierScreen supplierId={id} />;
}
