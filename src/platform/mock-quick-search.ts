import { delay } from "./mock-delay"
import { failIfMemoFails } from "./mock-memo"
import type { Platform } from "./types"

const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search)

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()

// Every kind wcat's `search all` gives, each with the fields its JSON carries, so Enter takes each one its own way.
const HITS: Record<string, unknown>[] = [
  {
    kind: "message",
    ref: "msg:telegram/1/77/42",
    provider: "telegram",
    account: "1",
    title: "Design crit",
    timestamp: hoursAgo(2),
    excerpt: "Harbour launch moves to the 14th, the venue confirmed this morning",
    sender_name: "Ana Ruiz",
    sender_is_me: false,
  },
  {
    kind: "mail",
    ref: "msg:email/owner%40example.com/5005/6006",
    provider: "mail",
    account: "owner@example.com",
    title: "Harbour launch: final budget",
    timestamp: hoursAgo(26),
    excerpt: "Attached is the final budget for the harbour launch, signed by finance",
    sender_name: "Kai Moreno",
    sender_is_me: false,
  },
  {
    kind: "meeting",
    ref: "meeting:4/77",
    provider: "zoom",
    account: "work",
    title: "Weekly sync",
    timestamp: hoursAgo(50),
    excerpt: "…so the harbour launch date depends on the permit, we'll know by Friday",
    offset_ms: 754_000,
    scope: "transcript",
  },
  {
    kind: "document",
    ref: "document:40",
    provider: "google-drive",
    account: "work",
    title: "Harbour launch plan",
    timestamp: hoursAgo(80),
    excerpt: "Timeline, owners and the launch checklist",
    url: "https://docs.example.com/d/harbour-plan",
  },
  {
    kind: "note",
    ref: "note:1",
    provider: "notes",
    account: "internal",
    title: null,
    timestamp: hoursAgo(120),
    excerpt: "Harbour launch: ask Ana about the second venue, book travel before the 1st",
  },
  {
    kind: "event",
    ref: "event:665",
    provider: "google-calendar",
    account: "work",
    title: "Harbour launch rehearsal",
    timestamp: hoursAgo(-30),
    excerpt: "Pier 4, bring the printed run of show",
    url: "https://calendar.example.com/event?eid=665",
  },
  {
    kind: "deal",
    ref: "deal:1",
    provider: "crm",
    account: "internal",
    title: "Harbour Co. sponsorship",
    timestamp: hoursAgo(200),
    excerpt: "Sponsorship for the harbour launch, proposal sent",
  },
]

const matches = (hit: Record<string, unknown>, words: string[]) => {
  const text = [hit.title, hit.excerpt, hit.sender_name].filter((t) => typeof t === "string").join(" ")
  return words.every((w) => text.toLowerCase().includes(w))
}

/** `?quick=empty` finds nothing, `?quick=fail` is a failed call, `?quick=old` a wcat from before `search all`. */
export const quickSearchMock: Pick<Platform, "quickSearch" | "listenQuickSearch" | "globalShortcutSet"> = {
  async quickSearch(query, limit) {
    await delay(250)
    failIfMemoFails()
    const mode = params.get("quick")
    if (mode === "fail") throw new Error("wcat stopped after 45 s")
    if (mode === "old") return { kind: "old", message: "unknown command 'all'" }
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const hits = mode === "empty" ? [] : HITS.filter((h) => matches(h, words)).slice(0, limit)
    return { kind: "hits", hits, hasMore: false, paged: false, notes: [], total: null, coverage: null }
  },
  async listenQuickSearch(onOpen) {
    // `?quick-open=1` stands for the system-wide shortcut pressed once the window is up.
    if (params.get("quick-open")) setTimeout(onOpen, 600)
  },
  async globalShortcutSet(shortcut) {
    await delay(100)
    if (shortcut === null) return { kind: "off" }
    if (params.get("shortcut") === "wayland")
      return { kind: "unsupported", command: "/home/you/.local/bin/wirecat-desktop --quick-search" }
    if (params.get("shortcut") === "taken") throw new Error("the system or another app holds this shortcut")
    return { kind: "on", shortcut }
  },
}
