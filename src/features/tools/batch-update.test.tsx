import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { isCommunity, tools } from "@/domain/catalog"
import type { StoreCompat } from "@/domain/compat"
import { platform } from "@/platform/bridge"
import { useCompat } from "@/shared/compat-store"
import { useSystem } from "@/shared/system-store"
import { useTools } from "@/shared/tools-store"
import { endInstalls, fakeInstaller, readyComputer } from "@/testing/onboarding"
import { render, screen, waitFor } from "@/testing/render"
import { ToolsPage } from "./ToolsPage"

const official = tools.filter((t) => !isCommunity(t) && !t.partOf).map((t) => t.id)
const copy = (version: string) => [{ path: "~/.local/bin/x", version, manager: "npm" as const, problem: null }]
const machine = (old: readonly string[], latest: Record<string, string>) =>
  useTools.setState({
    checked: true,
    sessions: {},
    switchFrom: {},
    refreshedAt: Date.now(),
    installs: Object.fromEntries(official.map((id) => [id, copy(old.includes(id) ? "0.1.0" : "1.0.0")])),
    latest: Object.fromEntries(official.map((id) => [id, latest[id] ?? "1.0.0"])),
  })

const view = (id: string, speaks: number) => ({
  id,
  outcome: "answered" as const,
  speaks,
  writable: speaks >= 85,
  reason: null,
  upgrade: null,
  file: { version: 85, minCompatible: 85 },
  exists: true,
  problem: null,
})
const store = (speaks: number): StoreCompat => ({ tools: [view("max", 85), view("tg", speaks)], clients: [] })

beforeEach(() => {
  useSystem.setState({ readiness: readyComputer, error: null })
  vi.spyOn(platform, "storePreflight").mockResolvedValue({
    version: "1.0.0",
    known: true,
    cannotOpen: null,
    alsoUpdate: [],
    stops: [],
  })
})
afterEach(async () => {
  await endInstalls()
  useCompat.setState({ compat: undefined })
  vi.restoreAllMocks()
})

describe("updating tools on the Tools page", () => {
  it("drops an updated tool's old answer about the store at once, and asks again", async () => {
    const npm = fakeInstaller(Object.fromEntries(official.map((id) => [id, "1.0.0"])))
    machine(["tg"], {})
    useCompat.setState({ compat: store(84) })
    let answer: (c: StoreCompat) => void = () => undefined
    const asked = vi.spyOn(platform, "storeCompat").mockReturnValue(
      new Promise((r) => {
        answer = r
      }),
    )
    render(<ToolsPage />)
    expect(screen.getByText(/Can't read storage \(schema 85\)/)).toBeInTheDocument()

    void useTools.getState().install("tg", { check: true, shut: true })
    await npm.whenStarted("tg")
    await npm.finish("tg")
    await waitFor(() => expect(asked).toHaveBeenCalled())
    expect(screen.queryByText(/Can't read storage/)).not.toBeInTheDocument()
    answer(store(85))
    await waitFor(() => expect(useCompat.getState().compat?.tools).toHaveLength(2))
  })

  it("Update all also takes the tools npm only now says are old", async () => {
    const user = userEvent.setup()
    const npm = fakeInstaller(Object.fromEntries(official.map((id) => [id, "1.0.0"])))
    machine(["tg", "files", "wordpress"], { files: "0.1.0", wordpress: "0.1.0" })
    const fresh = vi
      .spyOn(platform, "latestVersions")
      .mockResolvedValue(Object.fromEntries(official.map((id) => [id, "1.0.0"])))
    render(<ToolsPage />)

    await user.click(screen.getByRole("button", { name: "Update all (1)" }))
    await npm.whenStarted("tg")
    await waitFor(() => expect(useTools.getState().sessions.files?.step).toBe("queued"))
    expect(useTools.getState().sessions.wordpress?.step).toBe("queued")
    expect(fresh).toHaveBeenCalledWith(true)

    const bar = screen.getByRole("progressbar", { name: "Progress of all installs and updates" })
    expect(screen.getByText(/1 of 3/)).toBeInTheDocument()
    await npm.finish("tg")
    await waitFor(() => expect(Number(bar.getAttribute("aria-valuenow"))).toBeGreaterThanOrEqual(33))
  })
})
