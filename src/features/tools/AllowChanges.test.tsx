import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { findTool } from "@/domain/catalog"
import { platform } from "@/platform/bridge"
import { render, screen } from "@/testing/render"
import { AllowChanges } from "./AllowChanges"

const drive = findTool("drive")
if (!drive) throw new Error("drive is in the catalog")
const row = (on: boolean) => ({ on, from: "shared config" })

describe("Allow changes on a tool", () => {
  it("turns the tool's own switch off with its config set", async () => {
    vi.spyOn(platform, "writesShow").mockResolvedValue({ tool: row(true), all: row(true) })
    const set = vi.spyOn(platform, "writesSet").mockResolvedValue()
    render(<AllowChanges tool={drive} />)
    const toggle = await screen.findByRole("switch", { name: "Allow changes in Google Drive" })
    expect(toggle).toHaveAttribute("aria-checked", "true")
    await userEvent.click(toggle)
    expect(set).toHaveBeenCalledWith("drive", false, false)
  })

  it("says when the switch for every tool is off and wins", async () => {
    vi.spyOn(platform, "writesShow").mockResolvedValue({ tool: row(true), all: row(false) })
    render(<AllowChanges tool={drive} />)
    expect(await screen.findByText(/That switch wins over this one/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Open Settings" })).toBeInTheDocument()
  })

  it("explains a turn on refused as not the owner's", async () => {
    vi.spyOn(platform, "writesShow").mockResolvedValue({ tool: row(false), all: row(true) })
    vi.spyOn(platform, "writesSet").mockRejectedValue(new Error("permission.owner-only"))
    render(<AllowChanges tool={drive} />)
    await userEvent.click(await screen.findByRole("switch", { name: "Allow changes in Google Drive" }))
    expect(await screen.findByText("Could not change it.")).toBeInTheDocument()
    expect(screen.getByText(/Only you can turn changes on/)).toBeInTheDocument()
    expect(screen.queryByText(/permission\.owner-only/)).toBeNull()
  })

  it("shows any other refusal in the tool's words, without the owner's hint", async () => {
    const readOnly = "this process is read-only (WCDRIVE_READ_ONLY is set)"
    vi.spyOn(platform, "writesShow").mockResolvedValue({ tool: row(false), all: row(true) })
    vi.spyOn(platform, "writesSet").mockRejectedValue(new Error(readOnly))
    render(<AllowChanges tool={drive} />)
    await userEvent.click(await screen.findByRole("switch", { name: "Allow changes in Google Drive" }))
    expect(await screen.findByText(readOnly)).toBeInTheDocument()
    expect(screen.queryByText(/Only you can turn changes on/)).toBeNull()
  })

  it("shows nothing for a version without the switch", async () => {
    const show = vi.spyOn(platform, "writesShow").mockResolvedValue({ tool: null, all: null })
    render(<AllowChanges tool={drive} />)
    await vi.waitFor(() => expect(show).toHaveBeenCalled())
    expect(screen.queryByRole("switch")).toBeNull()
    expect(screen.queryByRole("heading", { name: "Allow changes" })).toBeNull()
  })
})
