import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { platform } from "@/platform/bridge"
import { CommandError } from "@/platform/command-error"
import { render, screen } from "@/testing/render"
import { RemoteSetting } from "./RemoteSetting"
import { useRemoteHost } from "./remote-host"

afterEach(() => {
  vi.restoreAllMocks()
  useRemoteHost.setState({ host: "" })
})

const BOX = "radxa@radxa7a.local"
const copy = (id: string, version: string) => ({
  id,
  installs: [{ path: `/home/radxa/bin/${id}`, version, manager: "npm", problem: null }],
  switchFrom: null,
})

async function lookAtBox() {
  await userEvent.type(screen.getByRole("textbox", { name: "SSH address" }), BOX)
  await userEvent.click(screen.getByRole("button", { name: "Look" }))
}

describe("WireCat on another computer", () => {
  it("lists the tools installed on the box with their versions and remembers the address", async () => {
    const detect = vi
      .spyOn(platform, "remoteDetectTools")
      .mockResolvedValue([copy("tg", "0.231.0"), copy("memo", "3.6.1"), { id: "wa", installs: [], switchFrom: null }])
    render(<RemoteSetting />)
    await lookAtBox()
    expect(detect).toHaveBeenCalledWith(BOX, true)
    expect(await screen.findByText(`Tools on ${BOX}`)).toBeInTheDocument()
    expect(screen.getByText("0.231.0")).toBeInTheDocument()
    expect(screen.getByText("3.6.1")).toBeInTheDocument()
    expect(screen.getByText("1 other tool is not installed there.")).toBeInTheDocument()
    expect(useRemoteHost.getState().host).toBe(BOX)
  })

  it("checks the profile the owner picks, never one picked for them", async () => {
    vi.spyOn(platform, "remoteDetectTools").mockResolvedValue([copy("tg", "0.231.0")])
    vi.spyOn(platform, "remoteListProfiles").mockResolvedValue([
      { name: "personal", signedIn: true },
      { name: "work", signedIn: false },
    ])
    const diagnose = vi.spyOn(platform, "remoteDiagnose").mockResolvedValue({
      command: "tg personal doctor --record --json",
      exitCode: 0,
      durationMs: 1840,
      report: { ok: true },
      stderr: "",
    })
    render(<RemoteSetting />)
    await lookAtBox()
    await userEvent.click(await screen.findByRole("button", { name: "Check" }))
    const personal = await screen.findByRole("button", { name: "Check personal" })
    expect(screen.getByRole("button", { name: /^Check work.*signed out$/ })).toBeInTheDocument()
    expect(diagnose).not.toHaveBeenCalled()
    await userEvent.click(personal)
    expect(diagnose).toHaveBeenCalledWith(BOX, "tg", "personal")
    expect(await screen.findByText("The check passed in 1.8 s.")).toBeInTheDocument()
  })

  it("runs the check at once for a tool without profiles", async () => {
    vi.spyOn(platform, "remoteDetectTools").mockResolvedValue([copy("memo", "3.6.1")])
    vi.spyOn(platform, "remoteListProfiles").mockResolvedValue(null)
    const diagnose = vi.spyOn(platform, "remoteDiagnose").mockResolvedValue({
      command: "wcat doctor --record --json",
      exitCode: 1,
      durationMs: 700,
      report: null,
      stderr: "",
    })
    render(<RemoteSetting />)
    await lookAtBox()
    await userEvent.click(await screen.findByRole("button", { name: "Check" }))
    expect(diagnose).toHaveBeenCalledWith(BOX, "memo", null)
    expect(await screen.findByText("The check found problems (exit code 1, 0.7 s).")).toBeInTheDocument()
  })

  it("says what SSH answered when the box cannot be reached", async () => {
    const why = `Could not reach ${BOX} over SSH: ssh: connect to host radxa7a.local port 22: No route to host.`
    vi.spyOn(platform, "remoteDetectTools").mockRejectedValue(new CommandError("failed", why))
    render(<RemoteSetting />)
    await lookAtBox()
    expect(await screen.findByText(why)).toBeInTheDocument()
    expect(screen.queryByText(`Tools on ${BOX}`)).not.toBeInTheDocument()
  })
})
