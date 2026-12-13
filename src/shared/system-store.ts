import { create } from "zustand"
import { platform } from "@/platform/bridge"
import type { Readiness } from "@/platform/schemas"
import { errorText } from "./errors"

type SystemState = {
  readiness: Readiness | null
  error: string | null
  refresh(): Promise<void>
}

// The bar above every page and the Tools page both ask at startup; they share one answer.
let pending: { on: typeof platform; done: Promise<void> } | null = null

export const useSystem = create<SystemState>((set) => ({
  readiness: null,
  error: null,
  refresh() {
    const asked = platform
    if (pending?.on !== asked) pending = null
    pending ??= {
      on: asked,
      done: asked
        .readiness()
        .then(
          // Dropped when the window turned to another computer (a WireCat Box) meanwhile.
          (readiness) => {
            if (platform === asked) set({ readiness, error: null })
          },
          (e) => {
            if (platform === asked) set({ error: errorText(e) })
          },
        )
        .finally(() => {
          if (pending?.on === asked) pending = null
        }),
    }
    return pending.done
  },
}))
