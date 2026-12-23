import { normalizeInviteCode } from '@vyapora/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useActiveBusinessStore } from './active-business-store';
import { MY_BUSINESSES_KEY } from './use-create-business';

/** Thrown when the server knows no open invite with this code (unknown, expired or used). */
export const INVITE_INVALID = 'INVITE_INVALID';

export function useJoinBusiness() {
  const queryClient = useQueryClient();
  const setActive = useActiveBusinessStore((s) => s.setActiveBusinessId);
  return useMutation<string, Error, string>({
    mutationFn: async (code) => {
      const { data, error } = await supabase.rpc('accept_invite', { p_code: normalizeInviteCode(code) });
      if (error) throw Object.assign(new Error(error.message), error);
      if (!data) throw new Error(INVITE_INVALID);
      return data;
    },
    onSuccess: async (businessId) => {
      setActive(businessId);
      await queryClient.invalidateQueries({ queryKey: MY_BUSINESSES_KEY });
    },
  });
}
