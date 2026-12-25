import { useLocalSearchParams } from 'expo-router';
import { VehicleScreen } from '@/workshop/vehicle-screen';

export default function VehiclePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <VehicleScreen vehicleId={id} />;
}
