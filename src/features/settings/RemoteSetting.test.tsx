import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { platform } from "@/platform/bridge"
import { CommandError } from "@/platform/command-error"
import { useRemoteHost } from "@/shared/remote-host"
import { render, screen } from "@/testing/render"
import { RemoteSetting } from "./RemoteSetting"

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

/** The box's answers by command, as `remote_invoke` gives them; a CommandError is the box's refusal. */
const box = (answers: Record<string, unknown>) =>
  vi.spyOn(platform, "remoteInvoke").mockImplementation(async (_host, cmd) => {
    const answer = answers[cmd]
    if (answer instanceof Error) throw answer
    return answer
  })

async function lookAtBox() {
  await userEvent.type(screen.getByRole("textbox", { name: "SSH address" }), BOX)
  await userEvent.click(screen.getByRole("button", { name: "Look" }))
}

describe("WireCat on another computer", () => {
  it("lists the tools installed on the box with their versions and remembers the address", async () => {
    const invoke = box({
      detect_tools: [copy("tg", "0.231.0"), copy("memo", "3.6.1"), { id: "wa", installs: [], switchFrom: null }],
    })
    render(<RemoteSetting />)
    await lookAtBox()
    expect(invoke).toHaveBeenCalledWith(BOX, "detect_tools", { fresh: true }, expect.any(Function))
    expect(await screen.findByText(`Tools on ${BOX}`)).toBeInTheDocument()
    expect(screen.getByText("0.231.0")).toBeInTheDocument()
    expect(screen.getByText("3.6.1")).toBeInTheDocument()
    expect(screen.getByText("1 other tool is not installed there.")).toBeInTheDocument()
    expect(useRemoteHost.getState().host).toBe(BOX)
  })

  it("checks the profile the owner picks, never one picked for them", async () => {
    const invoke = box({
      detect_tools: [copy("tg", "0.231.0")],
      list_profiles: [
        { name: "personal", signedIn: true },
        { name: "work", signedIn: false },
      ],
      diagnose: {
        command: "tg personal doctor --record --json",
        exitCode: 0,
        durationMs: 1840,
        report: { ok: true },
        stderr: "",
      },
    })
    const diagnosed = () => invoke.mock.calls.filter(([, cmd]) => cmd === "diagnose").map(([, , args]) => args)
    render(<RemoteSetting />)
    await lookAtBox()
    await userEvent.click(await screen.findByRole("button", { name: "Check" }))
    const personal = await screen.findByRole("button", { name: "Check personal" })
    expect(screen.getByRole("button", { name: /^Check work.*signed out$/ })).toBeInTheDocument()
    expect(diagnosed()).toEqual([])
    await userEvent.click(personal)
    expect(diagnosed()).toEqual([{ id: "tg", profile: "personal" }])
    expect(await screen.findByText("The check passed in 1.8 s.")).toBeInTheDocument()
  })

  it("runs the check at once for a tool without profiles", async () => {
    const invoke = box({
      detect_tools: [copy("memo", "3.6.1")],
      list_profiles: null,
      diagnose: { command: "wcat doctor --record --json", exitCode: 1, durationMs: 700, report: null, stderr: "" },
    })
    render(<RemoteSetting />)
    await lookAtBox()
    await userEvent.click(await screen.findByRole("button", { name: "Check" }))
    expect(invoke).toHaveBeenCalledWith(BOX, "diagnose", { id: "memo", profile: null }, expect.any(Function))
    expect(await screen.findByText("The check found problems (exit code 1, 0.7 s).")).toBeInTheDocument()
  })

  it("says what SSH answered when the box cannot be reached", async () => {
    const why = `Could not reach ${BOX} over SSH: ssh: connect to host radxa7a.local port 22: No route to host.`
    box({ detect_tools: new CommandError("failed", why) })
    render(<RemoteSetting />)
    await lookAtBox()
    expect(await screen.findByText(why)).toBeInTheDocument()
    expect(screen.queryByText(`Tools on ${BOX}`)).not.toBeInTheDocument()
  })
})
