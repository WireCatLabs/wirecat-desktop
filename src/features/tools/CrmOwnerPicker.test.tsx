import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { findTool } from "@/domain/catalog"
import type { CrmOwner } from "@/platform/bindings"
import { platform } from "@/platform/bridge"
import type { SyncEvent } from "@/platform/sync-schemas"
import { useNav } from "@/shared/nav"
import { act, render, screen, within } from "@/testing/render"
import { CrmOwnerPicker } from "./CrmOwnerPicker"
import { CrmOwnerSettings } from "./CrmOwnerSettings"
import { useOwnerPanel } from "./crm-owner-store"
import { SyncControl } from "./Sync"

const ALICE: CrmOwner = { id: "101", name: "Alice Example", email: "alice@example.org" }
const BORIS: CrmOwner = { id: "102", name: "Boris Example", email: "boris@example.org" }
const hubspot = () => {
  const tool = findTool("hubspot")
  if (!tool) throw new Error("hubspot is not in the catalog")
  return tool
}

beforeEach(() => {
  vi.spyOn(platform, "crmOwnersList").mockResolvedValue({ result: "listed", owners: [ALICE, BORIS], partial: false })
  vi.spyOn(platform, "crmOwnerShow").mockResolvedValue({ result: "shown", owner: null })
  vi.spyOn(platform, "crmOwnerSet").mockImplementation(async (_id, _profile, owner) => ({
    result: "saved",
    owner: owner === BORIS.id ? BORIS : ALICE,
  }))
})

afterEach(() => vi.restoreAllMocks())

describe("the HubSpot owner picker", () => {
  it("chooses nobody, asks for a choice on Save, then saves the one chosen", async () => {
    render(<CrmOwnerPicker tool={hubspot()} profile="work" current={null} />)
    const group = await screen.findByRole("radiogroup", { name: "Owners in HubSpot" })
    for (const radio of within(group).getAllByRole("radio")) expect(radio).not.toBeChecked()

    await userEvent.click(screen.getByRole("button", { name: "Save" }))
    expect(await screen.findByText("Choose yourself in the list.")).toBeVisible()
    expect(platform.crmOwnerSet).not.toHaveBeenCalled()
    expect(within(group).getAllByRole("radio")[0]).toHaveFocus()

    await userEvent.click(within(group).getByRole("radio", { name: /Boris Example/ }))
    await userEvent.click(screen.getByRole("button", { name: "Save" }))
    expect(await screen.findByRole("status")).toHaveTextContent("You are Boris Example")
    expect(platform.crmOwnerSet).toHaveBeenCalledWith("hubspot", "work", "102")
  })

  it("reads the list again when HubSpot refuses an owner that is no longer active", async () => {
    vi.mocked(platform.crmOwnerSet).mockResolvedValue({
      result: "failed",
      message: "102 is not an active owner",
      code: "validation_error",
      reason: "hubspot.owner-unknown",
    })
    render(<CrmOwnerPicker tool={hubspot()} profile="work" current={null} />)
    await userEvent.click(await screen.findByRole("radio", { name: /Boris Example/ }))
    await userEvent.click(screen.getByRole("button", { name: "Save" }))
    expect(await screen.findByText(/no longer active/)).toBeVisible()
    expect(platform.crmOwnersList).toHaveBeenCalledTimes(2)
    expect(screen.getByRole("radio", { name: /Boris Example/ })).not.toBeChecked()
  })

  it("chooses nobody when the owner named before is no longer in the list, and never sends it again", async () => {
    const gone: CrmOwner = { id: "103", name: "Carmen Example", email: "carmen@example.org" }
    render(<CrmOwnerPicker tool={hubspot()} profile="work" current={gone} />)
    const group = await screen.findByRole("radiogroup", { name: "Owners in HubSpot" })
    for (const radio of within(group).getAllByRole("radio")) expect(radio).not.toBeChecked()
    await userEvent.click(screen.getByRole("button", { name: "Save" }))
    expect(await screen.findByText("Choose yourself in the list.")).toBeVisible()
    expect(platform.crmOwnerSet).not.toHaveBeenCalled()
  })

  it("offers to install a hubspot that is not installed", async () => {
    vi.mocked(platform.crmOwnersList).mockResolvedValue({
      result: "failed",
      message: "It is not installed. Install it on the Tools page.",
      code: "not_installed",
      reason: null,
    })
    render(<CrmOwnerPicker tool={hubspot()} profile="work" current={null} />)
    expect(await screen.findByText("HubSpot is not installed. Install it, then choose.")).toBeVisible()
    expect(screen.getByRole("button", { name: "Install HubSpot" })).toBeVisible()
  })

  it("asks for an update on a hubspot without the owner commands", async () => {
    vi.mocked(platform.crmOwnersList).mockResolvedValue({
      result: "failed",
      message: "too old",
      code: "needs_update",
      reason: null,
    })
    render(<CrmOwnerPicker tool={hubspot()} profile="work" current={null} />)
    expect(await screen.findByRole("button", { name: "Update HubSpot" })).toBeVisible()
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument()
  })

  it("says why the list could not be read, and reads it again", async () => {
    vi.mocked(platform.crmOwnersList).mockResolvedValueOnce({
      result: "failed",
      message: "cannot reach api.hubapi.com",
      code: "network_error",
      reason: null,
    })
    render(<CrmOwnerPicker tool={hubspot()} profile="work" current={null} />)
    expect(await screen.findByText(/could not be reached/)).toBeVisible()
    await userEvent.click(screen.getByRole("button", { name: "Read again" }))
    expect(await screen.findByRole("radiogroup", { name: "Owners in HubSpot" })).toBeVisible()
  })

  it("says when the account has more owners than the list shows", async () => {
    vi.mocked(platform.crmOwnersList).mockResolvedValue({ result: "listed", owners: [ALICE], partial: true })
    render(<CrmOwnerPicker tool={hubspot()} profile="work" current={null} />)
    expect(await screen.findByText(/more active owners than the 1 shown/)).toBeVisible()
  })

  it("shows the owner chosen before and lets it change", async () => {
    vi.mocked(platform.crmOwnerShow).mockResolvedValue({ result: "shown", owner: ALICE })
    render(<CrmOwnerSettings tool={hubspot()} profile="work" onClose={() => undefined} />)
    expect(await screen.findByText("Chosen now: Alice Example")).toBeVisible()
    expect(await screen.findByRole("radio", { name: /Alice Example/ })).toBeChecked()
    await userEvent.click(screen.getByRole("radio", { name: /Boris Example/ }))
    await userEvent.click(screen.getByRole("button", { name: "Save" }))
    expect(await screen.findByText("Chosen now: Boris Example")).toBeVisible()
  })
})

describe("a HubSpot sync with no owner named", () => {
  it("opens the account's owner panel instead of offering a report", async () => {
    let send: (e: SyncEvent) => void = () => undefined
    vi.spyOn(platform, "syncLast").mockResolvedValue({ at: null, left: null, known: true, live: false })
    vi.spyOn(platform, "syncRun").mockImplementation((_id, _profile, onEvent) => {
      send = (e) => act(() => onEvent(e))
      return new Promise(() => undefined)
    })
    render(<SyncControl tool={hubspot()} profile="work" />)
    await userEvent.click(await screen.findByRole("button", { name: "Sync now" }))
    send({
      event: "failed",
      message: "Name your owner: Alice Example, Boris Example",
      code: "validation_error",
      reason: "hubspot.owner-missing",
      run: "20261203T020000-crm-sync-a1b2",
      retryAfterMs: null,
    })
    const details = await screen.findByText("Details")
    await userEvent.click(details)
    expect(screen.queryByRole("button", { name: /Open the run|Open run/ })).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole("button", { name: "Choose who you are" }))
    expect(useOwnerPanel.getState().open).toBe("hubspot:work")
    expect(useNav.getState().active).toBe("tools")
    expect(screen.queryByText(/Alice Example/)).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Report/ })).not.toBeInTheDocument()
  })
})
