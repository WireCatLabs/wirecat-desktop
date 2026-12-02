import userEvent from "@testing-library/user-event"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { platform } from "@/platform/bridge"
import { CommandError } from "@/platform/command-error"
import { useNav } from "@/shared/nav"
import { useOnboarding } from "@/shared/onboarding-store"
import { loadPages } from "@/testing/pages"
import { act, render, screen, within } from "@/testing/render"
import { App } from "./App"

beforeAll(loadPages)
afterEach(() => vi.restoreAllMocks())

const openTab = async () => {
  const user = userEvent.setup()
  render(<App />)
  act(() => useNav.getState().go("settings"))
  await user.click(screen.getByRole("tab", { name: /^Your data/ }))
  return user
}

describe("Your data", () => {
  beforeEach(() => useOnboarding.setState({ status: "done", open: false }))

  it("saves the text about the owner with the revision it was read at", async () => {
    const update = vi.spyOn(platform, "ownerUpdate")
    const user = await openTab()
    const you = await screen.findByRole("region", { name: "About you" })
    expect(within(you).getByRole("textbox", { name: "Name" })).toHaveValue("Noor Haddad")
    expect(within(you).getByText("CV")).toBeInTheDocument()

    const text = within(you).getByRole("textbox", { name: "About you" })
    await user.clear(text)
    await user.type(text, "Designer and engineer.")
    await user.click(within(you).getByRole("button", { name: "Save" }))
    expect(update).toHaveBeenCalledWith({ text: "Designer and engineer.", revision: 3 })
    expect(await within(you).findByText("Saved.")).toBeInTheDocument()
  })

  it("keeps the owner's words when the text changed elsewhere since the page read it", async () => {
    const read = await platform.ownerRead()
    if (read.kind !== "ready" || !read.profile.about) throw new Error("the mock should have a text")
    const about = read.profile.about
    const changed = {
      ...read,
      profile: { ...read.profile, about: { ...about, text: "Written by hand.", revision: 4 } },
    }
    vi.spyOn(platform, "ownerUpdate").mockRejectedValueOnce(new CommandError("failed", "owner.stale"))
    const user = await openTab()
    const you = await screen.findByRole("region", { name: "About you" })
    vi.spyOn(platform, "ownerRead").mockResolvedValue(changed)
    const text = within(you).getByRole("textbox", { name: "About you" })
    await user.clear(text)
    await user.type(text, "Mine.")
    await user.click(within(you).getByRole("button", { name: "Save" }))
    expect(await within(you).findByText(/Your text is kept here/)).toBeInTheDocument()
    await vi.waitFor(() => expect(platform.ownerRead).toHaveBeenCalled())
    expect(text).toHaveValue("Mine.")
  })

  it("says nothing changed instead of saving an untouched text", async () => {
    const update = vi.spyOn(platform, "ownerUpdate")
    const user = await openTab()
    const you = await screen.findByRole("region", { name: "About you" })
    await user.click(within(you).getByRole("button", { name: "Save" }))
    expect(within(you).getByRole("alert")).toHaveTextContent("Nothing changed yet")
    expect(update).not.toHaveBeenCalled()
  })

  it("adds a domain to the company and words wcat's refusal of a free mail domain", async () => {
    const user = await openTab()
    const company = await screen.findByRole("region", { name: "Your company" })
    expect(within(company).getByText("northwind.example")).toBeInTheDocument()

    const field = within(company).getByRole("textbox", { name: "Website domains" })
    await user.type(field, "northwind.dev{Enter}")
    expect(await within(company).findByText("northwind.dev")).toBeInTheDocument()

    vi.spyOn(platform, "ownerCompanyUpdate").mockRejectedValueOnce(
      new CommandError("failed", "organization.domain-free-mail"),
    )
    await user.type(field, "gmail.com{Enter}")
    expect(await within(company).findByText(/names no company/)).toBeInTheDocument()
  })

  it("offers the Files tool when it is not installed, keeping the texts editable", async () => {
    const read = await platform.ownerRead()
    if (read.kind !== "ready") throw new Error("the mock should be ready")
    vi.spyOn(platform, "ownerRead").mockResolvedValue({ ...read, files: { kind: "missing" } })
    await openTab()
    const you = await screen.findByRole("region", { name: "About you" })
    expect(within(you).getByText("Files and folders are read by the Files tool.")).toBeInTheDocument()
    expect(within(you).queryByRole("button", { name: "Add files" })).not.toBeInTheDocument()
    expect(within(you).getByRole("textbox", { name: "About you" })).toBeEnabled()
  })
})
