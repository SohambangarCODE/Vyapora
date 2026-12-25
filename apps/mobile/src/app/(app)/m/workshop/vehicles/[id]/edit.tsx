import { useLocalSearchParams } from 'expo-router';
import { VehicleFormScreen } from '@/workshop/vehicle-form-screen';

export default function EditVehiclePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <VehicleFormScreen vehicleId={id} />;
}
