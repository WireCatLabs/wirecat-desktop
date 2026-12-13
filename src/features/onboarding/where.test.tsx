import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { machineMessages } from "@/features/settings"
import { useBox } from "@/features/tools"
import { platform } from "@/platform/bridge"
import { CommandError } from "@/platform/command-error"
import { useNav } from "@/shared/nav"
import { useOnboarding } from "@/shared/onboarding-store"
import { useRemoteHost } from "@/shared/remote-host"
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
})
