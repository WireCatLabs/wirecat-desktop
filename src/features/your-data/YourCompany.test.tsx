import userEvent from "@testing-library/user-event"
import { afterEach, expect, it, vi } from "vitest"
import type { OwnCompany } from "@/platform/bindings"
import { platform } from "@/platform/bridge"
import { render, screen } from "@/testing/render"
import { CompanyFields } from "./YourCompany"

afterEach(() => vi.restoreAllMocks())

const company: OwnCompany = {
  ref: "organization:12",
  name: "Acme Test",
  ownBy: "owner",
  domains: ["acme-test.net", "acme-test.org"],
  role: null,
  position: null,
  about: null,
  files: [],
  folders: [],
}

it("takes a domain back from the company with its chip's remove button", async () => {
  const update = vi.spyOn(platform, "ownerCompanyUpdate").mockResolvedValue(undefined)
  const user = userEvent.setup()
  render(<CompanyFields company={company} domainsRemovable />)
  await user.click(screen.getByRole("button", { name: "Remove acme-test.org" }))
  expect(update).toHaveBeenCalledWith("organization:12", {
    role: null,
    position: null,
    text: null,
    revision: null,
    removedDomains: ["acme-test.org"],
  })
  await vi.waitFor(() => expect(screen.getByRole("textbox", { name: "Website domains" })).toHaveFocus())
})

it("offers no remove button with a wcat that cannot take a domain back", () => {
  render(<CompanyFields company={company} domainsRemovable={false} />)
  expect(screen.getByText("acme-test.org")).toBeInTheDocument()
  expect(screen.queryByRole("button", { name: /^Remove / })).not.toBeInTheDocument()
})
