import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

export interface BusinessDetails {
  name: string;
  lat: number | null;
  lng: number | null;
  geofenceRadiusM: number;
  timezone: string;
}

export const businessDetailsKey = (businessId: string | null | undefined) =>
  ['business-details', businessId] as const;

export function useBusinessDetails(businessId: string | null | undefined) {
  return useQuery({
    queryKey: businessDetailsKey(businessId),
    enabled: !!businessId,
    queryFn: async (): Promise<BusinessDetails> => {
      const { data, error } = await supabase
        .from('businesses')
        .select('name, lat, lng, geofence_radius_m, timezone')
        .eq('id', businessId!)
        .single();
      if (error) throw Object.assign(new Error(error.message), error);
      return {
        name: data.name,
        lat: data.lat,
        lng: data.lng,
        geofenceRadiusM: data.geofence_radius_m,
        timezone: data.timezone,
      };
    },
  });
}
