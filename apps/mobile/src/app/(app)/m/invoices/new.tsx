import { useLocalSearchParams } from 'expo-router';
import { InvoiceFormScreen } from '@/billing/invoice-form-screen';

export default function NewInvoicePage() {
  const { customer } = useLocalSearchParams<{ customer?: string }>();
  return <InvoiceFormScreen customerId={customer || undefined} />;
}
