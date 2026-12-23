import { useEffect } from 'react';
import { useActiveBusinessStore } from './active-business-store';
import { pickActiveBusiness } from './pick-active-business';
import { useMyBusinesses, type MyBusiness } from './use-my-businesses';

/** The business the user is working in; repairs a stale stored id (e.g. after removal). */
export function useActiveBusiness(): MyBusiness | null {
  const { data: businesses = [] } = useMyBusinesses();
  const stored = useActiveBusinessStore((s) => s.activeBusinessId);
  const setActive = useActiveBusinessStore((s) => s.setActiveBusinessId);
  const activeId = pickActiveBusiness(stored, businesses);

  useEffect(() => {
    if (businesses.length > 0 && activeId !== stored) setActive(activeId);
  }, [activeId, stored, setActive, businesses.length]);

  return businesses.find((b) => b.id === activeId) ?? null;
}
