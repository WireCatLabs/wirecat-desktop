import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"
import type { Lang } from "@/i18n"
import { safeStorage } from "@/shared/safe-storage"

/** The last SSH address the owner looked at; not a secret, the key stays with `ssh`. */
export const useRemoteHost = create<{ host: string; set(host: string): void }>()(
  persist((set) => ({ host: "", set: (host) => set({ host }) }), {
    name: "wirecat.remote-host",
    storage: createJSONStorage(() => safeStorage),
  }),
)

/** The public guide: SSH keys, WireCat on the other computer, connecting, the keyring after a restart, the limits. */
export const remoteDocs = (lang: Lang) => `https://wirecat.dev/${lang}/docs/desktop/remote-computer`
