import { create } from "zustand"
import { platform, showComputer } from "@/platform/bridge"
import type { BoxStatus } from "@/platform/remote-schemas"
import { useCompat } from "@/shared/compat-store"
import { errorText } from "@/shared/errors"
import { queryClient } from "@/shared/query"
import { useSystem } from "@/shared/system-store"
import { useTools } from "@/shared/tools-store"
import { useSync } from "./sync-store"

type BoxState = {
  /** The SSH address the Tools page shows, null for this computer. */
  host: string | null
  status: BoxStatus | null
  error: string | null
  checking: boolean
  /** Points the Tools page at a WireCat Box, or back at this computer with null. */
  show(host: string | null): void
  /** Asks the box again for its keyring, after the owner unlocked it. */
  check(): Promise<void>
}

/**
 * Every answer kept from one computer is dropped when the window turns to the other: the stores and the query cache
 * are keyed by tool id, and a Telegram from the box must never show as this computer's.
 */
function forgetTheOtherComputer() {
  queryClient().clear()
  useTools.setState({
    installs: {},
    switchFrom: {},
    latest: null,
    deprecated: {},
    sessions: {},
    batch: [],
    expanded: null,
    checked: false,
    refreshedAt: 0,
    error: null,
  })
  useCompat.setState({ compat: undefined })
  useSystem.setState({ readiness: null, error: null })
  useSync.setState({ runs: {}, last: {}, schedules: {}, profiles: {} })
}

export const useBox = create<BoxState>((set, get) => ({
  host: null,
  status: null,
  error: null,
  checking: false,
  show(host) {
    if (host === get().host) return
    showComputer(host)
    forgetTheOtherComputer()
    set({ host, status: null, error: null })
    if (host) void get().check()
    void useTools.getState().refresh(true)
  },
  async check() {
    const host = get().host
    if (!host || !platform.boxStatus) return
    set({ checking: true })
    try {
      const status = await platform.boxStatus()
      if (get().host !== host) return
      set({ status, error: null })
      // Profiles read while the keyring was locked said nothing about their sign-in; read them again.
      queryClient().clear()
    } catch (e) {
      if (get().host === host) set({ error: errorText(e) })
    } finally {
      set({ checking: false })
    }
  },
}))
