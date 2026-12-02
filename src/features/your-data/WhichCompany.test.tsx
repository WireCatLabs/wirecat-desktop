import userEvent from "@testing-library/user-event"
import { afterEach, expect, it, vi } from "vitest"
import type { OwnerRead } from "@/platform/bindings"
import { platform } from "@/platform/bridge"
import { useNav } from "@/shared/nav"
import { render, screen } from "@/testing/render"
import { WhichCompany } from "./WhichCompany"

afterEach(() => vi.restoreAllMocks())

const owner = (companies: number): OwnerRead => ({
  kind: "ready",
  files: { kind: "ready" },
  domainsRemovable: true,
  profile: {
    ref: "person:1",
    name: "Noor",
    about: null,
    files: [],
    folders: [],
    companies: Array.from({ length: companies }, (_, i) => ({
      ref: `organization:${i + 1}`,
      name: "Northwind",
      ownBy: "owner",
      domains: [],
      role: null,
      position: null,
      about: null,
      files: [],
      folders: [],
    })),
  },
})

it("marks a company WireCat knows as the owner's and says what to do next", async () => {
  vi.spyOn(platform, "ownerRead").mockResolvedValue(owner(0))
  vi.spyOn(platform, "ownerOrganizationsFind").mockResolvedValue({
    items: [{ ref: "organization:7", name: "Acme Ltd" }],
    more: false,
  })
  const add = vi.spyOn(platform, "ownerCompanyAdd").mockResolvedValue(undefined)
  const user = userEvent.setup()
  render(<WhichCompany />)
  expect(await screen.findByRole("region", { name: "Which company is yours?" })).toBeInTheDocument()

  await user.type(screen.getByRole("textbox", { name: "Company name" }), "acme")
  await user.click(await screen.findByRole("button", { name: "Acme Ltd" }))
  await user.click(screen.getByRole("button", { name: "This is my company" }))
  expect(add).toHaveBeenCalledWith("organization:7", undefined)

  expect(await screen.findByRole("region", { name: "Acme Ltd is your company now." })).toBeInTheDocument()
  await user.click(screen.getByRole("button", { name: "Tell more in Your data" }))
  expect(useNav.getState().active).toBe("your-data")
})

it("adds a typed name with its domain and asks for a name when there is none", async () => {
  vi.spyOn(platform, "ownerRead").mockResolvedValue(owner(0))
  vi.spyOn(platform, "ownerOrganizationsFind").mockResolvedValue({ items: [], more: false })
  const add = vi.spyOn(platform, "ownerCompanyAdd").mockResolvedValue(undefined)
  const user = userEvent.setup()
  render(<WhichCompany />)
  await user.click(await screen.findByRole("button", { name: "This is my company" }))
  expect(screen.getByRole("alert")).toHaveTextContent("Enter the company's name")
  expect(add).not.toHaveBeenCalled()

  await user.type(screen.getByRole("textbox", { name: "Company name" }), "Northwind")
  await user.type(screen.getByRole("textbox", { name: /Website domain/ }), "northwind.example")
  await user.click(screen.getByRole("button", { name: "This is my company" }))
  expect(add).toHaveBeenCalledWith("Northwind", "northwind.example")
})

it("stays away once the owner has a company", async () => {
  vi.spyOn(platform, "ownerRead").mockResolvedValue(owner(1))
  render(<WhichCompany />)
  await vi.waitFor(() => expect(platform.ownerRead).toHaveBeenCalled())
  expect(screen.queryByRole("region", { name: "Which company is yours?" })).not.toBeInTheDocument()
})

it("stays away on this computer after Not now", async () => {
  vi.spyOn(platform, "ownerRead").mockResolvedValue(owner(0))
  const user = userEvent.setup()
  const first = render(<WhichCompany />)
  await user.click(await screen.findByRole("button", { name: "Not now" }))
  expect(screen.queryByRole("region", { name: "Which company is yours?" })).not.toBeInTheDocument()
  first.unmount()
  render(<WhichCompany />)
  expect(screen.queryByRole("region", { name: "Which company is yours?" })).not.toBeInTheDocument()
})
