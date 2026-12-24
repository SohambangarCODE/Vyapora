import { useLocalSearchParams } from 'expo-router';
import { CustomerScreen } from '@/billing/customer-screen';

export default function CustomerPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CustomerScreen customerId={id} />;
}
