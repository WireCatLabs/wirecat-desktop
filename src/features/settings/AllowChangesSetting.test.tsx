import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { platform } from "@/platform/bridge"
import { useTools } from "@/shared/tools-store"
import { render, screen } from "@/testing/render"
import { AllowChangesSetting } from "./AllowChangesSetting"

const copy = (version: string) => [{ path: "/bin/x", version, manager: "npm", problem: null }]
const row = (on: boolean) => ({ on, from: "shared config" })

describe("Changes in every tool", () => {
  beforeEach(() => {
    useTools.setState({ installs: { tg: copy("0.139.0"), drive: copy("0.82.0") } })
  })

  it("reads the switch from the first tool that reports it and turns it on through that tool", async () => {
    vi.spyOn(platform, "writesShow").mockImplementation(async (id) =>
      id === "tg" ? { tool: null, all: null } : { tool: row(true), all: row(false) },
    )
    const set = vi.spyOn(platform, "writesSet").mockResolvedValue()
    render(<AllowChangesSetting />)
    const toggle = await screen.findByRole("switch", { name: "Allow changes in every tool" })
    expect(toggle).toHaveAttribute("aria-checked", "false")
    expect(screen.getByText("Off. Every tool only reads.")).toBeInTheDocument()
    await userEvent.click(toggle)
    expect(set).toHaveBeenCalledWith("drive", true, true)
  })

  it("asks for updates when the tools that answer have no switch, though another failed", async () => {
    vi.spyOn(platform, "writesShow").mockImplementation(async (id) => {
      if (id === "tg") throw new Error("the store is busy")
      return { tool: null, all: null }
    })
    render(<AllowChangesSetting />)
    expect(await screen.findByText(/No installed tool has this switch yet/)).toBeInTheDocument()
    expect(screen.queryByRole("switch")).toBeNull()
  })

  it("says the read failed when no tool answered", async () => {
    vi.spyOn(platform, "writesShow").mockRejectedValue(new Error("the store is busy"))
    render(<AllowChangesSetting />)
    expect(await screen.findByText("Could not read whether changes are allowed.")).toBeInTheDocument()
    expect(screen.queryByText(/No installed tool has this switch yet/)).toBeNull()
  })

  it("shows a refusal in the tool's words, and the owner's hint only for its own reason", async () => {
    vi.spyOn(platform, "writesShow").mockResolvedValue({ tool: row(true), all: row(false) })
    const set = vi.spyOn(platform, "writesSet").mockRejectedValue(new Error("permission.owner-only"))
    render(<AllowChangesSetting />)
    const toggle = await screen.findByRole("switch", { name: "Allow changes in every tool" })
    await userEvent.click(toggle)
    expect(await screen.findByText(/Only you can turn changes on/)).toBeInTheDocument()
    set.mockRejectedValue(new Error("this process is read-only (WCTG_READ_ONLY is set)"))
    await userEvent.click(toggle)
    expect(await screen.findByText("this process is read-only (WCTG_READ_ONLY is set)")).toBeInTheDocument()
    expect(screen.queryByText(/Only you can turn changes on/)).toBeNull()
  })
})
