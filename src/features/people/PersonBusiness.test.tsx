import userEvent from "@testing-library/user-event"
import { afterEach, expect, it, vi } from "vitest"
import { platform } from "@/platform/bridge"
import { CommandError, TOO_OLD } from "@/platform/command-error"
import { useCompanyOpen } from "@/shared/company-open"
import { useNav } from "@/shared/nav"
import { render, screen, within } from "@/testing/render"
import { PersonBusiness } from "./PersonBusiness"

afterEach(() => vi.restoreAllMocks())

it("lists the person's companies and deals with their roles and stages, and opens a company's page", async () => {
  const user = userEvent.setup()
  render(<PersonBusiness reference="person:7" />)

  const companies = await screen.findByRole("region", { name: "Companies" })
  const northstar = within(companies).getByRole("button", { name: "Open Northstar Labs" }).closest("li") as HTMLElement
  expect(northstar).toHaveTextContent("Reported")
  expect(within(northstar).getByRole("button", { name: "Confirm" })).toBeInTheDocument()

  const deals = screen.getByRole("region", { name: "Deals and leads" })
  expect(deals).toHaveTextContent("Support renewal 2027")
  expect(deals).toHaveTextContent("Proposal (Коммерческое предложение)")
  expect(deals).toHaveTextContent("Decision-maker")
  expect(screen.getByRole("region", { name: "Reports to" })).toHaveTextContent("Kai Moreno")

  const role = within(deals).getAllByRole("button", { name: "Change role" })[0] as HTMLElement
  await user.click(role)
  expect(within(deals).getByLabelText("Support renewal 2027's role")).toBeInTheDocument()

  await user.click(within(companies).getByRole("button", { name: "Open Acme Corp" }))
  expect(useCompanyOpen.getState().ref).toBe("organization:2")
  expect(useNav.getState().active).toBe("companies")
})

it("says so when wcat approved a proposal but refused its new role", async () => {
  vi.spyOn(platform, "memoryRelationEdit").mockResolvedValue({ ref: "link:9", role: null, error: "role.invalid" })
  const user = userEvent.setup()
  render(<PersonBusiness reference="person:7" />)
  const deals = await screen.findByRole("region", { name: "Deals and leads" })
  const lead = within(deals).getByText("Second office").closest("li") as HTMLElement
  await user.click(within(lead).getByRole("button", { name: "Change role" }))
  await user.click(within(lead).getByRole("button", { name: "Save" }))
  expect(await within(lead).findByText("wcat did not save it.")).toBeInTheDocument()
})

it("offers the wcat update when the installed one cannot list a person's deals", async () => {
  vi.spyOn(platform, "personBusiness").mockRejectedValue(new CommandError(TOO_OLD, "wcat 3.10.6 is older than 3.10.14"))
  render(<PersonBusiness reference="person:7" />)
  expect(await screen.findByRole("button", { name: "Update wcat" })).toBeInTheDocument()
})
