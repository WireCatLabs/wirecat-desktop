import { findTool, toolByBin } from "./catalog"

// wcat's program is installed as `wcat-wirecat` too, and a notification may name it by its short command.
const toolOfCommand = (command: string) => toolByBin(command) ?? (command === "wcat" ? findTool("memo") : undefined)

/** What the rules below read of a tool notification, as wcat's `notifications list` prints it. */
export type Notice = {
  id: number
  key: string
  level: string
  tool: string
  read: boolean
  deliveries: { route: string; status: string; next_at?: string | null }[]
}

/** Where a notification points on the Tools page: the tool's row, and the part of its panel that fixes it. */
export type NoticePlace = { tool: string; place: "accounts" | "sync" | null }

/**
 * A notification names its tool by command (`tg`, `wcat`) and its cause by event type in `key` (`event/auth.expired`).
 * An expired sign-in opens the tool's accounts, a failed sync its sync; another event about a known tool opens the
 * tool. A tool this app does not know points nowhere.
 */
export function placeOf(n: Pick<Notice, "key" | "tool">): NoticePlace | null {
  const tool = toolOfCommand(n.tool)
  if (!tool) return null
  const type = n.key.replace(/^event\//, "")
  const place = type === "auth.expired" ? "accounts" : type === "sync.failed" ? "sync" : null
  return { tool: tool.id, place }
}

/**
 * Kept for WireCat Desktop by its rule, which asks for this computer's notice while the app runs. The `desktop` route
 * waits out the rule's quiet hours: wcat holds it to their end, and a command run after that marks it sent. The app's
 * own reads run in wcat's command server, which marks nothing, so a hold whose end has passed counts as sent here.
 */
const desktopDue = (n: Pick<Notice, "deliveries">, now: number) =>
  n.deliveries.some(
    (d) =>
      d.route === "desktop" &&
      (d.status === "sent" ||
        ((d.status === "held" || d.status === "pending") && d.next_at != null && Date.parse(d.next_at) <= now)),
  )

/**
 * When the rule also names `os`, the tool that wrote the event shows that notice, and a second one from here would
 * repeat it. Only an `os` delivery that failed, or that a run of this app suppressed, leaves the notice to Desktop.
 */
const osLeftToDesktop = (n: Pick<Notice, "deliveries">) =>
  n.deliveries.every((d) => d.route !== "os" || d.status === "failed" || d.status === "suppressed")

const osShown = (n: Pick<Notice, "deliveries">) => n.deliveries.some((d) => d.route === "os" && d.status === "sent")

/** Info and notice wait in the bell; only what needs the owner interrupts him. */
const urgent = (n: Pick<Notice, "level">) => n.level === "warning" || n.level === "error"

/**
 * The unread warnings and errors to show a system notice for, oldest first; the highest id seen so far; and the ids
 * seen while their notice still waits (quiet hours, or `os` not settled yet), looked at again on the next poll. The
 * first look (`seenUpTo` null) only remembers where the list stands: what was there before the app opened waits in
 * the bell, with no burst of notices.
 */
export function freshNotices<T extends Notice>(
  items: readonly T[],
  seenUpTo: number | null,
  waiting: readonly number[] = [],
  now = Date.now(),
) {
  const top = items.reduce((max, n) => Math.max(max, n.id), seenUpTo ?? 0)
  if (seenUpTo === null) return { notify: [] as T[], seenUpTo: top, waiting: [] as number[] }
  const looked = items.filter(
    (n) =>
      (n.id > seenUpTo || waiting.includes(n.id)) &&
      !n.read &&
      urgent(n) &&
      n.deliveries.some((d) => d.route === "desktop") &&
      !osShown(n),
  )
  const ready = (n: T) => desktopDue(n, now) && osLeftToDesktop(n)
  const notify = looked.filter(ready).toSorted((a, b) => a.id - b.id)
  return { notify, seenUpTo: top, waiting: looked.filter((n) => !ready(n)).map((n) => n.id) }
}

/** A rule as the editor holds it: every field a string or a switch, the routes a list. */
export type RuleDraft = {
  name: string
  enabled: boolean
  match: string
  to: string[]
  quietHours: string
  bypassQuiet: boolean
  dedupe: string
}

export const LOCAL_ROUTES = ["os", "desktop"] as const

/** cli-core's own pattern for a rule name. */
export const RULE_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/

export const blankRule = (): RuleDraft => ({
  name: "",
  enabled: true,
  match: "",
  to: ["os", "desktop"],
  quietHours: "",
  bypassQuiet: false,
  dedupe: "",
})

export function draftOfRule(r: {
  name: string
  enabled: boolean
  match: string
  to: string[]
  quiet_hours: string | null
  bypass_quiet: boolean
  dedupe: string
}): RuleDraft {
  return {
    name: r.name,
    enabled: r.enabled,
    match: r.match,
    to: [...r.to],
    quietHours: r.quiet_hours ?? "",
    bypassQuiet: r.bypass_quiet,
    dedupe: r.dedupe,
  }
}

/**
 * The JSON wcat saves a rule from. Only its five keys go: `rules show` also prints name, state and origin, which wcat
 * refuses back as "not a rule field". An empty quiet hours or dedupe is left out, since wcat reads `null` as a time.
 */
export function ruleBodyOf(d: RuleDraft) {
  const quiet = d.quietHours.trim()
  const dedupe = d.dedupe.trim()
  return {
    match: d.match.trim(),
    to: [...new Set(d.to)],
    ...(quiet ? { quiet_hours: quiet } : {}),
    ...(d.bypassQuiet ? { bypass_quiet: true } : {}),
    ...(dedupe ? { dedupe } : {}),
  }
}

/** What the owner may do to a rule besides switching it: delete their own, undo their changes to a shipped one. */
export function ruleRemoval(r: { shipped: boolean; changed: boolean }): "delete" | "restore" | null {
  if (!r.shipped) return "delete"
  return r.changed ? "restore" : null
}
