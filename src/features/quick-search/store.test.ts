import { act } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// A catalog with no typing flag: the window then asks the full search alone.
vi.mock("@/domain/quick-search", async (actual) => ({
  ...(await actual<typeof import("@/domain/quick-search")>()),
  HAS_TYPING_MODE: false,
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
const keys = () => viewOf(useQuickSearch.getState()).rows.map((r) => r.key)
const settle = () => act(() => vi.advanceTimersByTimeAsync(PAUSE_MS * 2))

describe("the quick search store without wcat's typing mode", () => {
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

  it("asks the full search once per pause while typing, one question at a time, the newest words after it", async () => {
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
    expect(ask).toHaveBeenLastCalledWith("budg", 30, false)

    type("budget")
    await act(() => vi.advanceTimersByTimeAsync(PAUSE_MS))
    expect(ask).toHaveBeenCalledTimes(1)

    await act(async () => finish(answer(note("note:1"))))
    await settle()
    expect(ask).toHaveBeenCalledTimes(2)
    expect(ask).toHaveBeenLastCalledWith("budget", 30, false)
    expect(useQuickSearch.getState()).toMatchObject({ asked: "budget", full: true })
    expect(keys()).toEqual(["note:3"])
  })

  it("says a failed call in a line and keeps the words", async () => {
    vi.spyOn(platform, "quickSearch").mockRejectedValue(new Error("wcat is not installed"))
    useQuickSearch.getState().type("harbour")
    await act(() => vi.advanceTimersByTimeAsync(TYPING_MS))
    expect(useQuickSearch.getState()).toMatchObject({ error: "wcat is not installed", query: "harbour", answer: null })
  })
})
