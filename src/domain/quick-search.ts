import raw from "../../catalog/tools.json"
import { linkTargetOf, toolOfProvider } from "./links"
import { hitRow } from "./search"

/**
 * Whether wcat has a quick mode for typing (words only, word starts kept; `quickSearch.typing` in the catalog). Until
 * cli-core ships it the typing answer is the full search, so no second search follows the pause.
 */
export const HAS_TYPING_MODE =
  ((raw.tools.find((t) => t.id === "memo") as { quickSearch?: { typing?: unknown[] } } | undefined)?.quickSearch?.typing
    ?.length ?? 0) > 0

/** Below this many characters only people are asked: `search all` needs 3, `search people` takes one. */
const MIN_CHARS = 3

/** `short`: people only, the other kinds wait for more characters. */
export type QueryState = "empty" | "short" | "ready"

export function queryState(query: string): QueryState {
  const length = [...query.trim()].length
  return length === 0 ? "empty" : length < MIN_CHARS ? "short" : "ready"
}

/**
 * How Enter takes the owner to a hit: a page of the app, its web address, the window's note reader, or the window's
 * own detail pane.
 */
export type OpenWay = "conversation" | "meeting" | "document" | "card" | "person" | "note" | "link" | "detail"

export type QuickIdentity = { source: string; name: string | null; username: string | null }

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
  /** The tool the hit came from (`tg`, `email`, `drive`), or the store's own provider name for one with no tool. */
  source: string | null
  account: string | null
  tags: string[]
  /** A person's accounts, each in its own tool. */
  identities: QuickIdentity[]
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null)
const web = (v: unknown) => {
  const url = str(v)
  return url && /^https?:\/\//i.test(url) ? url : null
}

// Providers the store names otherwise than the catalog's tool ids, beyond the messengers `toolOfProvider` knows.
const TOOL_OF: Record<string, string> = {
  email: "email",
  bitrix24: "bitrix",
  amocrm: "amo",
  slack: "slk",
  "yandex-disk": "ydisk",
  notes: "files",
}

/** `internal` is a note or a CRM card written in wcat itself, not read from a tool. */
function sourceOf(provider: string | null, account: string | null, fromRef: string | null): string | null {
  if (account === "internal") return "memo"
  if (fromRef) return fromRef
  return provider ? (TOOL_OF[provider] ?? toolOfProvider(provider)) : null
}

function wayOf(kind: string, ref: string | null, url: string | null): OpenWay {
  if ((kind === "message" || kind === "mail") && ref && linkTargetOf(ref)) return "conversation"
  if (kind === "meeting" && ref?.startsWith("meeting:")) return "meeting"
  if (kind === "document" && ref?.startsWith("document:")) return "document"
  if ((kind === "deal" || kind === "lead") && ref?.startsWith(`${kind}:`)) return "card"
  if (kind === "note" && ref?.startsWith("note:")) return "note"
  return url ? "link" : "detail"
}

const tagsOf = (v: unknown) =>
  Array.isArray(v) ? v.filter((t): t is string => typeof t === "string" && !!t.trim()) : []

/** One hit of wcat's `search all` as the window shows it, in the order wcat ranked it. */
export function quickHit(hit: Record<string, unknown>, index: number): QuickHit {
  const row = hitRow(hit, index)
  const kind = str(hit.kind) ?? "other"
  const ref = str(hit.ref)
  const url = web(hit.url)
  const account = str(hit.account)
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
    source: sourceOf(str(hit.provider), account, row.tool),
    account,
    tags: tagsOf(hit.tags),
    identities: [],
  }
}

/**
 * One person of wcat's `search people`. Only a linked `person:` opens in Contacts; a `contact:` never linked to a
 * person has no card there, so it stays in the detail pane.
 */
export function quickPerson(item: Record<string, unknown>, index: number): QuickHit {
  const ref = str(item.ref)
  const identities = (Array.isArray(item.identities) ? item.identities : []).flatMap((raw): QuickIdentity[] => {
    const i = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}
    const provider = str(i.provider)
    return provider
      ? [{ source: sourceOf(provider, null, null) ?? provider, name: str(i.name), username: str(i.username) }]
      : []
  })
  const handles = identities.map((i) => (i.username ? `@${i.username}` : i.name)).filter((h): h is string => !!h)
  return {
    key: ref ?? `person#${index}`,
    kind: "person",
    ref,
    title: str(item.name) ?? handles[0] ?? null,
    who: null,
    fromMe: false,
    when: null,
    text: [...new Set(handles)].join(", ") || null,
    url: null,
    way: ref?.startsWith("person:") ? "person" : "detail",
    source: identities[0]?.source ?? null,
    account: null,
    tags: tagsOf(item.tags),
    identities,
  }
}

/** The window's groups, in the order they stand. */
export const GROUPS = ["people", "messages", "mail", "notes", "meetings", "records", "tasks", "other"] as const
export type Group = (typeof GROUPS)[number]

const GROUP_OF: Record<string, Group> = {
  person: "people",
  message: "messages",
  mail: "mail",
  note: "notes",
  document: "notes",
  crm_file: "notes",
  meeting: "meetings",
  event: "meetings",
  deal: "records",
  lead: "records",
  invoice: "records",
  payment: "records",
  order: "records",
  contract: "records",
  subscription: "records",
  product: "records",
  wallet: "records",
  issue: "tasks",
  project: "tasks",
  issue_comment: "tasks",
}

const groupOf = (kind: string): Group => GROUP_OF[kind] ?? "other"

/** How many hits a group shows before its "more" row. */
export const PER_GROUP = 3

/** A row of the list: a hit, or the row that shows the rest of a group. */
export type QuickRow =
  | { kind: "hit"; key: string; hit: QuickHit }
  | { kind: "more"; key: string; group: Group; count: number }

export type QuickGroup = { group: Group; rows: QuickRow[] }

const moreKey = (group: Group) => `more:${group}`

/**
 * The hits in groups, in `order` (the groups as they first appeared, so a group a later answer brings goes below the
 * ones on screen), each in wcat's ranking, cut to `PER_GROUP` unless the owner opened it.
 */
export function groupHits(
  people: readonly QuickHit[],
  hits: readonly QuickHit[],
  order: readonly Group[],
  expanded: readonly Group[],
): QuickGroup[] {
  const byGroup = new Map<Group, QuickHit[]>()
  for (const hit of [...people, ...hits]) {
    const group = groupOf(hit.kind)
    byGroup.set(group, [...(byGroup.get(group) ?? []), hit])
  }
  const seen = ["people" as Group, ...order.filter((g) => g !== "people")]
  const groups = [...seen, ...GROUPS.filter((g) => !seen.includes(g))]
  return groups.flatMap((group) => {
    const all = byGroup.get(group) ?? []
    if (all.length === 0) return []
    const open = expanded.includes(group) || all.length <= PER_GROUP + 1
    const shown = open ? all : all.slice(0, PER_GROUP)
    const rows: QuickRow[] = shown.map((hit) => ({ kind: "hit", key: hit.key, hit }))
    if (!open) rows.push({ kind: "more", key: moreKey(group), group, count: all.length - shown.length })
    return [{ group, rows }]
  })
}

/** The groups of `hits` in the order their first hit ranks. */
export function groupOrder(hits: readonly QuickHit[]): Group[] {
  return [...new Set(hits.map((h) => groupOf(h.kind)))]
}

/**
 * A later answer for the same words (with meaning, after the typing answer or on Enter): the rows on screen keep
 * their places, and hits only the later answer found go after them, so nothing moves under the cursor.
 */
export function mergeHits(shown: readonly QuickHit[], next: readonly QuickHit[]): QuickHit[] {
  const keys = new Set(shown.map((h) => h.key))
  return [...shown, ...next.filter((h) => !keys.has(h.key))]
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
