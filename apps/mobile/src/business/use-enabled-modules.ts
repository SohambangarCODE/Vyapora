import { resolveEnabledModules, type ModuleManifest } from '@vyapora/modules';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

export function useEnabledModules(businessId: string | null): ModuleManifest[] {
  const { data = [] } = useQuery({
    queryKey: ['business-modules', businessId],
    enabled: !!businessId,
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from('business_modules')
        .select('module_key')
        .eq('business_id', businessId!)
        .eq('enabled', true);
      if (error) throw Object.assign(new Error(error.message), error);
      return rows.map((r) => r.module_key);
    },
  });
  return resolveEnabledModules(data);
}
