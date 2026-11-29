import userEvent from "@testing-library/user-event"
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { useGlobalShortcutStore } from "@/features/settings/global-shortcut"
import { platform } from "@/platform/bridge"
import { useNav } from "@/shared/nav"
import { useOnboarding } from "@/shared/onboarding-store"
import { loadPages } from "@/testing/pages"
import { act, render, screen, waitFor, within } from "@/testing/render"
import { App } from "./App"

beforeAll(loadPages)

let press: () => void = () => {}

beforeEach(() => {
  useOnboarding.setState({ status: "done", open: false })
  vi.spyOn(platform, "listenQuickSearch").mockImplementation(async (onOpen) => {
    press = onOpen
  })
})

const field = () => screen.findByRole("combobox", { name: /Search messages, mail/ })

describe("quick search", () => {
  it("opens with Ctrl+K, finds as the owner types and opens a mail in its conversation", async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.keyboard("{Control>}k{/Control}")
    const input = await field()
    expect(input).toHaveFocus()

    const ask = vi.spyOn(platform, "quickSearch")
    await user.type(input, "ha")
    expect(await screen.findByText(/the search starts at 3 characters/)).toBeInTheDocument()
    expect(ask).not.toHaveBeenCalled()

    await user.type(input, "rbour launch")
    const list = await screen.findByRole("listbox", { name: "Results" })
    await waitFor(() => expect(within(list).getAllByRole("option").length).toBeGreaterThan(3))
    const [first, second] = within(list).getAllByRole("option")
    expect(first).toHaveAttribute("aria-selected", "true")
    expect(first).toHaveTextContent("Design crit")
    expect(first).toHaveTextContent("Ana Ruiz")

    await user.keyboard("{ArrowDown}")
    expect(second).toHaveAttribute("aria-selected", "true")
    expect(second).toHaveTextContent("Harbour launch: final budget")
    await user.keyboard("{Enter}")
    await waitFor(() => expect(useNav.getState().active).toBe("conversation"))
    await waitFor(() => expect(screen.queryByRole("combobox", { name: /Search messages, mail/ })).toBeNull())
  })

  it("keeps a hit WireCat has no page for in the detail pane, with its reference to copy", async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.keyboard("{Control>}[Slash]{/Control}")
    await user.type(await field(), "second venue")
    const list = await screen.findByRole("listbox", { name: "Results" })
    await waitFor(() => expect(within(list).getAllByRole("option")).toHaveLength(1))
    await user.keyboard("{Enter}")
    expect(await screen.findByText(/WireCat has no page for this yet/)).toBeInTheDocument()
    expect(screen.getByText("note:1")).toBeInTheDocument()
    expect(await field()).toBeInTheDocument()

    await user.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("combobox", { name: /Search messages, mail/ })).toBeNull())
  })

  it("stays shut over another dialog, so Enter never leaves a form the owner is filling", async () => {
    const user = userEvent.setup()
    render(<App />)
    const other = document.createElement("dialog")
    document.body.append(other)
    other.setAttribute("open", "")
    await user.keyboard("{Control>}k{/Control}")
    act(() => press())
    expect(screen.queryByRole("combobox", { name: /Search messages, mail/ })).toBeNull()
    other.remove()
  })

  it("comes up when the system-wide shortcut is pressed, and asks Rust for the saved one at start", async () => {
    const set = vi.spyOn(platform, "globalShortcutSet")
    render(<App />)
    await waitFor(() => expect(set).toHaveBeenCalledWith("CommandOrControl+Alt+Shift+Space"))
    act(() => press())
    expect(await field()).toBeInTheDocument()
  })

  it("says in Settings when the system holds the shortcut, and how to bind it on Wayland", async () => {
    vi.spyOn(platform, "globalShortcutSet").mockRejectedValueOnce(new Error("HotKey already registered"))
    render(<App />)
    act(() => useNav.getState().go("settings"))
    expect(await screen.findByText(/taken by the system or another app/)).toBeInTheDocument()

    vi.spyOn(platform, "globalShortcutSet").mockResolvedValue({
      kind: "unsupported",
      command: "/opt/wirecat --quick-search",
    })
    await act(() => useGlobalShortcutStore.getState().set("CommandOrControl+Alt+Shift+Space"))
    expect(await screen.findByText("/opt/wirecat --quick-search")).toBeInTheDocument()
  })
})
