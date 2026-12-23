import type { BusinessType, Role } from '@vyapora/shared';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '@/auth/session-provider';
import { supabase } from '@/lib/supabase';
import { MY_BUSINESSES_KEY } from './use-create-business';

export interface MyBusiness {
  id: string;
  name: string;
  type: BusinessType;
  role: Role;
  /** This member's staff record (null for an owner who hasn't added themselves as staff). */
  staffId: string | null;
}

export function useMyBusinesses() {
  const { session } = useSession();
  const userId = session?.user.id;
  return useQuery({
    queryKey: [...MY_BUSINESSES_KEY, userId],
    enabled: !!userId,
    queryFn: async (): Promise<MyBusiness[]> => {
      const { data, error } = await supabase
        .from('memberships')
        .select('role, staff_id, business:businesses(id, name, type)')
        .eq('user_id', userId!)
        .eq('status', 'active')
        .order('created_at');
      if (error) throw Object.assign(new Error(error.message), error);
      return data.flatMap((m) => (m.business ? [{ ...m.business, role: m.role, staffId: m.staff_id }] : []));
    },
  });
}
