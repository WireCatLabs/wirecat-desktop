import { useEffect } from "react"
import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"
import { platform } from "@/platform/bridge"
import type { ShortcutAnswer } from "@/platform/quick-search-schemas"
import { errorText } from "@/shared/errors"
import { safeStorage } from "@/shared/safe-storage"

/**
 * Ctrl+Alt+Shift+Space (⌘⌥⇧Space on macOS). Not the Ctrl+Shift+Space first asked for: VS Code, JetBrains, Slack, Word
 * and Excel use it, and macOS 27 gives ⇧⌘Space to Siri. No three-key Space shortcut was free on every system checked
 * (docs/dev/plans/2026-11-29-quick-search.md).
 */
export const DEFAULT_SHORTCUT = "CommandOrControl+Alt+Shift+Space"

type State = {
  /** The owner's choice; null when turned off. */
  shortcut: string | null
  /** What the system made of it; null until the first answer. */
  answer: ShortcutAnswer | null
  error: string | null
  busy: boolean
  set(shortcut: string | null): Promise<void>
}

export const useGlobalShortcutStore = create<State>()(
  persist(
    (set) => ({
      shortcut: DEFAULT_SHORTCUT,
      answer: null,
      error: null,
      busy: false,
      async set(shortcut) {
        set({ busy: true, error: null })
        try {
          const answer = await platform.globalShortcutSet(shortcut)
          set({ shortcut, answer, busy: false })
        } catch (e) {
          // The previous one is already let go in Rust, so the app holds none until another is chosen.
          set({ shortcut, answer: { kind: "off" }, error: errorText(e), busy: false })
        }
      },
    }),
    {
      name: "wirecat.global-shortcut",
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({ shortcut: s.shortcut }),
    },
  ),
)

/** Takes the saved shortcut once the window is up: Rust holds none until the interface asks. */
export function useGlobalShortcut() {
  useEffect(() => {
    const s = useGlobalShortcutStore.getState()
    void s.set(s.shortcut)
  }, [])
}
