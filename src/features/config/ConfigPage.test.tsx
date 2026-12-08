import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useLanguage } from "@/i18n"
import { platform } from "@/platform/bridge"
import { useTools } from "@/shared/tools-store"
import { act, fireEvent, render, screen, waitFor, within } from "@/testing/render"
import { ConfigPage } from "./ConfigPage"
import { findAll } from "./JsonEditor"
import { useConfig } from "./store"

beforeEach(() => {
  localStorage.clear()
})
afterEach(() => vi.restoreAllMocks())

const edit = (text: string, change: (doc: Record<string, unknown>) => void) => {
  const doc = JSON.parse(text)
  change(doc)
  return JSON.stringify(doc, null, 2)
}

const installed = { tg: [{ path: "~/bin/tg", version: "0.88.0", manager: "pnpm", problem: null }], zm: [] }

describe("Config", () => {
  it("opens on the first installed tool's defaults, then on the view chosen last", async () => {
    const user = userEvent.setup()
    useTools.setState({ installs: installed })
    const { unmount } = render(<ConfigPage />)
    await waitFor(() => expect(screen.getByRole("radio", { name: "Defaults (all profiles)" })).toBeChecked())
    await user.click(await screen.findByRole("radio", { name: "work" }))
    unmount()
    render(<ConfigPage />)
    await waitFor(() => expect(screen.getByRole("radio", { name: "work" })).toBeChecked())
  })

  it("lists the defaults before the profiles", async () => {
    useTools.setState({ installs: installed })
    render(<ConfigPage />)
    await screen.findByRole("radio", { name: "work" })
    const group = screen.getByRole("group", { name: "Profile" })
    const radio = (name: string) => within(group).getByRole("radio", { name })
    expect(within(group).getAllByRole("radio")).toEqual([
      radio("Defaults (all profiles)"),
      radio("personal"),
      radio("work"),
    ])
  })

  it("asks for the defaults without waiting for the profile list", async () => {
    vi.spyOn(platform, "listProfiles").mockReturnValue(new Promise(() => undefined))
    const show = vi.spyOn(platform, "settingsShow")
    void useConfig.getState().chooseTool("tg")
    await waitFor(() => expect(show).toHaveBeenCalledWith("tg", null))
  })

  it("waits for the profile list before opening a remembered profile", async () => {
    localStorage.setItem("wirecat.config.last", JSON.stringify({ targets: { tg: "work" } }))
    vi.spyOn(platform, "listProfiles").mockReturnValue(new Promise(() => undefined))
    const show = vi.spyOn(platform, "settingsShow")
    void useConfig.getState().chooseTool("tg")
    await Promise.resolve()
    expect(show).not.toHaveBeenCalled()
  })

  it("saves JSON edits through config set and stops at the first value the tool refuses", async () => {
    const user = userEvent.setup()
    render(<ConfigPage />)

    await user.click(within(screen.getByRole("group", { name: "Tool" })).getByRole("radio", { name: "Telegram" }))
    expect(screen.getByRole("tab", { name: "Settings" })).toBeInTheDocument()
    await user.click(await screen.findByRole("radio", { name: "work" }))
    expect(await screen.findByRole("switch", { name: /^record/ })).toBeInTheDocument()
    expect(screen.getByText(/WCTG_REQUESTS_PER_MINUTE/)).toBeInTheDocument()

    await user.click(screen.getByRole("tab", { name: "JSON" }))
    const editor = screen.getByRole("textbox", { name: "Settings as JSON" }) as HTMLTextAreaElement
    fireEvent.change(editor, {
      target: {
        value: edit(editor.value, (d) => {
          d.limit = "abc"
          d.record = false
        }),
      },
    })
    await user.click(screen.getByRole("button", { name: "Save" }))

    const progress = await screen.findByRole("list", { name: "Save progress" })
    expect(await within(progress).findByText("Refused")).toBeInTheDocument()
    expect(within(progress).getByText("Not tried")).toBeInTheDocument()
    expect((await screen.findAllByText(/limit takes a whole number/)).length).toBeGreaterThan(0)

    fireEvent.change(editor, { target: { value: edit(editor.value, (d) => (d.limit = 25)) } })
    await user.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(screen.getAllByText("Saved")).toHaveLength(2))
    await user.click(await screen.findByRole("button", { name: "Save" }))
    expect(await screen.findByText("Nothing is changed yet.")).toBeInTheDocument()
    expect(JSON.parse(editor.value)).toMatchObject({ limit: 25, record: false })
  })

  it("offers mail's sync window as choices, saves one through config set, and takes a typed date", async () => {
    const user = userEvent.setup()
    const set = vi.spyOn(platform, "settingsSet")
    render(<ConfigPage />)
    await user.click(within(screen.getByRole("group", { name: "Tool" })).getByRole("radio", { name: "Email" }))
    await user.click(await screen.findByRole("radio", { name: "Defaults (all profiles)" }))

    const window = await screen.findByRole("combobox", { name: "sync_since" })
    expect(window).toHaveTextContent("Last 30 days")
    expect(screen.getByText(/A wider window reads older mail on the next sync/)).toBeInTheDocument()
    await user.click(window)
    await user.click(screen.getByRole("option", { name: "Last year" }))
    await waitFor(() => expect(set).toHaveBeenCalledWith("email", null, true, "sync_since", "1y"))
    await waitFor(() => expect(screen.getByRole("combobox", { name: "sync_since" })).toHaveTextContent("Last year"))

    await user.click(screen.getByRole("combobox", { name: "sync_since" }))
    await user.click(screen.getByRole("option", { name: "Other…" }))
    const typed = screen.getByRole("textbox", { name: "sync_since" })
    expect(typed).toHaveFocus()
    await user.clear(typed)
    await user.type(typed, "2025-01-01{Enter}")
    await waitFor(() => expect(set).toHaveBeenCalledWith("email", null, true, "sync_since", "2025-01-01"))
    expect(await screen.findByRole("combobox", { name: "sync_since" })).toHaveTextContent("From 2025-01-01")
  })

  it("finds keys and values in the JSON and steps through the matches", async () => {
    const user = userEvent.setup()
    render(<ConfigPage />)
    await user.click(screen.getByRole("radio", { name: /Telegram/ }))
    await user.click(await screen.findByRole("radio", { name: "work" }))
    await screen.findByRole("switch", { name: /^record/ })
    await user.click(screen.getByRole("tab", { name: "JSON" }))
    const editor = screen.getByRole("textbox", { name: "Settings as JSON" }) as HTMLTextAreaElement
    const box = screen.getByRole("searchbox", { name: "Find in the JSON" })

    editor.focus()
    await user.keyboard("{Control>}f{/Control}")
    expect(box).toHaveFocus()

    const total = findAll(editor.value, "limit").length
    expect(total).toBeGreaterThan(0)
    await user.type(box, "LIMIT")
    expect(screen.getByText(`1 of ${total}`)).toBeInTheDocument()
    await user.keyboard("{Enter}")
    expect(screen.getByText(`${Math.min(2, total)} of ${total}`)).toBeInTheDocument()
    await user.keyboard("{Shift>}{Enter}{/Shift}")
    expect(screen.getByText(`1 of ${total}`)).toBeInTheDocument()

    await user.clear(box)
    await user.type(box, "no such key")
    expect(screen.getByText("No match")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Next match" })).toBeDisabled()
  })

  it("asks before dropping unsaved JSON when switching profile", async () => {
    const user = userEvent.setup()
    render(<ConfigPage />)
    await user.click(screen.getByRole("radio", { name: /Telegram/ }))
    await user.click(await screen.findByRole("radio", { name: "personal" }))
    await user.click(await screen.findByRole("tab", { name: "JSON" }))
    const editor = await screen.findByRole("textbox", { name: "Settings as JSON" })
    fireEvent.change(editor, { target: { value: "{ broken" } })

    await user.click(screen.getByRole("radio", { name: /Defaults/ }))
    const dialog = await screen.findByRole("dialog", { name: "Discard unsaved JSON changes?" })
    await user.click(within(dialog).getByRole("button", { name: "Keep editing" }))
    expect(screen.getByRole("radio", { name: "personal" })).toBeChecked()
  })

  it("keeps shared settings out of a profile's list", async () => {
    const user = userEvent.setup()
    render(<ConfigPage />)
    await user.click(screen.getByRole("radio", { name: /Telegram/ }))
    await user.click(await screen.findByRole("radio", { name: "work" }))
    const list = await screen.findByRole("list", { name: "Settings" })
    expect(within(list).getByText("limit")).toBeInTheDocument()
    expect(within(list).queryByText(/task_categories|phone_countries/)).not.toBeInTheDocument()
  })

  it("edits and removes a task category through config set without a profile or --defaults", async () => {
    const user = userEvent.setup()
    const set = vi.spyOn(platform, "settingsSet")
    const unset = vi.spyOn(platform, "settingsUnset")
    useTools.setState({ installs: installed })
    render(<ConfigPage />)
    await user.click(await screen.findByRole("radio", { name: "WireCat (shared)" }))
    const list = await screen.findByRole("list", { name: "Task categories" })
    expect(screen.getByText(/Read through/)).toHaveTextContent("tg 0.88.0")
    expect(screen.queryByRole("radio", { name: "work" })).not.toBeInTheDocument()

    await user.click(within(list).getByRole("button", { name: "Edit travel" }))
    const meaning = screen.getByRole("textbox", { name: "What it is for" })
    await user.clear(meaning)
    await user.type(meaning, "trips abroad")
    await user.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() =>
      expect(set).toHaveBeenCalledWith(
        "tg",
        null,
        false,
        "task_categories.travel",
        "trips abroad | flight, hotel, visa, билет, es:vuelo",
      ),
    )
    expect(await within(list).findByText("trips abroad")).toBeInTheDocument()

    await user.click(within(list).getByRole("button", { name: "Remove garden" }))
    await waitFor(() => expect(unset).toHaveBeenCalledWith("tg", null, false, "task_categories.garden"))
    expect(await screen.findByText(/Removed/)).toBeInTheDocument()
    expect(within(list).queryByText("garden")).not.toBeInTheDocument()
    expect(within(list).queryByRole("button", { name: "Remove other" })).not.toBeInTheDocument()
  })

  it("keeps Save and Format clickable: nothing changed says so, broken JSON marks the editor and puts the caret in it", async () => {
    const user = userEvent.setup()
    render(<ConfigPage />)
    await user.click(screen.getByRole("radio", { name: /Telegram/ }))
    await user.click(await screen.findByRole("radio", { name: "personal" }))
    await user.click(await screen.findByRole("tab", { name: "JSON" }))
    const editor = await screen.findByRole("textbox", { name: "Settings as JSON" })

    await user.click(screen.getByRole("button", { name: "Save" }))
    expect(screen.getByRole("alert")).toHaveTextContent("Nothing is changed yet.")
    expect(editor).toHaveFocus()
    act(() => useLanguage.setState({ choice: "ru" }))
    expect(screen.getByRole("alert")).toHaveTextContent("Пока ничего не изменено.")
    act(() => useLanguage.setState({ choice: "en" }))

    fireEvent.change(editor, { target: { value: "{ broken" } })
    const format = screen.getByRole("button", { name: "Format" })
    expect(format).toBeEnabled()
    format.focus()
    await user.click(format)
    expect(editor).toHaveFocus()
    expect(editor).toHaveAttribute("aria-invalid", "true")
    expect(editor).toHaveAccessibleDescription(/Not valid JSON from broken/)

    screen.getByRole("button", { name: "Save" }).focus()
    await user.click(screen.getByRole("button", { name: "Save" }))
    expect(editor).toHaveFocus()
  })

  it("turns an error already on screen into Russian when the language changes", async () => {
    const user = userEvent.setup()
    render(<ConfigPage />)
    await user.click(screen.getByRole("radio", { name: /Telegram/ }))
    await user.click(await screen.findByRole("radio", { name: "personal" }))
    await user.click(await screen.findByRole("tab", { name: "JSON" }))
    fireEvent.change(await screen.findByRole("textbox", { name: "Settings as JSON" }), {
      target: { value: "{ broken" },
    })
    expect(screen.getByText(/Not valid JSON from broken/)).toBeInTheDocument()

    act(() => useLanguage.setState({ choice: "ru" }))
    expect(screen.getByText("JSON не разбирается начиная с broken. Не пропущена ли запятая или кавычка?")).toBeVisible()
    expect(screen.getByRole("tab", { name: "Настройки" })).toBeInTheDocument()
    expect(screen.getByText("Строка 1")).toBeInTheDocument()
  })
})

describe("Config with no tool installed", () => {
  it("says to install a tool, links to Tools, and names the tools left out in the tip", async () => {
    const { useNav } = await import("@/shared/nav")
    const none = { tg: [], max: [], wa: [], zm: [], drive: [], gcal: [], memo: [], email: [] }
    useTools.setState({ installs: none })
    useNav.setState({ active: "settings" })
    const user = userEvent.setup()
    render(<ConfigPage />)

    expect(await screen.findByText("Install a tool to change its settings.")).toBeInTheDocument()
    expect(screen.queryByRole("radio", { name: "Telegram" })).not.toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Tools not shown" }))
    expect(await screen.findByText(/^Not installed: Telegram, MAX, WhatsApp/)).toBeInTheDocument()
    expect(screen.getByText("Install Telegram, MAX or WhatsApp to change shared settings")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Open Tools" }))
    expect(useNav.getState().active).toBe("tools")
  })
})
