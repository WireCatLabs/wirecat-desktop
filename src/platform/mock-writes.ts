import type { Writes } from "./bindings"
import { delay } from "./mock-delay"
import type { Platform } from "./types"

// "Allow changes": cli-core's `writes` per tool and `writes.all` for every tool, one shared file. `?writes=old` is a
// version from before the switches, `off` has Drive's switch off, `all-off` the one for every tool, `locked` Telegram's
// held off by TG_READ_ONLY, `refused` turns nothing on, as from an AI agent's terminal.

const mode = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search).get("writes")

const state = {
  all: mode !== "all-off",
  off: new Set<string>(mode === "off" ? ["drive"] : mode === "locked" ? ["tg"] : []),
}

const REFUSED = "Only the owner turns changes on, at a terminal or in WireCat Desktop; this run comes from an AI agent."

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
      const locked = mode === "locked" && id === "tg"
      return {
        tool: { on: !state.off.has(id), from: locked ? "TG_READ_ONLY" : "shared config", locked },
        all: { on: state.all, from: "shared config", locked: false },
      }
    },
    async writesSet(id, all, on) {
      await delay(300)
      if (on && mode === "refused") throw new Error(REFUSED)
      if (mode === "locked" && id === "tg" && !all) throw new Error("TG_READ_ONLY is set: this run cannot change it.")
      if (all) state.all = on
      else if (on) state.off.delete(id)
      else state.off.add(id)
    },
  }
}
