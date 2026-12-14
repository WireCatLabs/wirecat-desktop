import { afterEach, describe, expect, it, vi } from "vitest"
import { boxPlatform, unlockLine } from "./box"
import { platform } from "./bridge"

const BOX = "radxa@radxa7a.local"

afterEach(() => vi.restoreAllMocks())

/** The box's answers by command; events are sent before the answer, as the box does. */
function box(answers: Record<string, unknown>, events: Record<string, unknown[]> = {}) {
  return vi.spyOn(platform, "remoteInvoke").mockImplementation(async (_host, cmd, _args, onEvent) => {
    for (const e of events[cmd] ?? []) onEvent(e)
    return answers[cmd] ?? null
  })
}

describe("the window pointed at a WireCat Box", () => {
  it("refuses every command the box does not serve instead of running it on this computer", async () => {
    const invoke = box({})
    const uninstall = vi.spyOn(platform, "uninstall")
    const remote = boxPlatform(BOX, platform)
    await expect(remote.uninstall("tg", () => undefined)).rejects.toThrow(
      /uninstall is not available on another computer/,
    )
    await expect(remote.openSetup("tg", "personal")).rejects.toThrow(/not available on another computer/)
    expect(uninstall).not.toHaveBeenCalled()
    expect(invoke).not.toHaveBeenCalled()
  })

  it("keeps what belongs to the window's computer: opening a page, the window itself", async () => {
    const open = vi.spyOn(platform, "openUrl").mockResolvedValue()
    const remote = boxPlatform(BOX, platform)
    await remote.openUrl("https://accounts.example.com/")
    expect(open).toHaveBeenCalledWith("https://accounts.example.com/")
    expect(remote.box).toBe(BOX)
    expect(remote.kind).toBe(platform.kind)
  })

  it("sets an account's schedule on the box by name", async () => {
    const on = { state: "on", when: "every 1h", every: "1h", daily: null, last: null }
    const invoke = box({ sync_schedule_set: on })
    const remote = boxPlatform(BOX, platform)
    await expect(remote.syncScheduleSet("tg", "personal", "1h")).resolves.toEqual(on)
    expect(invoke).toHaveBeenCalledWith(
      BOX,
      "sync_schedule_set",
      { id: "tg", profile: "personal", every: "1h", at: null },
      expect.any(Function),
    )
    await expect(remote.syncScheduleTest("tg", "personal")).rejects.toThrow(/not available on another computer/)
  })

  it("sends an install to the box by name and hands its events on", async () => {
    const step = { event: "step", step: "install" }
    const invoke = box({}, { install_tool: [step] })
    const seen: unknown[] = []
    await boxPlatform(BOX, platform).install("tg", (e) => seen.push(e))
    expect(invoke).toHaveBeenCalledWith(BOX, "install_tool", { id: "tg" }, expect.any(Function))
    expect(seen).toEqual([step])
  })

  it("fails a sign-in step it cannot read, as the local bridge does", async () => {
    box({}, { sign_in: [{ event: "qr", text: "▀▄", expiresAt: null, scan: null }, { event: "fromTheFuture" }] })
    const seen: { event: string }[] = []
    await boxPlatform(BOX, platform).signIn("wa", "qr", "personal", (e) => seen.push(e))
    expect(seen.map((e) => e.event)).toEqual(["qr", "failed"])
  })

  it("never says signed out while the box's keyring is locked", async () => {
    box({
      box_status: { version: "0.12.20", keyring: "locked", credentialStorage: "keyring" },
      list_profiles: [{ name: "personal", signedIn: false }],
    })
    const remote = boxPlatform(BOX, platform)
    await remote.boxStatus?.()
    expect(await remote.listProfiles("tg")).toEqual([{ name: "personal", signedIn: null }])
  })

  it("waits for the keyring's state before it shows a profile's sign-in", async () => {
    let answerStatus: (v: unknown) => void = () => undefined
    vi.spyOn(platform, "remoteInvoke").mockImplementation(async (_host, cmd) =>
      cmd === "box_status" ? new Promise((r) => (answerStatus = r)) : [{ name: "personal", signedIn: false }],
    )
    const profiles = boxPlatform(BOX, platform).listProfiles("tg")
    answerStatus({ version: "0.12.20", keyring: "locked", credentialStorage: "keyring" })
    expect(await profiles).toEqual([{ name: "personal", signedIn: null }])
  })

  it("reads an unknown keyring state from a newer box as unknown", async () => {
    box({ box_status: { version: "0.13.0", keyring: "sealed", credentialStorage: null } })
    expect((await boxPlatform(BOX, platform).boxStatus?.())?.keyring).toBe("unknown")
  })

  it("names the line that unlocks the keyring, for the owner's own terminal", () => {
    expect(unlockLine(BOX)).toBe("ssh -t radxa@radxa7a.local .local/bin/keyring-unlock")
  })
})
