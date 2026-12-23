import type { CreateBusinessInput } from '@vyapora/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useActiveBusinessStore } from './active-business-store';

export const MY_BUSINESSES_KEY = ['my-businesses'] as const;

export function useCreateBusiness() {
  const queryClient = useQueryClient();
  const setActive = useActiveBusinessStore((s) => s.setActiveBusinessId);
  return useMutation<string, Error, CreateBusinessInput & { requestId: string }>({
    mutationFn: async (input) => {
      const { data, error } = await supabase.rpc('create_business', {
        p_name: input.name,
        p_type: input.type,
        p_address: input.address || undefined,
        p_lat: input.lat,
        p_lng: input.lng,
        p_geofence_radius_m: input.geofenceRadiusM,
        p_request_id: input.requestId,
      });
      if (error) throw Object.assign(new Error(error.message), error);
      return data as string;
    },
    onSuccess: (id) => setActive(id),
    // Refresh even after an error: the business may exist if only the response was lost.
    onSettled: () => queryClient.invalidateQueries({ queryKey: MY_BUSINESSES_KEY }),
  });
}
