import type { Writes } from "./bindings"
import { delay } from "./mock-delay"
import type { Platform } from "./types"

// "Allow changes": cli-core's `writes` per tool and `writes.all` for every tool, one shared file. `?writes=old` is a
// version from before the switches, `off` has Drive's switch off, `all-off` the one for every tool, `read-only` refuses
// every change of Telegram's as a process under WCTG_READ_ONLY does, `refused` turns nothing on, as from an AI agent's
// terminal.

const mode = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search).get("writes")

const state = {
  all: mode !== "all-off",
  off: new Set<string>(mode === "off" ? ["drive"] : []),
}

/** What the window words itself (`writes.rs`); any other refusal is shown in the tool's words. */
const REFUSED = "permission.owner-only"
const READ_ONLY =
  "this process is read-only (WCTG_READ_ONLY is set); start it without WCTG_READ_ONLY to change settings"

/** What holds the permissions page at reading only, for `mock-permissions.ts`. */
export function writesCeiling(id: string): "toolSwitch" | "setup" | null {
  if (mode === "old") return null
  if (state.off.has(id)) return "toolSwitch"
  return state.all ? null : "setup"
}

export function writesMock(): Pick<Platform, "writesShow" | "writesSet"> {
  return {
    async writesShow(id): Promise<Writes> {
      await delay(250)
      if (mode === "old") return { tool: null, all: null }
      return {
        tool: { on: !state.off.has(id), from: "shared config" },
        all: { on: state.all, from: "shared config" },
      }
    },
    async writesSet(id, all, on) {
      await delay(300)
      if (mode === "read-only" && id === "tg") throw new Error(READ_ONLY)
      if (on && mode === "refused") throw new Error(REFUSED)
      if (all) state.all = on
      else if (on) state.off.delete(id)
      else state.off.add(id)
    },
  }
}
