import { create } from "zustand"
import {
  type Group,
  groupHits,
  groupOrder,
  HAS_TYPING_MODE,
  mergeHits,
  type QuickGroup,
  type QuickHit,
  type QuickRow,
  queryState,
  quickHit,
  quickPerson,
  step,
} from "@/domain/quick-search"
import { platform } from "@/platform/bridge"
import type { SourceContext } from "@/platform/memory-schemas"
import type { SearchAnswer } from "@/platform/search-schemas"
import { errorText } from "@/shared/errors"

const LIMIT = 30
const PEOPLE_LIMIT = 8
/** How long typing pauses before wcat is asked: short enough to feel live, long enough to skip most keys. */
export const TYPING_MS = 250
/** With wcat's typing mode, a pause this long means the owner stopped typing, so the search with meaning runs. */
export const PAUSE_MS = 600

type Mode = "typing" | "full"

type Answer =
  | { kind: "hits"; hits: QuickHit[]; order: Group[]; notes: string[] }
  | { kind: "old"; message: string }
  | { kind: "failed"; message: string }

type Reading =
  | { state: "loading"; hit: QuickHit }
  | { state: "ready"; hit: QuickHit; note: Extract<SourceContext, { kind: "note" }> }
  | { state: "failed"; hit: QuickHit; message: string }

type State = {
  open: boolean
  query: string
  /** The query the shown answer is for, so a newer one is never painted under older words. */
  asked: string | null
  answer: Answer | null
  /** Whether the shown answer includes meaning search, or only the words as typed. */
  full: boolean
  /** The people found for `peopleAsked`; a failed or refused people search shows none. */
  people: QuickHit[]
  peopleAsked: string | null
  /** The call itself failed (wcat missing, stopped), as opposed to an answer wcat gave. */
  error: string | null
  loading: boolean
  /** The row under the cursor, by key, so it stays the same row when a later answer adds hits. */
  active: string | null
  expanded: Group[]
  /** A note opened in the window's reader. */
  reading: Reading | null
  show(): void
  close(): void
  type(query: string): void
  move(by: 1 | -1): void
  pick(key: string): void
  expand(group: Group): void
  /** Enter with nothing to open: the search with meaning, now. */
  searchNow(): void
  read(hit: QuickHit): Promise<void>
  stopReading(): void
  /** The read note's file in the system's app; rejects when it does not open. */
  openFile(): Promise<void>
}

/** The groups on screen and the rows the keys move through, top to bottom. */
export function viewOf(s: Pick<State, "answer" | "people" | "expanded" | "query" | "asked" | "peopleAsked">) {
  const hits = s.answer?.kind === "hits" && queryState(s.query) === "ready" ? s.answer.hits : []
  const order = s.answer?.kind === "hits" ? s.answer.order : []
  const groups: QuickGroup[] = groupHits(s.people, hits, order, s.expanded)
  const rows: QuickRow[] = groups.flatMap((g) => g.rows)
  return { groups, rows }
}

let typing: ReturnType<typeof setTimeout> | undefined
let pause: ReturnType<typeof setTimeout> | undefined
// One question of each kind at a time: memo's command server runs two calls at once, one `search all` and one
// `search people`. Keys typed meanwhile only leave the newest query, asked when the running one comes back.
let running = false
let waiting: Mode | null = null
let peopleRunning = false
let peopleWaiting = false

const hitsOf = (got: SearchAnswer) => (got.kind === "hits" ? got.hits.map(quickHit) : [])

export const useQuickSearch = create<State>((set, get) => {
  const firstRow = () => viewOf(get()).rows[0]?.key ?? null
  const keepActive = () => {
    const { rows } = viewOf(get())
    if (!rows.some((r) => r.key === get().active)) set({ active: rows[0]?.key ?? null })
  }

  async function ask(mode: Mode) {
    if (running) {
      waiting = mode
      return
    }
    const query = get().query.trim()
    if (!get().open || queryState(query) !== "ready") return
    running = true
    set({ loading: true })
    let fallback = false
    try {
      const got = await platform.quickSearch(query, LIMIT, mode === "typing")
      // A wcat that refuses the typing flag still searches with meaning: that answer stands in for both.
      fallback = mode === "typing" && HAS_TYPING_MODE && got.kind === "old"
      const s = get()
      if (!fallback && s.query.trim() === query && !(mode === "typing" && s.full && s.asked === query)) {
        const same = s.asked === query && s.answer?.kind === "hits"
        let answer: Answer
        // Meaning search may fail where the words alone found something (no search model yet): those hits stay.
        if (same && got.kind !== "hits" && s.answer) answer = s.answer
        else if (got.kind === "hits") {
          const next = hitsOf(got)
          const before = same && s.answer?.kind === "hits" ? s.answer : null
          const hits = before ? mergeHits(before.hits, next) : next
          const order = before ? [...new Set([...before.order, ...groupOrder(hits)])] : groupOrder(hits)
          answer = { kind: "hits", hits, order, notes: got.notes }
        } else {
          answer = got.kind === "old" ? { kind: "old", message: got.message } : { kind: "failed", message: got.message }
        }
        set({
          answer,
          asked: query,
          error: null,
          full: mode === "full" || !HAS_TYPING_MODE,
          ...(same ? {} : { expanded: [] }),
        })
        if (same) keepActive()
        else set({ active: firstRow() })
      }
    } catch (e) {
      const s = get()
      if (s.query.trim() === query) {
        const keep = s.asked === query && s.answer?.kind === "hits"
        set({ error: errorText(e), asked: query, ...(keep ? {} : { answer: null }) })
        keepActive()
      }
    } finally {
      running = false
      set({ loading: false })
    }
    if (fallback) {
      void ask("full")
      return
    }
    if (waiting) {
      const next = waiting
      waiting = null
      void ask(next)
    }
  }

  async function askPeople() {
    if (peopleRunning) {
      peopleWaiting = true
      return
    }
    const query = get().query.trim()
    if (!get().open || queryState(query) === "empty") return
    peopleRunning = true
    try {
      const got = await platform.quickPeople(query, PEOPLE_LIMIT)
      if (get().query.trim() === query) {
        const people = got.kind === "hits" ? got.hits.map(quickPerson) : []
        // A cursor the owner has not moved stays on the top row, which is now a person.
        const fresh = get().active === null || get().active === firstRow()
        set({ people, peopleAsked: query })
        if (fresh) set({ active: firstRow() })
        else keepActive()
      }
    } catch {
      // The other groups and their failure line still show; a people search that failed only finds nobody.
      if (get().query.trim() === query) set({ people: [], peopleAsked: query })
    } finally {
      peopleRunning = false
    }
    if (peopleWaiting) {
      peopleWaiting = false
      void askPeople()
    }
  }

  const schedule = (query: string) => {
    clearTimeout(typing)
    clearTimeout(pause)
    const state = queryState(query)
    if (state === "empty") return
    typing = setTimeout(() => {
      void askPeople()
      if (state === "ready") void ask(HAS_TYPING_MODE ? "typing" : "full")
    }, TYPING_MS)
    if (state === "ready" && HAS_TYPING_MODE) pause = setTimeout(() => void ask("full"), PAUSE_MS)
  }

  return {
    open: false,
    query: "",
    asked: null,
    answer: null,
    full: false,
    people: [],
    peopleAsked: null,
    error: null,
    loading: false,
    active: null,
    expanded: [],
    reading: null,
    // The last words stay, selected by the field, so the owner can search them again or type over them.
    show: () => {
      set({ open: true, reading: null })
      const query = get().query.trim()
      if (queryState(query) === "empty") return
      if (get().peopleAsked !== query) void askPeople()
      if (queryState(query) === "ready" && (get().asked !== query || !get().full)) void ask("full")
    },
    close: () => {
      clearTimeout(typing)
      clearTimeout(pause)
      set({ open: false, reading: null })
    },
    type(query) {
      set({ query, reading: null })
      const state = queryState(query)
      if (state === "empty")
        set({ answer: null, asked: null, people: [], peopleAsked: null, error: null, active: null })
      else if (state === "short") set({ answer: null, asked: null, error: null })
      schedule(query)
    },
    move(by) {
      const { rows } = viewOf(get())
      const at = rows.findIndex((r) => r.key === get().active)
      set({ active: (at === -1 ? rows[0] : rows[step(at, rows.length, by)])?.key ?? null })
    },
    pick: (active) => set({ active }),
    expand(group) {
      const { rows } = viewOf(get())
      const at = rows.findIndex((r) => r.key === get().active)
      set({ expanded: [...get().expanded, group] })
      // The cursor goes to the first hit the row revealed, where "more" stood.
      const next = viewOf(get()).rows[at]
      if (next) set({ active: next.key })
    },
    searchNow() {
      clearTimeout(typing)
      clearTimeout(pause)
      if (queryState(get().query) === "ready") void ask("full")
    },
    async read(hit) {
      if (!hit.ref) return
      set({ reading: { state: "loading", hit } })
      try {
        const got = await platform.memorySourceContext(hit.ref)
        if (get().reading?.hit.key !== hit.key) return
        set({
          reading: got.kind === "note" ? { state: "ready", hit, note: got } : { state: "failed", hit, message: "" },
        })
      } catch (e) {
        if (get().reading?.hit.key === hit.key) set({ reading: { state: "failed", hit, message: errorText(e) } })
      }
    },
    stopReading: () => set({ reading: null }),
    async openFile() {
      const ref = get().reading?.hit.ref
      if (ref) await platform.memoryOpenSource(ref)
    },
  }
})
