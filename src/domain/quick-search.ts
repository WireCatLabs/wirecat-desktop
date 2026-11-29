import { linkTargetOf } from "./links"
import { hitRow } from "./search"

/** Below this many characters the window shows a hint and asks nothing. */
export const MIN_CHARS = 3

export type QueryState = "empty" | "short" | "ready"

export function queryState(query: string): QueryState {
  const length = [...query.trim()].length
  return length === 0 ? "empty" : length < MIN_CHARS ? "short" : "ready"
}

/** How Enter takes the owner to a hit: a page of the app, its web address, or the window's own detail pane. */
export type OpenWay = "conversation" | "meeting" | "document" | "card" | "link" | "detail"

export type QuickHit = {
  key: string
  kind: string
  ref: string | null
  title: string | null
  who: string | null
  fromMe: boolean
  when: string | null
  text: string | null
  url: string | null
  way: OpenWay
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null)
const web = (v: unknown) => {
  const url = str(v)
  return url && /^https?:\/\//i.test(url) ? url : null
}

function wayOf(kind: string, ref: string | null, url: string | null): OpenWay {
  if ((kind === "message" || kind === "mail") && ref && linkTargetOf(ref)) return "conversation"
  if (kind === "meeting" && ref?.startsWith("meeting:")) return "meeting"
  if (kind === "document" && ref?.startsWith("document:")) return "document"
  if ((kind === "deal" || kind === "lead") && ref?.startsWith(`${kind}:`)) return "card"
  return url ? "link" : "detail"
}

/** One hit of wcat's `search all` as the window shows it, in the order wcat ranked it. */
export function quickHit(hit: Record<string, unknown>, index: number): QuickHit {
  const row = hitRow(hit, index)
  const kind = str(hit.kind) ?? "other"
  const ref = str(hit.ref)
  const url = web(hit.url)
  return {
    key: row.key,
    kind,
    ref,
    title: row.where,
    who: row.who,
    fromMe: row.fromMe,
    when: row.when,
    text: row.text,
    url,
    way: wayOf(kind, ref, url),
  }
}

/** The next row Up or Down moves to, wrapping at both ends like the system's own launchers. */
export function step(active: number, count: number, by: 1 | -1): number {
  if (count === 0) return 0
  return (active + by + count) % count
}

/** A shortcut as the plugin reads it (`CommandOrControl+Alt+Shift+Space`), from a key pressed with its modifiers. */
export function shortcutOf(
  e: Pick<KeyboardEvent, "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">,
  mac: boolean,
): string | null {
  if (/^(Control|Alt|Shift|Meta|OS)(Left|Right)?$/.test(e.code) || e.code === "") return null
  const mods = [
    e.ctrlKey && (mac ? "Control" : "CommandOrControl"),
    e.metaKey && (mac ? "CommandOrControl" : "Super"),
    e.altKey && "Alt",
    e.shiftKey && "Shift",
  ].filter((m): m is string => typeof m === "string")
  // Shift alone would take a capital letter from every app.
  if (!mods.some((m) => m !== "Shift")) return null
  return [...mods, e.code].join("+")
}

const MAC_NAMES: Record<string, string> = { CommandOrControl: "⌘", Control: "⌃", Alt: "⌥", Shift: "⇧", Super: "⌘" }
const PC_NAMES: Record<string, string> = { CommandOrControl: "Ctrl", Control: "Ctrl", Super: "Win" }

/** A shortcut in the words the owner's keyboard has: `⌘⌥⇧Space` on macOS, `Ctrl+Alt+Shift+Space` elsewhere. */
export function shortcutLabel(shortcut: string, mac: boolean): string {
  const parts = shortcut.split("+").map((p) => {
    const key = p.replace(/^Key(?=[A-Z]$)/, "").replace(/^Digit(?=\d$)/, "")
    return (mac ? MAC_NAMES : PC_NAMES)[key] ?? key
  })
  return mac ? parts.join("") : parts.join("+")
}
