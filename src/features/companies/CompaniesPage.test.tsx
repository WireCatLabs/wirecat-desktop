import userEvent from "@testing-library/user-event"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { App } from "@/app/App"
import { platform } from "@/platform/bridge"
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
    expect(acme.closest("[role=row]")).toHaveTextContent("Client")
    expect(within(table).getByRole("button", { name: "Open Northwind Studio" })).toHaveTextContent("Your company")
    expect(screen.getByText("7 companies")).toBeInTheDocument()

    await user.click(screen.getByRole("radio", { name: "Suppliers" }))
    expect(await screen.findByText("2 companies")).toBeInTheDocument()
    expect(within(table).queryByRole("button", { name: "Open Acme Corp" })).not.toBeInTheDocument()
  })

  it("searches by name in wcat, not in the page", async () => {
    const list = vi.spyOn(platform, "companiesList")
    const user = userEvent.setup()
    render(<App />)
    act(() => useNav.getState().go("companies"))
    await user.type(await screen.findByRole("searchbox", { name: "Find a company" }), "orchard")
    expect(await screen.findByText("1 company")).toBeInTheDocument()
    expect(list).toHaveBeenLastCalledWith("orchard", "all")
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

  it("asks for a newer wcat when the installed one lists no own company", async () => {
    vi.spyOn(platform, "companiesList").mockResolvedValue({ kind: "old", version: "3.10.5", need: "3.10.6" })
    render(<App />)
    act(() => useNav.getState().go("companies"))
    expect(await screen.findByText(/3\.10\.5/)).toBeInTheDocument()
  })
})
