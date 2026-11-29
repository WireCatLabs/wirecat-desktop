import { act } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// The catalog has no typing flag until cli-core ships wcat's quick mode; this is the window once it has one.
vi.mock("@/domain/quick-search", async (actual) => ({
  ...(await actual<typeof import("@/domain/quick-search")>()),
  HAS_TYPING_MODE: true,
}))

import { platform } from "@/platform/bridge"
import type { SearchAnswer } from "@/platform/search-schemas"
import { PAUSE_MS, TYPING_MS, useQuickSearch, viewOf } from "./store"

const answer = (...hits: Record<string, unknown>[]): SearchAnswer => ({
  kind: "hits",
  hits,
  hasMore: false,
  paged: false,
  notes: [],
  total: null,
  coverage: null,
})
const note = (ref: string) => ({ kind: "note", ref, title: null, timestamp: null, excerpt: ref })
const message = (ref: string) => ({ kind: "message", ref, provider: "telegram", title: "Chat", excerpt: ref })
const keys = () => viewOf(useQuickSearch.getState()).rows.map((r) => r.key)
const settle = () => act(() => vi.advanceTimersByTimeAsync(PAUSE_MS * 2))

describe("the quick search store with wcat's typing mode", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useQuickSearch.setState({ open: true })
    useQuickSearch.getState().type("")
    vi.spyOn(platform, "quickPeople").mockResolvedValue(answer())
  })
  afterEach(async () => {
    await settle()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("asks the words as typed first, then with meaning after a pause, keeping one question of each kind running", async () => {
    let finish: (a: SearchAnswer) => void = () => {}
    const ask = vi
      .spyOn(platform, "quickSearch")
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
      .mockResolvedValue(answer(note("note:3")))
    const { type } = useQuickSearch.getState()
    type("bud")
    type("budg")
    await act(() => vi.advanceTimersByTimeAsync(TYPING_MS))
    expect(ask).toHaveBeenCalledTimes(1)
    expect(ask).toHaveBeenLastCalledWith("budg", 30, true)

    type("budget")
    await act(() => vi.advanceTimersByTimeAsync(TYPING_MS))
    expect(ask).toHaveBeenCalledTimes(1)

    await act(async () => finish(answer(note("note:1"))))
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(ask).toHaveBeenCalledTimes(2)
    expect(ask).toHaveBeenLastCalledWith("budget", 30, true)
    expect(useQuickSearch.getState()).toMatchObject({ asked: "budget", full: false })

    await act(() => vi.advanceTimersByTimeAsync(PAUSE_MS))
    expect(ask).toHaveBeenCalledTimes(3)
    expect(ask).toHaveBeenLastCalledWith("budget", 30, false)
    expect(useQuickSearch.getState().full).toBe(true)
  })

  it("adds what meaning search found below the rows on screen, and the cursor stays on its row", async () => {
    vi.spyOn(platform, "quickSearch")
      .mockResolvedValueOnce(answer(message("msg:a"), message("msg:b")))
      .mockResolvedValueOnce(answer(note("note:9"), message("msg:c"), message("msg:b")))
    useQuickSearch.getState().type("harbour")
    await act(() => vi.advanceTimersByTimeAsync(TYPING_MS))
    useQuickSearch.getState().move(1)
    expect(useQuickSearch.getState().active).toBe("msg:b")

    await settle()
    expect(keys()).toEqual(["msg:a", "msg:b", "msg:c", "note:9"])
    expect(useQuickSearch.getState().active).toBe("msg:b")
  })

  it("searches with meaning at once on Enter with nothing to open", async () => {
    const ask = vi.spyOn(platform, "quickSearch").mockResolvedValue(answer())
    useQuickSearch.getState().type("harbour")
    await act(() => vi.advanceTimersByTimeAsync(TYPING_MS))
    useQuickSearch.getState().searchNow()
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(ask).toHaveBeenLastCalledWith("harbour", 30, false)
    expect(useQuickSearch.getState().full).toBe(true)
  })

  it("falls back to the search with meaning when wcat refuses the typing flag", async () => {
    const ask = vi
      .spyOn(platform, "quickSearch")
      .mockResolvedValueOnce({ kind: "old", message: "unknown option '--quick'" })
      .mockResolvedValue(answer(note("note:1")))
    useQuickSearch.getState().type("harbour")
    await act(() => vi.advanceTimersByTimeAsync(TYPING_MS + 1))
    expect(ask).toHaveBeenNthCalledWith(2, "harbour", 30, false)
    expect(keys()).toEqual(["note:1"])
    expect(useQuickSearch.getState().answer).toMatchObject({ kind: "hits" })
  })

  it("keeps the hits the words found when the search with meaning fails", async () => {
    vi.spyOn(platform, "quickSearch")
      .mockResolvedValueOnce(answer(message("msg:a")))
      .mockResolvedValueOnce({ kind: "failed", message: "no search model downloaded", candidates: [] })
    useQuickSearch.getState().type("harbour")
    await settle()
    expect(keys()).toEqual(["msg:a"])
    expect(useQuickSearch.getState().full).toBe(true)
  })
})
