import userEvent from "@testing-library/user-event"
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { usePeople } from "@/features/people/store"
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

const field = () => screen.findByRole("combobox", { name: /Search people, messages, mail/ })
const gone = () => screen.queryByRole("combobox", { name: /Search people, messages, mail/ })
const group = (list: HTMLElement, name: string) => within(list).getByRole("group", { name })

describe("quick search", () => {
  it("opens with Ctrl+K, finds in groups as the owner types and opens a mail in its conversation", async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.keyboard("{Control>}k{/Control}")
    const input = await field()
    expect(input).toHaveFocus()

    const ask = vi.spyOn(platform, "quickSearch")
    await user.type(input, "ha")
    expect(await screen.findByText(/People show from the first letter/)).toBeInTheDocument()
    expect(ask).not.toHaveBeenCalled()

    await user.type(input, "rbour launch")
    await waitFor(() => expect(screen.getAllByRole("group").length).toBeGreaterThan(3))
    const list = screen.getByRole("listbox", { name: "Results" })
    expect(ask).toHaveBeenLastCalledWith("harbour launch", 30, false)
    const messages = group(list, "Messages")
    const [first] = within(messages).getAllByRole("option")
    expect(first).toHaveAttribute("aria-selected", "true")
    expect(first).toHaveTextContent("Design crit")
    expect(first).toHaveTextContent("Ana Ruiz")
    expect(first).toHaveTextContent("Telegram")
    expect(within(messages).getAllByRole("option")).toHaveLength(4)
    expect(within(messages).getByText("Show 3 more")).toBeInTheDocument()

    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{Enter}")
    await waitFor(() => expect(within(messages).getAllByRole("option")).toHaveLength(6))
    expect(within(messages).getAllByRole("option")[3]).toHaveAttribute("aria-selected", "true")

    const budget = within(group(list, "Mail")).getByRole("option")
    expect(budget).toHaveTextContent("Harbour launch: final budget")
    expect(budget).toHaveTextContent("Email")
    await user.hover(budget)
    await user.keyboard("{Enter}")
    await waitFor(() => expect(useNav.getState().active).toBe("conversation"))
    await waitFor(() => expect(gone()).toBeNull())
  })

  it("finds people from the first letters and opens one in Contacts", async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.keyboard("{Control>}k{/Control}")
    await user.type(await field(), "le")
    const list = await screen.findByRole("listbox", { name: "Results" })
    const lena = await within(group(list, "People")).findByRole("option")
    expect(lena).toHaveTextContent("Lena Ortiz")
    expect(lena).toHaveTextContent("@lena_o")
    expect(screen.getByRole("button", { name: "Open in Contacts" })).toBeInTheDocument()
    await user.keyboard("{Enter}")
    await waitFor(() => expect(useNav.getState().active).toBe("people"))
    expect(usePeople.getState().open).toBe("person:7")
    await waitFor(() => expect(gone()).toBeNull())
  })

  it("keeps the internal reference of a contact with no person behind Details", async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.keyboard("{Control>}k{/Control}")
    await user.type(await field(), "harb")
    const list = await screen.findByRole("listbox", { name: "Results" })
    const events = await within(group(list, "People")).findByRole("option", { name: /Harbour Events/ })
    await user.hover(events)
    expect(await screen.findByText(/not linked to a person yet/)).toBeInTheDocument()
    expect(screen.queryByText("contact:telegram/9001")).toBeNull()
    await user.click(screen.getByRole("button", { name: "Details" }))
    expect(await screen.findByText("contact:telegram/9001")).toBeInTheDocument()
  })

  it("reads a note in the window and goes back to the results", async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.keyboard("{Control>}[Slash]{/Control}")
    await user.type(await field(), "second venue")
    const list = await screen.findByRole("listbox", { name: "Results" })
    await waitFor(() => expect(within(group(list, "Notes and documents")).getAllByRole("option")).toHaveLength(2))
    expect(within(group(list, "Notes and documents")).getAllByRole("option")[0]).toHaveAttribute(
      "aria-selected",
      "true",
    )
    expect(screen.queryByText("note:1")).toBeNull()
    await user.click(screen.getByRole("button", { name: "Details" }))
    expect(await screen.findByText("note:1")).toBeInTheDocument()
    await user.click(await field())
    await user.keyboard("{Enter}")
    const reader = await screen.findByRole("region", { name: "Harbour launch plan" })
    expect(await within(reader).findByText(/Pilot with two clinics/)).toBeInTheDocument()
    expect(within(reader).getByRole("button", { name: "Open the file" })).toBeInTheDocument()

    await user.keyboard("{Escape}")
    expect(await screen.findByRole("listbox", { name: "Results" })).toBeInTheDocument()
    expect(await field()).toBeInTheDocument()
    await user.keyboard("{Escape}")
    await waitFor(() => expect(gone()).toBeNull())
  })

  it("stays shut over another dialog, so Enter never leaves a form the owner is filling", async () => {
    const user = userEvent.setup()
    render(<App />)
    const other = document.createElement("dialog")
    document.body.append(other)
    other.setAttribute("open", "")
    await user.keyboard("{Control>}k{/Control}")
    act(() => press())
    expect(gone()).toBeNull()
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
