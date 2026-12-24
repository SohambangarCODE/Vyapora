import { useLocalSearchParams } from 'expo-router';
import { SupplierFormScreen } from '@/inventory/supplier-form-screen';

export default function EditSupplier() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SupplierFormScreen supplierId={id} />;
}
