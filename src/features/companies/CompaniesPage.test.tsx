import userEvent from "@testing-library/user-event"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { App } from "@/app/App"
import { platform } from "@/platform/bridge"
import { CommandError, TOO_OLD } from "@/platform/command-error"
import { useNav } from "@/shared/nav"
import { useOnboarding } from "@/shared/onboarding-store"
import { loadPages } from "@/testing/pages"
import { act, render, screen, within } from "@/testing/render"

beforeAll(loadPages)
afterEach(() => vi.restoreAllMocks())

describe("Companies", () => {
  beforeEach(() => useOnboarding.setState({ status: "done", open: false }))

  it("is a tab of Clients that lists every company with its category and the owner's own", async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole("button", { name: /Clients/ }))
    await user.click(screen.getByRole("tab", { name: /^Companies/ }))

    const table = await screen.findByRole("table", { name: "Companies" })
    const acme = within(table).getByRole("button", { name: "Open Acme Corp" })
    expect(acme).toHaveTextContent("acme-test.org")
    expect(acme.closest("[role=row]")).toHaveTextContent("Client")
    expect(within(table).getByRole("button", { name: "Open Northwind Studio" })).toHaveTextContent("Your company")
    expect(within(table).getByRole("button", { name: "Open Harbour Studio" }).closest("[role=row]")).toHaveTextContent(
      "Partner",
    )
    expect(screen.queryByRole("navigation", { name: /pages/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole("radio", { name: "Suppliers" }))
    expect(await within(table).findByRole("button", { name: "Open Bluefin Logistics" })).toBeInTheDocument()
    expect(within(table).queryByRole("button", { name: "Open Acme Corp" })).not.toBeInTheDocument()
  })

  it("searches by name and pages in wcat, not in the page", async () => {
    const list = vi.spyOn(platform, "companiesList")
    const user = userEvent.setup()
    render(<App />)
    act(() => useNav.getState().go("companies"))
    await user.type(await screen.findByRole("searchbox", { name: "Find a company" }), "orchard")
    const table = await screen.findByRole("table", { name: "Companies" })
    await vi.waitFor(() => expect(list).toHaveBeenLastCalledWith("orchard", "all", 1))
    expect(await within(table).findByRole("button", { name: "Open Orchard Clinic" })).toBeInTheDocument()
    expect(within(table).queryByRole("button", { name: "Open Acme Corp" })).not.toBeInTheDocument()
  })

  it("reads the next page from wcat while it says there is more", async () => {
    const company = (n: number) => ({
      ref: `organization:${100 + n}`,
      name: `Test Company ${String(n).padStart(3, "0")}`,
      own: false,
      ownBy: null,
      categories: [],
      identifiers: [],
      people: 0,
      openDeals: 0,
    })
    const list = vi.spyOn(platform, "companiesList").mockImplementation(async (_q, _f, page) => ({
      kind: "ready",
      items: [company(page * 100 - 99)],
      more: page < 3,
    }))
    const user = userEvent.setup()
    render(<App />)
    act(() => useNav.getState().go("companies"))
    const table = await screen.findByRole("table", { name: "Companies" })
    expect(await within(table).findByRole("button", { name: "Open Test Company 001" })).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Next page" }))
    await vi.waitFor(() => expect(list).toHaveBeenLastCalledWith("", "all", 2))
    expect(await within(table).findByRole("button", { name: "Open Test Company 101" })).toBeInTheDocument()
  })

  it("opens a company's page with its people by standing, deals by base stage, money, files and coverage", async () => {
    const decide = vi.spyOn(platform, "relationAct")
    const user = userEvent.setup()
    render(<App />)
    act(() => useNav.getState().go("companies"))
    await user.click(await screen.findByRole("button", { name: "Open Acme Corp" }))

    const page = await screen.findByRole("dialog", { name: "Acme Corp" })
    const people = await within(page).findByRole("region", { name: "People" })
    const kai = within(people).getByRole("button", { name: "Open Kai Moreno on Contacts" }).closest("li") as HTMLElement
    expect(kai).toHaveTextContent("CEO · from Bitrix24")
    expect(kai).toHaveTextContent("Reported")
    await user.click(within(kai).getByRole("button", { name: "Confirm" }))
    expect(decide).toHaveBeenCalledWith(expect.stringMatching(/^link:\d+$/), "confirm")
    expect(await within(kai).findByText("Confirmed")).toBeInTheDocument()

    const marta = within(people)
      .getByRole("button", { name: "Open Marta Gil on Contacts" })
      .closest("li") as HTMLElement
    expect(within(marta).getByRole("button", { name: "Turn down" })).toBeInTheDocument()
    const konstantin = within(people)
      .getByRole("button", { name: "Open Konstantin Nikolaevich Loft Pro Max Semenov on Contacts" })
      .closest("li") as HTMLElement
    expect(within(konstantin).queryByRole("button", { name: "Ended" })).not.toBeInTheDocument()

    const deals = within(page).getByRole("region", { name: "Deals and leads" })
    const stages = within(deals)
      .getAllByRole("heading", { level: 4 })
      .map((h) => h.textContent)
    expect(stages).toEqual(["Proposal1", "Contract1", "Won1", "New lead1", "Not sorted yet1"])
    expect(within(page).getByRole("region", { name: "Money" })).toHaveTextContent("paid")
    expect(within(page).getByRole("button", { name: "Open Acme master agreement 2026.pdf on Documents" })).toBeVisible()
    expect(within(page).getByRole("region", { name: "What wcat read" })).toHaveTextContent("bitrix24:acme-test.org")
  })

  it("says what a company was merged from and undoes a merge only after the owner confirms", async () => {
    const unmerge = vi.spyOn(platform, "companyUnmerge").mockResolvedValue()
    const user = userEvent.setup()
    render(<App />)
    act(() => useNav.getState().go("companies"))
    await user.click(await screen.findByRole("button", { name: "Open Acme Corp" }))

    const page = await screen.findByRole("dialog", { name: "Acme Corp" })
    const merged = await within(page).findByRole("region", { name: "Merged from 3 sources" })
    expect(merged).toHaveTextContent("HubSpot")
    const held = within(merged).getByText("Acme Test Ltd").closest("li") as HTMLElement
    expect(held).toHaveTextContent("same website or mail domain · by WireCat")
    const undone = within(merged).getByText("ACME").closest("li") as HTMLElement
    expect(within(undone).getByText("Undone")).toBeInTheDocument()
    expect(within(undone).queryByRole("button", { name: "Undo merge" })).not.toBeInTheDocument()

    await user.click(within(held).getByRole("button", { name: "Undo merge" }))
    expect(unmerge).not.toHaveBeenCalled()
    expect(within(held).getByText(/becomes a company of its own again/)).toBeInTheDocument()
    await user.click(within(held).getByRole("button", { name: "Undo merge" }))
    expect(unmerge).toHaveBeenCalledWith("organization:3")
    await vi.waitFor(() => expect(within(held).queryByText(/becomes a company of its own again/)).toBeNull())
  })

  it("asks for a newer wcat when the installed one cannot page the companies", async () => {
    vi.spyOn(platform, "companiesList").mockResolvedValue({ kind: "old", version: "3.10.6", need: "3.10.14" })
    render(<App />)
    act(() => useNav.getState().go("companies"))
    expect(await screen.findByText(/3\.10\.14/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Update wcat" })).toBeInTheDocument()
  })

  it("offers the update on a company's page when wcat is too old to read it", async () => {
    vi.spyOn(platform, "companyPage").mockRejectedValue(new CommandError(TOO_OLD, "wcat 3.10.6 is older than 3.10.14"))
    const user = userEvent.setup()
    render(<App />)
    act(() => useNav.getState().go("companies"))
    await user.click(await screen.findByRole("button", { name: "Open Acme Corp" }))
    const page = await screen.findByRole("dialog")
    expect(await within(page).findByRole("button", { name: "Update wcat" })).toBeInTheDocument()
  })
})
