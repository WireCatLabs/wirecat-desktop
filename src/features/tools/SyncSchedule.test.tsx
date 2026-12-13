import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { findTool } from "@/domain/catalog"
import { failureSuperseded } from "@/domain/sync"
import type { ScheduleRun, SyncSchedule as State } from "@/platform/bindings"
import { platform } from "@/platform/bridge"
import { useMachineSetup } from "@/shared/machine-setup-store"
import { render, screen, waitFor, within } from "@/testing/render"
import { useBox } from "./box-store"
import { SyncSchedule } from "./SyncSchedule"
import { syncKey, useSync } from "./sync-store"

const email = findTool("email") as NonNullable<ReturnType<typeof findTool>>
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
const run = (over: Partial<ScheduleRun> = {}): ScheduleRun => ({
  at: ago(3),
  exitCode: 0,
  reason: null,
  failures: null,
  failingSince: null,
  costUsd: null,
  skipped: null,
  deliveries: [],
  ...over,
})

beforeEach(() => {
  useSync.setState({ runs: {}, last: {}, schedules: {}, profiles: {} })
  useBox.setState({ host: null, status: null })
})

const failingWith = (reason: string) =>
  vi.spyOn(platform, "syncScheduleStatus").mockResolvedValue({
    state: "on",
    when: "every 5m",
    every: "5m",
    daily: null,
    last: run({ exitCode: 4, reason, failures: 1, failingSince: ago(600) }),
  })

describe("a timed run's failure as cli-core records it", () => {
  it("reads the code and the reason id from `<code> (<reason>)`", async () => {
    failingWith("authentication_error (auth.failed)")
    render(<SyncSchedule tool={email} profile="personal" />)
    const region = await screen.findByRole("region", { name: "Sync schedule of Email personal" })
    expect(await within(region).findByRole("button", { name: "Reconnect" })).toBeInTheDocument()
    expect(region).not.toHaveTextContent("auth.failed")
  })

  it("tells a keyring that would not open from a sign-in that ended", async () => {
    failingWith("provider_unavailable (credentials.unreachable)")
    render(<SyncSchedule tool={email} profile="personal" />)
    const region = await screen.findByRole("region", { name: "Sync schedule of Email personal" })
    expect(await within(region).findByText(/failed \(Could not read the sign-in\)/)).toBeInTheDocument()
    expect(within(region).queryByRole("button", { name: "Reconnect" })).not.toBeInTheDocument()
  })
})

describe("an account's schedule on a WireCat Box", () => {
  const BOX = "radxa@radxa7a.local"
  const status = (keyring: "locked" | "unlocked") => ({
    version: "0.12.20",
    keyring,
    credentialStorage: "keyring",
    timers: { credentialStorage: "keyring", linger: true },
  })

  it("shows a run that failed while the box's keyring is locked as the keyring, never as signed out", async () => {
    useBox.setState({ host: BOX, status: status("locked") })
    failingWith("authentication_error (auth.failed)")
    render(<SyncSchedule tool={email} profile="personal" />)
    const region = await screen.findByRole("region", { name: "Sync schedule of Email personal" })
    expect(
      await within(region).findByText(/failed \(the keyring on the remote computer was locked\)/),
    ).toBeInTheDocument()
    expect(within(region).queryByRole("button", { name: "Reconnect" })).not.toBeInTheDocument()
    expect(region).not.toHaveTextContent(/sign-in .* has ended/)
  })

  it("says the timer runs on the box, and leaves this computer's first-run choices alone", async () => {
    useBox.setState({ host: BOX, status: status("unlocked") })
    vi.spyOn(platform, "syncScheduleStatus").mockResolvedValue({ state: "off" })
    vi.spyOn(platform, "syncScheduleSet").mockResolvedValue({
      state: "on",
      when: "every 5m",
      every: "5m",
      daily: null,
      last: null,
    })
    const byHand = vi.spyOn(useMachineSetup.getState(), "byHand")
    const user = userEvent.setup()
    render(<SyncSchedule tool={email} profile="personal" />)
    const region = await screen.findByRole("region", { name: "Sync schedule of Email personal" })
    await user.click(within(region).getByRole("button", { name: "Sync on a schedule" }))
    expect(
      within(region).getByText(/on radxa@radxa7a.local. It runs there even when this computer is off/),
    ).toBeInTheDocument()
    await user.click(within(region).getByRole("button", { name: "Turn on" }))
    expect(await within(region).findByText(/Syncs on its own every 5 min/)).toBeInTheDocument()
    expect(byHand).not.toHaveBeenCalled()
  })
})

describe("an account's sync on a timer", () => {
  it("offers the catalog's intervals and turns it on with the tool's own schedule command", async () => {
    vi.spyOn(platform, "syncScheduleStatus").mockResolvedValue({ state: "off" })
    const set = vi
      .spyOn(platform, "syncScheduleSet")
      .mockResolvedValue({ state: "on", when: "every 15m", every: "15m", daily: null, last: null })
    const user = userEvent.setup()
    render(<SyncSchedule tool={email} profile="personal" />)
    const region = await screen.findByRole("region", { name: "Sync schedule of Email personal" })
    await user.click(within(region).getByRole("button", { name: "Sync on a schedule" }))
    const how = within(region).getByRole("combobox", { name: "How often" })
    expect(how).toHaveTextContent("5 min")
    await user.click(how)
    await user.click(screen.getByRole("option", { name: "15 min" }))
    await user.click(within(region).getByRole("button", { name: "Turn on" }))
    expect(set).toHaveBeenCalledWith("email", "personal", "15m")
    expect(await within(region).findByText(/Syncs on its own every 15 min · no run yet/)).toBeInTheDocument()
  })

  it("offers Reconnect when a timed run was refused for its sign-in, in words instead of the error's id", async () => {
    vi.spyOn(platform, "syncScheduleStatus").mockResolvedValue({
      state: "on",
      when: "every 5m",
      every: "5m",
      daily: null,
      last: run({ exitCode: 4, reason: "authentication_error", failures: 1, failingSince: ago(600) }),
    })
    render(<SyncSchedule tool={email} profile="personal" />)
    const region = await screen.findByRole("region", { name: "Sync schedule of Email personal" })
    expect(await within(region).findByText("Your Email sign-in for personal has ended.")).toBeInTheDocument()
    expect(within(region).getByRole("button", { name: "Reconnect" })).toBeInTheDocument()
    expect(region).not.toHaveTextContent("authentication_error")
  })

  it("shows the latest timed run, its failing streak, and turns off with schedule remove", async () => {
    vi.spyOn(platform, "syncScheduleStatus").mockResolvedValue({
      state: "on",
      when: "every 5m",
      every: "5m",
      daily: null,
      last: run({ exitCode: 2, reason: "configuration_error", failures: 41, failingSince: ago(600) }),
    })
    const set = vi.spyOn(platform, "syncScheduleSet").mockResolvedValue({ state: "off" })
    const user = userEvent.setup()
    render(<SyncSchedule tool={email} profile="personal" />)
    const region = await screen.findByRole("region", { name: "Sync schedule of Email personal" })
    expect(await within(region).findByText(/failed$/)).toBeInTheDocument()
    expect(region).not.toHaveTextContent("configuration_error")
    expect(region).toHaveTextContent(/Scheduled syncs fail since .*, 41 in a row/)
    await user.click(within(region).getByRole("button", { name: "Change schedule" }))
    await user.click(within(region).getByRole("button", { name: "Turn off" }))
    expect(set).toHaveBeenCalledWith("email", "personal", null)
    expect(await within(region).findByRole("button", { name: "Sync on a schedule" })).toBeInTheDocument()
    expect(useMachineSetup.getState().offByHand).toContain("email:personal")
  })

  it("says what the tool answered when it refuses", async () => {
    vi.spyOn(platform, "syncScheduleStatus").mockResolvedValue({ state: "off" })
    vi.spyOn(platform, "syncScheduleSet").mockRejectedValue(new Error("systemctl --user is not available"))
    const user = userEvent.setup()
    render(<SyncSchedule tool={email} profile="personal" />)
    const region = await screen.findByRole("region", { name: "Sync schedule of Email personal" })
    await user.click(within(region).getByRole("button", { name: "Sync on a schedule" }))
    await user.click(within(region).getByRole("button", { name: "Turn on" }))
    expect(await within(region).findByText("Could not change the schedule.")).toBeInTheDocument()
    await user.click(within(region).getByRole("button", { name: "Details" }))
    expect(await within(region).findByText("systemctl --user is not available")).toBeInTheDocument()
  })
})

describe("a failed sync from this window", () => {
  const failed = (endedAt: number) =>
    useSync.setState({
      runs: {
        [syncKey("email", "personal")]: {
          phase: "failed",
          startedAt: endedAt - 1000,
          endedAt,
          stage: null,
          progress: null,
          stopping: false,
          summary: null,
          failure: { message: "", code: "configuration_error", reason: null, run: null },
        },
      },
    })

  it("clears once the account's timer ran it again successfully", async () => {
    failed(Date.now() - 60 * 60_000)
    const next: State = { state: "on", when: "every 5m", every: "5m", daily: null, last: run({ at: ago(2) }) }
    vi.spyOn(platform, "syncScheduleStatus").mockResolvedValue(next)
    await useSync.getState().loadSchedule("email", "personal")
    expect(useSync.getState().runs[syncKey("email", "personal")]).toBeUndefined()
  })

  it("stays while the timed runs after it fail too, or ran before it", async () => {
    failed(Date.now() - 60 * 60_000)
    vi.spyOn(platform, "syncScheduleStatus").mockResolvedValue({
      state: "on",
      when: "every 5m",
      every: "5m",
      daily: null,
      last: run({ at: ago(2), exitCode: 2 }),
    })
    await useSync.getState().loadSchedule("email", "personal")
    expect(useSync.getState().runs[syncKey("email", "personal")]?.phase).toBe("failed")

    expect(failureSuperseded(Date.now(), ago(5), null)).toBe(false)
    expect(failureSuperseded(Date.now() - 10 * 60_000, ago(5), null)).toBe(true)
    expect(failureSuperseded(null, ago(5), null)).toBe(false)
  })

  it("clears when the tool lists a newer successful sync", async () => {
    failed(Date.now() - 60 * 60_000)
    vi.spyOn(platform, "syncLast").mockResolvedValue({ at: ago(1), left: null, known: true, live: false })
    await useSync.getState().loadLast("email", "personal")
    await waitFor(() => expect(useSync.getState().runs[syncKey("email", "personal")]).toBeUndefined())
  })
})
