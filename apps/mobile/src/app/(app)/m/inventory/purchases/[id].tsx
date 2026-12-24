import { useLocalSearchParams } from 'expo-router';
import { PurchaseScreen } from '@/inventory/purchase-screen';

export default function PurchasePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PurchaseScreen purchaseId={id} />;
}
