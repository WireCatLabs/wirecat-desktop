import { delay } from "./mock-delay"
import { failIfMemoFails } from "./mock-memo"
import type { SearchAnswer } from "./search-schemas"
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
    kind: "message",
    ref: "msg:whatsapp/7/34600555019/880",
    provider: "whatsapp",
    account: "work",
    title: "K. Semenov",
    timestamp: hoursAgo(5),
    excerpt: "Can we move the harbour launch dinner to 8? The boat is late",
    sender_name: "K. Semenov",
    sender_is_me: false,
  },
  {
    kind: "message",
    ref: "msg:max/5/9020/311",
    provider: "max",
    account: "personal",
    title: "Лена Ортис",
    timestamp: hoursAgo(9),
    excerpt: "Harbour launch photos are in the shared folder",
    sender_name: null,
    sender_is_me: true,
  },
  {
    kind: "message",
    ref: "msg:telegram/1/77/39",
    provider: "telegram",
    account: "1",
    title: "Design crit",
    timestamp: hoursAgo(28),
    excerpt: "Printed the harbour launch posters, 40 copies",
    sender_name: "Tom Becker",
    sender_is_me: false,
  },
  {
    kind: "message",
    ref: "msg:telegram/1/77/12",
    provider: "telegram",
    account: "1",
    title: "Design crit",
    timestamp: hoursAgo(70),
    excerpt: "First draft of the harbour launch invite, comments welcome",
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

// Found only by meaning search, so they come with the answer after the pause and join the list below what it shows.
const BY_MEANING: Record<string, unknown>[] = [
  {
    kind: "message",
    ref: "msg:telegram/1/2/30",
    provider: "telegram",
    account: "1",
    title: "Pier 4 crew",
    timestamp: hoursAgo(14),
    excerpt: "The opening at the pier needs two more volunteers on Saturday",
    sender_name: "Lena Ortiz",
    sender_is_me: false,
    found_by: ["meaning"],
  },
  {
    kind: "note",
    ref: "note:2",
    provider: "notes",
    account: "vault-1",
    title: "Venue options",
    timestamp: hoursAgo(300),
    excerpt: "Waterfront venues for the opening: Pier 4, the old customs house",
    found_by: ["meaning"],
  },
]

// `search people`: every word starts a word of the name or the handle. person:7 and person:4 have cards in Contacts.
const PEOPLE: Record<string, unknown>[] = [
  {
    ref: "person:7",
    name: "Lena Ortiz",
    identities: [
      { ref: "identity:1", provider: "telegram", account: "1", id: "4411", name: "Lena", username: "lena_o" },
      { ref: "identity:2", provider: "email", account: "personal", id: "lena@example.org", name: null, username: null },
    ],
  },
  {
    ref: "person:4",
    name: "Kai Moreno",
    identities: [
      {
        ref: "identity:3",
        provider: "email",
        account: "work",
        id: "kai@example.com",
        name: "Kai Moreno",
        username: null,
      },
    ],
  },
  {
    ref: "contact:telegram/9001",
    name: "Harbour Events",
    identities: [
      {
        ref: "identity:4",
        provider: "telegram",
        account: "1",
        id: "9001",
        name: "Harbour Events",
        username: "harbour_events",
      },
    ],
  },
]

const textOf = (hit: Record<string, unknown>) =>
  [hit.title, hit.excerpt, hit.sender_name].filter((t) => typeof t === "string").join(" ")
const matches = (hit: Record<string, unknown>, words: string[]) =>
  words.every((w) => textOf(hit).toLowerCase().includes(w))
const meant = (hit: Record<string, unknown>, words: string[]) =>
  words.some((w) => ["harbour", "launch", "venue"].includes(w)) && !matches(hit, words)
const nameStarts = (person: Record<string, unknown>, words: string[]) => {
  const names = [person.name, ...(person.identities as Record<string, unknown>[]).map((i) => i.username)]
  const starts = names
    .filter((n) => typeof n === "string")
    .flatMap((n) => (n as string).toLowerCase().split(/[^\p{L}\p{N}]+/u))
  return words.every((w) => starts.some((s) => s.startsWith(w)))
}
const wordsOf = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean)
const found = (hits: Record<string, unknown>[]): SearchAnswer => ({
  kind: "hits",
  hits,
  hasMore: false,
  paged: false,
  notes: [],
  total: null,
  coverage: null,
})

/**
 * `?quick=empty` finds nothing, `?quick=fail` is a failed call, `?quick=old` a wcat from before `search all`.
 */
export const quickSearchMock: Pick<
  Platform,
  "quickSearch" | "quickPeople" | "listenQuickSearch" | "globalShortcutSet"
> = {
  async quickSearch(query, limit, typing) {
    // Meaning search reads the whole store, so it takes longer than the words alone.
    await delay(typing ? 200 : 450)
    failIfMemoFails()
    const mode = params.get("quick")
    if (mode === "fail") throw new Error("wcat stopped after 45 s")
    if (mode === "old") return { kind: "old", message: "unknown command 'all'" }
    if (mode === "empty") return found([])
    const words = wordsOf(query)
    const byWords = HITS.filter((h) => matches(h, words))
    const byMeaning = typing ? [] : BY_MEANING.filter((h) => meant(h, words))
    return found([...byWords, ...byMeaning].slice(0, limit))
  },
  async quickPeople(query, limit) {
    await delay(120)
    failIfMemoFails()
    const mode = params.get("quick")
    if (mode === "fail" || mode === "empty") return found([])
    return found(PEOPLE.filter((p) => nameStarts(p, wordsOf(query))).slice(0, limit))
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
