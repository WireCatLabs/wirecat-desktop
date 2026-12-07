import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { findTool } from "@/domain/catalog"
import { platform } from "@/platform/bridge"
import { fireEvent, render, screen, waitFor, within } from "@/testing/render"
import { Permissions } from "./Permissions"

const tg = findTool("tg")
if (!tg) throw new Error("tg is in the catalog")

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

async function choose(user: ReturnType<typeof userEvent.setup>, select: HTMLElement, option: string) {
  await user.click(select)
  await user.click(await screen.findByRole("option", { name: option }))
}

function show() {
  if (!tg) throw new Error("tg is in the catalog")
  render(<Permissions tool={tg} />)
  fireEvent.click(screen.getByRole("button", { name: /^Permissions — what agents may do/ }))
}

const row = (name: string) => {
  const select = screen.getByRole("combobox", { name: `${name} permission` })
  return select.closest("li") as HTMLElement
}

describe("Permissions", () => {
  it("stays closed behind its heading, with a one-line summary of the groups", async () => {
    localStorage.setItem("wirecat.config.last", JSON.stringify({ targets: { tg: "personal" } }))
    render(<Permissions tool={tg} />)
    const toggle = screen.getByRole("button", { name: /^Permissions — what agents may do/ })
    expect(toggle).toHaveAttribute("aria-expanded", "false")
    await waitFor(() => expect(toggle).toHaveTextContent(/groups? · as personal$/))
    expect(screen.queryByRole("combobox", { name: "Profile" })).not.toBeInTheDocument()
  })

  it("opens on the defaults, then shows a profile's partial group with its blocked commands", async () => {
    const user = userEvent.setup()
    show()
    expect(await screen.findByText(/Choose a profile to see which commands it may run/)).toBeInTheDocument()

    const picker = await screen.findByRole("combobox", { name: "Profile" })
    await choose(user, picker, "personal")
    await waitFor(() => expect(within(row("Messages")).getByText(/1 of 5 changes allowed/)).toBeInTheDocument())
    expect(screen.getByRole("combobox", { name: "Messages permission" })).toHaveTextContent("Read only")
    expect(screen.getByRole("combobox", { name: "Contacts permission" })).toHaveTextContent("Allow (default)")
    expect(screen.queryByText("Not set")).not.toBeInTheDocument()

    await user.click(within(row("Messages")).getByText(/4 blocked commands · 1 set separately/))
    expect(within(row("Messages")).getByText("tg messages edit")).toBeInTheDocument()
    expect(within(row("Messages")).getByText("messages.send")).toBeInTheDocument()
  })

  it("confirms before widening a group and saves its key through config set", async () => {
    const user = userEvent.setup()
    const set = vi.spyOn(platform, "settingsSet")
    localStorage.setItem("wirecat.config.last", JSON.stringify({ targets: { tg: "personal" } }))
    show()
    await waitFor(() => expect(within(row("Messages")).getByText(/1 of 5 changes allowed/)).toBeInTheDocument())

    await choose(user, screen.getByRole("combobox", { name: "Messages permission" }), "Ask first")
    const dialog = await screen.findByRole("dialog", { name: "Ask first: Messages?" })
    expect(within(dialog).getByText("tg personal config set --json permissions.messages ask")).toBeInTheDocument()
    expect(within(dialog).getByText(/These stay as they are/)).toHaveTextContent("messages.send (allow)")
    const mcp =
      "Agents connected over MCP make these changes without asking you. To stop them, choose Read only or Block."
    expect(within(dialog).getByText(mcp)).toBeInTheDocument()
    expect(set).not.toHaveBeenCalled()

    await user.click(within(dialog).getByRole("button", { name: "Ask first" }))
    expect(set).toHaveBeenCalledWith("tg", "personal", false, "permissions.messages", "ask")
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Messages permission" })).toHaveTextContent("Ask first"),
    )
    expect(within(row("Messages")).getByText(mcp)).toBeInTheDocument()
  })

  it("warns under a key set separately to Ask first, since agents over MCP are not asked", async () => {
    const user = userEvent.setup()
    show()
    await screen.findByRole("combobox", { name: "Chats and groups permission" })
    await user.click(within(row("Chats and groups")).getByText(/1 set separately/))
    expect(within(row("Chats and groups")).getByText("chats.leave")).toBeInTheDocument()
    expect(
      within(row("Chats and groups")).getByText(/Agents connected over MCP make these changes/),
    ).toBeInTheDocument()
  })

  it("removes the profile's key when the default level is chosen", async () => {
    const user = userEvent.setup()
    const unset = vi.spyOn(platform, "settingsUnset")
    localStorage.setItem("wirecat.config.last", JSON.stringify({ targets: { tg: "work" } }))
    show()
    const account = await screen.findByRole("combobox", { name: "Account permission" })
    await waitFor(() => expect(account).toHaveTextContent("Ask first"))

    await choose(user, account, "Allow (default)")
    const dialog = await screen.findByRole("dialog", { name: "Allow: Account?" })
    expect(within(dialog).getByText("tg work config unset --json permissions.account")).toBeInTheDocument()
    await user.click(within(dialog).getByRole("button", { name: "Allow" }))
    expect(unset).toHaveBeenCalledWith("tg", "work", false, "permissions.account")
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Account permission" })).toHaveTextContent("Allow (default)"),
    )
  })

  it("marks the defaults section's level as the default in a profile", async () => {
    const user = userEvent.setup()
    const unset = vi.spyOn(platform, "settingsUnset").mockResolvedValue()
    vi.spyOn(platform, "permissionsShow").mockImplementation(async (_id, profile) => ({
      levels: [
        profile === null
          ? { key: "messages", level: "readonly", origin: "defaults", from: "config file: personal.defaults" }
          : { key: "messages", level: "allow", origin: "profile", from: "config file: personal.profiles.work" },
      ],
      ceiling: null,
      ceilingSource: null,
      commands: null,
      commandsError: null,
    }))
    localStorage.setItem("wirecat.config.last", JSON.stringify({ targets: { tg: "work" } }))
    show()
    const messages = await screen.findByRole("combobox", { name: "Messages permission" })
    await waitFor(() => expect(messages).toHaveTextContent("Allow"))
    expect(screen.getByRole("combobox", { name: "Polls permission" })).toHaveTextContent("Allow (default)")

    await choose(user, messages, "Read only (default)")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(unset).toHaveBeenCalledWith("tg", "work", false, "permissions.messages")
  })

  it("explains each level and group in a dialog that Escape closes", async () => {
    const user = userEvent.setup()
    show()
    await user.click(await screen.findByRole("button", { name: "What do these levels mean?" }))
    const dialog = await screen.findByRole("dialog", { name: "What the levels mean" })
    expect(within(dialog).getByText("readonly")).toBeInTheDocument()
    expect(within(dialog).getByText(/checked as Messages, and downloading as Chats too/)).toBeInTheDocument()
    expect(within(dialog).getByText("topics")).toBeInTheDocument()

    fireEvent(dialog, new Event("cancel", { cancelable: true }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
  })

  it("narrows without asking", async () => {
    const user = userEvent.setup()
    const set = vi.spyOn(platform, "settingsSet")
    localStorage.setItem("wirecat.config.last", JSON.stringify({ targets: { tg: "work" } }))
    show()
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Contacts permission" })).toHaveTextContent("Block"),
    )

    await choose(user, screen.getByRole("combobox", { name: "Polls permission" }), "Read only")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(set).toHaveBeenCalledWith("tg", "work", false, "permissions.polls", "readonly")
  })

  it("locks what this view cannot change and explains the first-run answer", async () => {
    vi.spyOn(platform, "permissionsShow").mockResolvedValue({
      levels: [
        { key: "messages", level: "readonly", origin: "profile", from: "config file: personal.profiles.default" },
      ],
      ceiling: "readonly",
      ceilingSource: "setup",
      commands: null,
      commandsError: null,
    })
    show()
    const select = await screen.findByRole("combobox", { name: "Messages permission" })
    expect(select).toBeDisabled()
    expect(within(row("Messages")).getByText(/Choose that profile to change it/)).toBeInTheDocument()
    expect(screen.getByText(/you chose this when you first set up WireCat/)).toBeInTheDocument()
  })

  it("points to the tool's own switch, not to setup, when that switch holds the ceiling", async () => {
    vi.spyOn(platform, "permissionsShow").mockResolvedValue({
      levels: [],
      ceiling: "readonly",
      ceilingSource: "toolSwitch",
      commands: null,
      commandsError: null,
    })
    localStorage.setItem("wirecat.config.last", JSON.stringify({ targets: { tg: "personal" } }))
    show()
    expect(await screen.findByText(/Allow changes is off for Telegram/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Open setup" })).not.toBeInTheDocument()
  })

  it("says why no terminal opened for the first-run answer, with the command to run", async () => {
    vi.spyOn(platform, "permissionsShow").mockResolvedValue({
      levels: [],
      ceiling: "readonly",
      ceilingSource: "setup",
      commands: null,
      commandsError: null,
    })
    vi.spyOn(platform, "openSetup").mockResolvedValue({
      started: false,
      reason: "terminal",
      message: "Could not open a terminal. Run this yourself: tg setup",
    })
    localStorage.setItem("wirecat.config.last", JSON.stringify({ targets: { tg: "personal" } }))
    show()
    await userEvent.setup().click(await screen.findByRole("button", { name: "Open setup" }))
    expect(await screen.findByRole("status")).toHaveTextContent("WireCat could not open a terminal window.")
  })

  it("says so when the tool is too old to report per command", async () => {
    vi.spyOn(platform, "permissionsShow").mockResolvedValue({
      levels: [],
      ceiling: null,
      ceilingSource: null,
      commands: null,
      commandsError: null,
    })
    localStorage.setItem("wirecat.config.last", JSON.stringify({ targets: { tg: "personal" } }))
    show()
    expect(await screen.findByText(/does not say which commands a profile may run/)).toBeInTheDocument()
    expect(screen.getByRole("combobox", { name: "Messages permission" })).toHaveTextContent("Allow (default)")
  })
})
