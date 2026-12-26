import { useLocalSearchParams } from 'expo-router';
import { ReceiptScreen } from '@/tuition/receipt-screen';

export default function ReceiptPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ReceiptScreen receiptId={id} />;
}
