import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface ActiveBusinessState {
  activeBusinessId: string | null;
  setActiveBusinessId: (id: string | null) => void;
}

// localStorage is provided on native by expo-sqlite/localStorage/install (imported by the Supabase client).
export const useActiveBusinessStore = create<ActiveBusinessState>()(
  persist(
    (set) => ({
      activeBusinessId: null,
      setActiveBusinessId: (id) => set({ activeBusinessId: id }),
    }),
    { name: 'vyapora.active-business', storage: createJSONStorage(() => globalThis.localStorage) },
  ),
);
