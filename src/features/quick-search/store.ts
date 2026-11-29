import { create } from "zustand"
import { type QuickHit, queryState, quickHit, step } from "@/domain/quick-search"
import { platform } from "@/platform/bridge"
import { errorText } from "@/shared/errors"

export const LIMIT = 20
/** How long typing pauses before wcat is asked: short enough to feel live, long enough to skip most keys. */
export const TYPING_MS = 180

type Answer =
  | { kind: "hits"; hits: QuickHit[]; notes: string[] }
  | { kind: "old"; message: string }
  | { kind: "failed"; message: string }

type State = {
  open: boolean
  query: string
  /** The query the shown answer is for, so a newer one is never painted under older words. */
  asked: string | null
  answer: Answer | null
  /** The call itself failed (wcat missing, stopped), as opposed to an answer wcat gave. */
  error: string | null
  loading: boolean
  active: number
  show(): void
  close(): void
  type(query: string): void
  move(by: 1 | -1): void
  pick(index: number): void
}

let typing: ReturnType<typeof setTimeout> | undefined
// One question at a time: memo's command server runs two calls at once, and a page may need the other. Keys typed
// meanwhile only leave the newest query, asked when the running one comes back.
let running = false
let waiting = false

export const useQuickSearch = create<State>((set, get) => {
  async function ask() {
    if (running) {
      waiting = true
      return
    }
    const query = get().query.trim()
    if (!get().open || queryState(query) !== "ready") return
    running = true
    set({ loading: true })
    try {
      const got = await platform.quickSearch(query, LIMIT)
      if (get().query.trim() === query) {
        const answer: Answer =
          got.kind === "hits"
            ? { kind: "hits", hits: got.hits.map(quickHit), notes: got.notes }
            : got.kind === "old"
              ? { kind: "old", message: got.message }
              : { kind: "failed", message: got.message }
        set({ answer, asked: query, error: null, active: 0 })
      }
    } catch (e) {
      if (get().query.trim() === query) set({ answer: null, asked: query, error: errorText(e) })
    } finally {
      running = false
      set({ loading: false })
    }
    if (waiting) {
      waiting = false
      void ask()
    }
  }

  return {
    open: false,
    query: "",
    asked: null,
    answer: null,
    error: null,
    loading: false,
    active: 0,
    // The last words stay, selected by the field, so the owner can search them again or type over them.
    show: () => {
      set({ open: true })
      if (queryState(get().query) === "ready" && get().asked !== get().query.trim()) void ask()
    },
    close: () => {
      clearTimeout(typing)
      set({ open: false })
    },
    type(query) {
      clearTimeout(typing)
      set({ query })
      if (queryState(query) !== "ready") {
        set({ answer: null, asked: null, error: null, active: 0 })
        return
      }
      typing = setTimeout(() => void ask(), TYPING_MS)
    },
    move(by) {
      const answer = get().answer
      const count = answer?.kind === "hits" ? answer.hits.length : 0
      set({ active: step(get().active, count, by) })
    },
    pick: (active) => set({ active }),
  }
})
