import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"
import { safeStorage } from "@/shared/safe-storage"

/** The last SSH address the owner looked at; not a secret, the key stays with `ssh`. */
export const useRemoteHost = create<{ host: string; set(host: string): void }>()(
  persist((set) => ({ host: "", set: (host) => set({ host }) }), {
    name: "wirecat.remote-host",
    storage: createJSONStorage(() => safeStorage),
  }),
)
