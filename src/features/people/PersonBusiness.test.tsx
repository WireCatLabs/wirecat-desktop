import userEvent from "@testing-library/user-event"
import { expect, it } from "vitest"
import { useCompanyOpen } from "@/shared/company-open"
import { useNav } from "@/shared/nav"
import { render, screen, within } from "@/testing/render"
import { PersonBusiness } from "./PersonBusiness"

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
