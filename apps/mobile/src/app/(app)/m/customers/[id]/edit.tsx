import { useLocalSearchParams } from 'expo-router';
import { CustomerFormScreen } from '@/billing/customer-form-screen';

export default function EditCustomerPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CustomerFormScreen customerId={id} />;
}
