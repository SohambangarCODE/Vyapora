import { useLocalSearchParams } from 'expo-router';
import { InvoiceScreen } from '@/billing/invoice-screen';

export default function InvoicePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <InvoiceScreen invoiceId={id} />;
}
