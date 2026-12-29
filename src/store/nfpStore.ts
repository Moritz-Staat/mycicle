import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { NfpData } from '../import/mynfp';

interface NfpState {
  data: NfpData | null;
  setData: (data: NfpData) => void;
  clear: () => void;
}

/** Liegt nur im Browser dieses Geräts. Es gibt keinen Server. */
export const useNfpStore = create<NfpState>()(
  persist(
    (set) => ({
      data: null,
      setData: (data) => set({ data }),
      clear: () => set({ data: null }),
    }),
    {
      name: 'mycycle-nfp',
      version: 2,
      partialize: (s) => ({ data: s.data }),
      // Ältere Stände kennen die fruchtbaren Tage nicht und müssen neu importiert werden.
      migrate: () => ({ data: null }),
    },
  ),
);
