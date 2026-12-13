import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { machineMessages } from "@/features/settings"
import { useBox } from "@/features/tools"
import { platform } from "@/platform/bridge"
import { CommandError } from "@/platform/command-error"
import { useMachineSetup } from "@/shared/machine-setup-store"
import { useNav } from "@/shared/nav"
import { useOnboarding } from "@/shared/onboarding-store"
import { useRemoteHost } from "@/shared/remote-host"
import { useTools } from "@/shared/tools-store"
import { currentStep, endInstalls, m, primaryButton, startOnboarding } from "@/testing/onboarding"
import { loadPages } from "@/testing/pages"
import { screen, waitFor, within } from "@/testing/render"

beforeAll(loadPages)

afterEach(async () => {
  await endInstalls()
  useBox.getState().show(null)
  useRemoteHost.setState({ host: "" })
  vi.restoreAllMocks()
})

const BOX = "radxa@radxa7a"
const w = m.welcome.where
const choice = () => screen.getByRole("group", { name: w.label })

async function lookAt(user: ReturnType<typeof startOnboarding>["user"], host: string) {
  await user.click(within(choice()).getByRole("radio", { name: w.box }))
  await user.type(await screen.findByRole("textbox", { name: "SSH address" }), host)
  await user.click(screen.getByRole("button", { name: "Look" }))
}

describe("where WireCat runs, the setup's first question", () => {
  it("starts on this computer and keeps today's flow", async () => {
    const { user } = startOnboarding()
    expect(within(choice()).getByRole("radio", { name: w.here })).toBeChecked()
    expect(screen.getByRole("region", { name: machineMessages.en.title })).toBeInTheDocument()
    expect(screen.queryByRole("textbox", { name: "SSH address" })).not.toBeInTheDocument()
    await user.click(primaryButton(m.flow.getStarted))
    expect(currentStep()).toBe("computer")
  })

  it("holds the button until the box answers, then opens the Tools page on it", async () => {
    const { user } = startOnboarding()
    await user.click(within(choice()).getByRole("radio", { name: w.box }))
    const held = primaryButton(m.flow.getStarted)
    expect(held).toHaveAttribute("aria-disabled", "true")
    expect(held).toHaveAccessibleDescription(w.first)
    expect(screen.getByRole("link", { name: "How to set this up" })).toHaveAttribute(
      "href",
      "https://wirecat.dev/en/docs/desktop/remote-computer",
    )
    await user.click(held)
    expect(currentStep()).toBe("welcome")
    await waitFor(() => expect(screen.queryByRole("region", { name: machineMessages.en.title })).toBeNull())

    await user.type(screen.getByRole("textbox", { name: "SSH address" }), BOX)
    await user.click(screen.getByRole("button", { name: "Look" }))
    expect(await screen.findByText(`Tools on ${BOX}`)).toBeInTheDocument()
    await user.click(primaryButton(w.open(BOX)))

    expect(useOnboarding.getState()).toMatchObject({ status: "done", open: false })
    expect(useNav.getState().active).toBe("tools")
    expect(useBox.getState().host).toBe(BOX)
    // Settings keeps the address, so the owner can change it or turn back to this computer later.
    expect(useRemoteHost.getState().host).toBe(BOX)
    expect(await screen.findByRole("radio", { name: BOX })).toBeChecked()
  })

  it("keeps the button held when ssh cannot reach the address", async () => {
    vi.spyOn(platform, "remoteInvoke").mockRejectedValue(
      new CommandError("failed", "Could not reach nowhere over SSH: ssh: Could not resolve hostname nowhere"),
    )
    const { user } = startOnboarding()
    await lookAt(user, "nowhere")
    expect(await screen.findByText(/Could not resolve hostname nowhere/)).toBeInTheDocument()
    expect(primaryButton(m.flow.getStarted)).toHaveAttribute("aria-disabled", "true")
    expect(useBox.getState().host).toBeNull()
  })

  it("goes back to this computer's setup when the owner changes their mind", async () => {
    const { user } = startOnboarding()
    await lookAt(user, BOX)
    await screen.findByRole("button", { name: w.open(BOX) })
    await user.click(within(choice()).getByRole("radio", { name: w.here }))
    await user.click(primaryButton(m.flow.getStarted))
    expect(currentStep()).toBe("computer")
    expect(useBox.getState().host).toBeNull()
  })

  it("never sets this computer's choices up on the box", async () => {
    const { user } = startOnboarding({
      installed: { tg: "1.0.0" },
      profiles: { tg: [{ name: "personal", signedIn: true }] },
    })
    // An owner who once said Get started with a nightly sync, chose Set up later, and came back for a box.
    useMachineSetup.setState({ answered: true, nightly: true })
    useOnboarding.setState({ status: "later" })
    await waitFor(() => expect(useTools.getState().installs.tg?.length).toBe(1))
    const local = vi.spyOn(platform, "syncScheduleStatus")
    const remote = vi.spyOn(platform, "remoteInvoke")
    await lookAt(user, BOX)
    await user.click(await screen.findByRole("button", { name: w.open(BOX) }))
    await new Promise((r) => setTimeout(r, 500))
    expect(local).not.toHaveBeenCalled()
    expect(remote).not.toHaveBeenCalledWith(BOX, "sync_schedule_status", expect.anything(), expect.anything())
    expect(remote).not.toHaveBeenCalledWith(BOX, "sync_schedule_set", expect.anything(), expect.anything())
  })
})
