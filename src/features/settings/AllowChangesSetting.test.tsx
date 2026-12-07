import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { platform } from "@/platform/bridge"
import { useTools } from "@/shared/tools-store"
import { render, screen } from "@/testing/render"
import { AllowChangesSetting } from "./AllowChangesSetting"

const copy = (version: string) => [{ path: "/bin/x", version, manager: "npm", problem: null }]
const row = (on: boolean) => ({ on, from: "shared config", locked: false })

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

  it("asks for updates when no installed tool has the switch", async () => {
    vi.spyOn(platform, "writesShow").mockResolvedValue({ tool: null, all: null })
    render(<AllowChangesSetting />)
    expect(await screen.findByText(/No installed tool has this switch yet/)).toBeInTheDocument()
    expect(screen.queryByRole("switch")).toBeNull()
  })
})
