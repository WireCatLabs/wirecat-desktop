import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { platform } from "@/platform/bridge"
import { useRemoteHost } from "@/shared/remote-host"
import { useTools } from "@/shared/tools-store"
import { act, render, screen } from "@/testing/render"
import { BoxBar } from "./BoxBar"
import { useBox } from "./box-store"

const BOX = "radxa@radxa7a.local"

afterEach(() => {
  act(() => useBox.getState().show(null))
  vi.restoreAllMocks()
})

function boxWith(keyring: string, timers?: unknown) {
  const status = { version: "0.12.20", keyring, credentialStorage: "keyring", timers }
  return vi.spyOn(platform, "remoteInvoke").mockImplementation(async (_host, cmd) => {
    if (cmd === "box_status") return status
    if (cmd === "detect_tools") return [{ id: "tg", installs: [], switchFrom: null }]
    return cmd === "latest_versions" || cmd === "deprecated_tools" ? {} : null
  })
}

describe("the Tools page on a WireCat Box", () => {
  it("shows nothing new until Settings keeps a box's address", () => {
    render(<BoxBar />)
    expect(screen.queryByRole("group", { name: "Computer" })).not.toBeInTheDocument()
  })

  it("switches to the box, and the keyring locked after a reboot reads as a step to take, not as signed out", async () => {
    useRemoteHost.setState({ host: BOX })
    const invoke = boxWith("locked")
    render(<BoxBar />)
    await userEvent.click(screen.getByRole("radio", { name: BOX }))
    expect(await screen.findByText(/The keyring on the remote computer is locked/)).toBeInTheDocument()
    expect(screen.getByText("ssh -t radxa@radxa7a.local .local/bin/keyring-unlock")).toBeInTheDocument()
    expect(screen.getByText(/now run on radxa@radxa7a.local, with WireCat 0.12.20/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "How to set this up" })).toHaveAttribute(
      "href",
      "https://wirecat.dev/en/docs/desktop/remote-computer",
    )
    expect(invoke).toHaveBeenCalledWith(BOX, "detect_tools", { fresh: true }, expect.any(Function))
    expect(platform.box).toBe(BOX)
  })

  it("says why a new schedule on the box is refused, with the line that fixes its timers", async () => {
    useRemoteHost.setState({ host: BOX })
    boxWith("unlocked", { credentialStorage: null, linger: true })
    render(<BoxBar />)
    await userEvent.click(screen.getByRole("radio", { name: BOX }))
    expect(await screen.findByText(/its timers do not get WIRECAT_CREDENTIAL_STORAGE=keyring/)).toBeInTheDocument()
    expect(
      screen.getByText(/systemctl --user set-environment WIRECAT_CREDENTIAL_STORAGE=keyring'$/),
    ).toBeInTheDocument()
  })

  it("asks for lingering when the box's timers would stop with the last SSH session", async () => {
    useRemoteHost.setState({ host: BOX })
    boxWith("unlocked", { credentialStorage: "keyring", linger: false })
    render(<BoxBar />)
    await userEvent.click(screen.getByRole("radio", { name: BOX }))
    expect(await screen.findByText(/timers stop when nobody is connected/)).toBeInTheDocument()
    expect(screen.getByText(`ssh -t ${BOX} 'sudo loginctl enable-linger "$USER"'`)).toBeInTheDocument()
  })

  it("says nothing about timers that are ready, or that a box too old to report", async () => {
    useRemoteHost.setState({ host: BOX })
    boxWith("unlocked", { credentialStorage: "keyring", linger: true })
    render(<BoxBar />)
    await userEvent.click(screen.getByRole("radio", { name: BOX }))
    await vi.waitFor(() => expect(useBox.getState().status?.version).toBe("0.12.20"))
    expect(screen.queryByText(/new schedules there are off/)).not.toBeInTheDocument()
  })

  it("asks again after the owner unlocked it, and the notice goes", async () => {
    useRemoteHost.setState({ host: BOX })
    const invoke = boxWith("locked")
    render(<BoxBar />)
    await userEvent.click(screen.getByRole("radio", { name: BOX }))
    await screen.findByText(/The keyring on the remote computer is locked/)
    invoke.mockRestore()
    boxWith("unlocked")
    await userEvent.click(screen.getByRole("button", { name: "Check again" }))
    await vi.waitFor(() => expect(useBox.getState().status?.keyring).toBe("unlocked"))
  })

  it("forgets the box's tools when it turns back to this computer", async () => {
    useRemoteHost.setState({ host: BOX })
    boxWith("unlocked")
    render(<BoxBar />)
    await userEvent.click(screen.getByRole("radio", { name: BOX }))
    await vi.waitFor(() => expect(useTools.getState().checked).toBe(true))
    expect(useTools.getState().installs.tg).toEqual([])
    await userEvent.click(screen.getByRole("radio", { name: "This computer" }))
    expect(platform.box).toBeUndefined()
    expect(useBox.getState().host).toBeNull()
    // This computer's own answer replaces the box's: the browser build's Telegram is installed here.
    await vi.waitFor(() => expect(useTools.getState().installs.tg?.length).toBeGreaterThan(0))
  })

  it("never sends an install to the other computer when the window turns while the store check waits", async () => {
    useRemoteHost.setState({ host: BOX })
    const here = platform
    const localInstall = vi.spyOn(here, "install")
    let answerCheck: (v: unknown) => void = () => undefined
    const invoke = vi.spyOn(here, "remoteInvoke").mockImplementation(async (_host, cmd) => {
      if (cmd === "store_preflight") return new Promise((r) => (answerCheck = r))
      if (cmd === "box_status") return { version: "0.12.20", keyring: "unlocked", credentialStorage: "keyring" }
      if (cmd === "detect_tools") return [{ id: "tg", installs: [], switchFrom: null }]
      return cmd === "latest_versions" || cmd === "deprecated_tools" ? {} : null
    })
    act(() => useBox.getState().show(BOX))
    void useTools.getState().install("tg", { check: true })
    await vi.waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(BOX, "store_preflight", { id: "tg" }, expect.any(Function)),
    )
    act(() => useBox.getState().show(null))
    answerCheck({ version: "1.0.0", known: true, cannotOpen: null, alsoUpdate: [], stops: [] })
    await new Promise((r) => setTimeout(r, 50))
    expect(localInstall).not.toHaveBeenCalled()
    expect(invoke.mock.calls.some(([, cmd]) => cmd === "install_tool")).toBe(false)
  })

  it("says so when the box saves sign-ins to files", async () => {
    useRemoteHost.setState({ host: BOX })
    vi.spyOn(platform, "remoteInvoke").mockImplementation(async (_host, cmd) =>
      cmd === "box_status" ? { version: "0.12.20", keyring: "unlocked", credentialStorage: "file" } : null,
    )
    render(<BoxBar />)
    await userEvent.click(screen.getByRole("radio", { name: BOX }))
    expect(
      await screen.findByText(/The remote computer saves sign-ins to files \(WIRECAT_CREDENTIAL_STORAGE=file/),
    ).toBeInTheDocument()
  })
})
