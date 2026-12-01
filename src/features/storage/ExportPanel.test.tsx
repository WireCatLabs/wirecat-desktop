import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { platform } from "@/platform/bridge"
import type { ImportOutcome, Receipt } from "@/platform/records-schemas"
import { RECORDS_TOO_OLD } from "@/platform/records-schemas"
import { render, screen } from "@/testing/render"
import { ExportPanel } from "./ExportPanel"
import { useExport } from "./export-store"

const receipt = (given: Partial<Receipt>): ImportOutcome => ({
  kind: "receipt",
  receipt: {
    created: 0,
    updated: 0,
    unchanged: 0,
    deleted: 0,
    refused: 0,
    proposed: [],
    errors: [],
    waiting: [],
    flagged: [],
    unmatched: [],
    ignored: [],
    ...given,
  },
})
const batch = (kind: string) => ({ batch_id: `${kind}-2026-12-01T09:00:00.000Z` })
const CHAT = "/home/owner/Downloads/WhatsApp Chat with Rowan Pike.txt"

describe("Loading another app's export", () => {
  beforeEach(() => {
    useExport.setState({
      path: null,
      account: "",
      options: {},
      asked: { dateOrder: false, me: false, region: false },
      busy: null,
      checked: null,
      checkedWith: null,
      imported: null,
      error: null,
    })
  })
  afterEach(() => vi.restoreAllMocks())

  it("never fills the account in: the suggestion is a button, and import runs what the check ran", async () => {
    const run = vi.spyOn(platform, "recordRunExport").mockResolvedValue(
      receipt({
        created: 412,
        refused: 1,
        source: batch("linkedin"),
        export: [{ file: "Invitations.csv", message: "kept as a document" }],
        errors: [
          {
            code: "field.shape",
            message: "email is an address: rowan.pike@",
            place: { file: "Connections.csv", line: 81, column: "Email Address" },
          },
        ],
      }),
    )
    const user = userEvent.setup()
    render(<ExportPanel />)
    await user.click(screen.getByRole("button", { name: "Choose file" }))
    await screen.findByText(/Basic_LinkedInDataExport_12-01-2026\.zip/)
    const account = screen.getByLabelText("Account")
    expect(account).toHaveValue("")

    await user.click(screen.getByRole("button", { name: "Check" }))
    expect(screen.getByText(/Type the account first/)).toBeInTheDocument()
    expect(run).not.toHaveBeenCalled()

    await user.click(screen.getByRole("button", { name: "Use import:linkedin" }))
    expect(account).toHaveValue("import:linkedin")
    await user.click(screen.getByRole("button", { name: "Check" }))
    expect(await screen.findByText("wcat reads this as a LinkedIn archive.")).toBeInTheDocument()
    expect(run).toHaveBeenLastCalledWith("import:linkedin", true, {})
    expect(screen.getByText("Connections.csv, line 81, Email Address")).toBeInTheDocument()
    expect(screen.getByText("Invitations.csv")).toBeInTheDocument()
    expect(screen.getByText(/412/)).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Import" }))
    expect(await screen.findByText("Imported.")).toBeInTheDocument()
    expect(run).toHaveBeenLastCalledWith("import:linkedin", false, {})
  })

  it("takes only an import: account", async () => {
    const run = vi.spyOn(platform, "recordRunExport")
    const user = userEvent.setup()
    render(<ExportPanel />)
    await user.click(screen.getByRole("button", { name: "Choose folder" }))
    await screen.findByText(/Basic_LinkedInDataExport_12-01-2026$/)
    await user.type(screen.getByLabelText("Account"), "sheet:linkedin")
    await user.click(screen.getByRole("button", { name: "Check" }))
    expect(screen.getByRole("alert")).toHaveTextContent("import: and one word")
    expect(run).not.toHaveBeenCalled()
  })

  it("asks a WhatsApp chat's date order and the owner's name only when wcat does, then imports with both", async () => {
    vi.spyOn(platform, "recordPickExport").mockResolvedValue(CHAT)
    const run = vi.spyOn(platform, "recordRunExport").mockImplementation(async (_account, _dryRun, o) => {
      if (!o.dateOrder)
        return { kind: "failed", param: "--date-order", message: "pass --date-order dmy or mdy; nothing was imported" }
      const notices = o.me
        ? []
        : [{ file: "chat.txt", line: 1, message: "no --me was given: every message is read as incoming" }]
      return receipt({ created: 214, source: batch("whatsapp"), export: notices, time_zone: "Europe/Madrid" })
    })
    const user = userEvent.setup()
    render(<ExportPanel />)
    await user.click(screen.getByRole("button", { name: "Choose file" }))
    await screen.findByText(CHAT)
    expect(screen.queryByLabelText("Your name as the chat writes it")).not.toBeInTheDocument()
    await user.type(screen.getByLabelText("Account"), "import:family")
    await user.click(screen.getByRole("button", { name: "Check" }))

    await user.click(await screen.findByRole("radio", { name: /Day first/ }))
    await user.click(screen.getByRole("button", { name: "Check" }))
    expect(await screen.findByText("wcat reads this as a WhatsApp chat.")).toBeInTheDocument()
    expect(screen.getByText("Times read in Europe/Madrid.")).toBeInTheDocument()
    expect(run).toHaveBeenLastCalledWith("import:family", true, { dateOrder: "dmy" })

    await user.type(screen.getByLabelText("Your name as the chat writes it"), "Rowan Pike")
    await user.click(screen.getByRole("button", { name: "Check" }))
    await screen.findByText("wcat reads this as a WhatsApp chat.")
    expect(run).toHaveBeenLastCalledWith("import:family", true, { dateOrder: "dmy", me: "Rowan Pike" })

    await user.click(screen.getByRole("button", { name: "Import" }))
    expect(await screen.findByText("Imported.")).toBeInTheDocument()
    expect(run).toHaveBeenLastCalledWith("import:family", false, { dateOrder: "dmy", me: "Rowan Pike" })
  })

  it("asks the country of phone numbers without + when wcat kept them unmatched", async () => {
    vi.spyOn(platform, "recordPickExport").mockResolvedValue("/home/owner/Downloads/contacts.csv")
    const run = vi.spyOn(platform, "recordRunExport").mockImplementation(async (_a, _d, o) =>
      receipt({
        created: 38,
        source: batch("google-contacts"),
        ignored: o.region ? [] : [{ key: "person:c-4", reason: "record.phone-region" }],
      }),
    )
    const user = userEvent.setup()
    render(<ExportPanel />)
    await user.click(screen.getByRole("button", { name: "Choose file" }))
    await screen.findByText(/contacts\.csv/)
    await user.type(screen.getByLabelText("Account"), "import:contacts")
    await user.click(screen.getByRole("button", { name: "Check" }))
    await user.type(await screen.findByLabelText("Country for phone numbers"), "ES")
    await user.click(screen.getByRole("button", { name: "Check" }))
    await screen.findByText("wcat reads this as a Google Contacts CSV.")
    expect(run).toHaveBeenLastCalledWith("import:contacts", true, { region: "es" })
  })

  it("sends a Telegram Desktop export to tg with the profile left for the owner to name", async () => {
    vi.spyOn(platform, "recordPickExport").mockResolvedValue("/home/owner/Downloads/Chat's $(x)/result.json")
    const run = vi.spyOn(platform, "recordRunExport")
    const user = userEvent.setup()
    render(<ExportPanel />)
    await user.click(screen.getByRole("button", { name: "Choose file" }))
    expect(await screen.findByRole("note")).toHaveTextContent("Telegram Desktop export")
    expect(
      screen.getByText("tg <profile> import '/home/owner/Downloads/Chat'\\''s $(x)/result.json'"),
    ).toBeInTheDocument()

    await user.type(screen.getByLabelText("Account"), "import:telegram")
    await user.click(screen.getByRole("button", { name: "Check" }))
    expect(screen.getByRole("alert")).toHaveTextContent("loaded by tg")
    expect(run).not.toHaveBeenCalled()
  })

  it("asks for an update when wcat cannot read exports yet", async () => {
    vi.spyOn(platform, "recordRunExport").mockResolvedValue({ kind: "failed", message: RECORDS_TOO_OLD })
    const user = userEvent.setup()
    render(<ExportPanel />)
    await user.click(screen.getByRole("button", { name: "Choose file" }))
    await screen.findByText(/\.zip/)
    await user.type(screen.getByLabelText("Account"), "import:linkedin")
    await user.click(screen.getByRole("button", { name: "Check" }))
    expect(await screen.findByRole("button", { name: "Update wcat" })).toBeInTheDocument()
  })
})
