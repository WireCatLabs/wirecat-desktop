import { act } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { platform } from "@/platform/bridge"
import type { SearchAnswer } from "@/platform/search-schemas"
import { TYPING_MS, useQuickSearch } from "./store"

const answer = (ref: string): SearchAnswer => ({
  kind: "hits",
  hits: [{ kind: "note", ref, title: null, timestamp: null, excerpt: ref }],
  hasMore: false,
  paged: false,
  notes: [],
  total: null,
  coverage: null,
})

describe("the quick search store", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useQuickSearch.setState({ open: true })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("asks nothing for one or two characters", async () => {
    const ask = vi.spyOn(platform, "quickSearch")
    useQuickSearch.getState().type("bu")
    await act(() => vi.advanceTimersByTimeAsync(TYPING_MS * 2))
    expect(ask).not.toHaveBeenCalled()
  })

  it("waits for a pause, keeps one question running and asks the newest words after it", async () => {
    let finish: (a: SearchAnswer) => void = () => {}
    const ask = vi
      .spyOn(platform, "quickSearch")
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
      .mockResolvedValue(answer("note:3"))
    const { type } = useQuickSearch.getState()
    type("bud")
    type("budg")
    await act(() => vi.advanceTimersByTimeAsync(TYPING_MS))
    expect(ask).toHaveBeenCalledTimes(1)
    expect(ask).toHaveBeenLastCalledWith("budg", 20)

    type("budget")
    await act(() => vi.advanceTimersByTimeAsync(TYPING_MS))
    expect(ask).toHaveBeenCalledTimes(1)

    await act(async () => finish(answer("note:1")))
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(ask).toHaveBeenCalledTimes(2)
    expect(ask).toHaveBeenLastCalledWith("budget", 20)
    const shown = useQuickSearch.getState()
    expect(shown.asked).toBe("budget")
    expect(shown.answer).toMatchObject({ kind: "hits", hits: [{ ref: "note:3" }] })
  })

  it("says a failed call in a line and keeps the words", async () => {
    vi.spyOn(platform, "quickSearch").mockRejectedValue(new Error("wcat is not installed"))
    useQuickSearch.getState().type("harbour")
    await act(() => vi.advanceTimersByTimeAsync(TYPING_MS))
    expect(useQuickSearch.getState()).toMatchObject({ error: "wcat is not installed", query: "harbour", answer: null })
  })
})
