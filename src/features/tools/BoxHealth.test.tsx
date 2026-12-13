import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { platform } from "@/platform/bridge"
import { CommandError } from "@/platform/command-error"
import { useRemoteHost } from "@/shared/remote-host"
import { act, render, screen } from "@/testing/render"
import { BoxBar } from "./BoxBar"
import { useBox } from "./box-store"

const BOX = "radxa@radxa7a"

afterEach(() => {
  act(() => useBox.getState().show(null))
  vi.restoreAllMocks()
})

const health = (canJoin: boolean, tailscale = true) => ({
  temperatureC: 47.12,
  memory: { available: 3_805_114_368, total: 6_202_478_592 },
  disk: { available: 109_316_943_872, total: 125_528_788_992 },
  uptimeS: 12_525,
  tailscale,
  upgrades: 3,
  wifi: {
    networks: [
      { ssid: "Digi-Ultra", signal: 72, security: "WPA2 WPA3", active: true },
      { ssid: "Casa-5G", signal: 58, security: "WPA2", active: false },
    ],
    canJoin,
  },
})

function boxAnswering(answers: Record<string, (args: Record<string, unknown>) => unknown>) {
  return vi.spyOn(platform, "remoteInvoke").mockImplementation(async (_host, cmd, args) => {
    if (answers[cmd]) return answers[cmd](args)
    if (cmd === "box_status") return { version: "0.12.20", keyring: "locked", credentialStorage: "keyring" }
    if (cmd === "detect_tools") return []
    return cmd === "latest_versions" || cmd === "deprecated_tools" ? {} : null
  })
}

async function openBox() {
  useRemoteHost.setState({ host: BOX })
  render(<BoxBar />)
  await userEvent.click(screen.getByRole("radio", { name: BOX }))
}

describe("the WireCat Box's own state", () => {
  it("shows the box's temperature, space, network, keyring and updates, read over the same connection", async () => {
    boxAnswering({ box_health: () => health(false) })
    await openBox()
    expect(await screen.findByText("47.1 °C")).toBeInTheDocument()
    expect(screen.getByText("3.5 GB free of 5.8 GB")).toBeInTheDocument()
    expect(screen.getByText("102 GB free of 117 GB")).toBeInTheDocument()
    expect(screen.getByText("3 h 28 min")).toBeInTheDocument()
    expect(screen.getByText("Digi-Ultra · 72%")).toBeInTheDocument()
    expect(screen.getByText("3 packages waiting")).toBeInTheDocument()
    expect(screen.getByText(/^locked: unlock it/)).toBeInTheDocument()
    expect(screen.getByText(`ssh -t ${BOX} .local/bin/keyring-unlock`)).toBeInTheDocument()
  })

  it("says a box too old for this panel needs an update, not that it failed", async () => {
    boxAnswering({
      box_health: () => {
        throw new CommandError("failed", "box_health is not available on another computer yet.")
      },
    })
    await openBox()
    expect(await screen.findByText(/too old to report its health/)).toBeInTheDocument()
  })

  it("names the missing package instead of trying to join while NetworkManager wants a password over SSH", async () => {
    const invoke = boxAnswering({ box_health: () => health(false) })
    await openBox()
    await userEvent.click(await screen.findByRole("button", { name: "Wi-Fi networks near the remote computer" }))
    expect(screen.getByText(/A setup package that allows it is coming later/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Join" })).toBeDisabled()
    expect(invoke.mock.calls.some(([, cmd]) => cmd === "wifi_connect")).toBe(false)
  })

  it("warns before the switch, sends the password once, and reads a dropped connection as the expected switch", async () => {
    const join = vi.fn(() => {
      throw new CommandError("failed", `The connection to ${BOX} was lost. Check that the box is on and reachable.`)
    })
    boxAnswering({ box_health: () => health(true), wifi_connect: join })
    await openBox()
    await userEvent.click(await screen.findByRole("button", { name: "Wi-Fi networks near the remote computer" }))
    await userEvent.click(screen.getByRole("button", { name: "Join" }))
    expect(screen.getByText(/WireCat may lose the connection to radxa@radxa7a/)).toBeInTheDocument()
    expect(screen.getByText(/reach the remote computer over Tailscale after the switch/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText("Password for Casa-5G"), "hunter2hunter2")
    await userEvent.click(screen.getByRole("button", { name: "Join Casa-5G" }))
    expect(join).toHaveBeenCalledWith({ ssid: "Casa-5G", password: "hunter2hunter2" })
    expect(await screen.findByText(/dropped while it joined Casa-5G\. That is expected/)).toBeInTheDocument()
    expect(screen.queryByDisplayValue("hunter2hunter2")).not.toBeInTheDocument()
  })

  it("reads a join that never answered as the same expected drop: a box that left the network goes silent", async () => {
    boxAnswering({
      box_health: () => health(true),
      wifi_connect: () => {
        throw new CommandError("failed", `WireCat Desktop on ${BOX} did not answer wifi_connect in time.`)
      },
    })
    await openBox()
    await userEvent.click(await screen.findByRole("button", { name: "Wi-Fi networks near the remote computer" }))
    await userEvent.click(screen.getByRole("button", { name: "Join" }))
    await userEvent.type(screen.getByLabelText("Password for Casa-5G"), "hunter2hunter2")
    await userEvent.click(screen.getByRole("button", { name: "Join Casa-5G" }))
    expect(await screen.findByText(/dropped while it joined Casa-5G/)).toBeInTheDocument()
  })

  it("asks for Tailscale first when the box has none", async () => {
    boxAnswering({ box_health: () => health(true, false) })
    await openBox()
    await userEvent.click(await screen.findByRole("button", { name: "Wi-Fi networks near the remote computer" }))
    await userEvent.click(screen.getByRole("button", { name: "Join" }))
    expect(screen.getByText(/Set up Tailscale on the remote computer first/)).toBeInTheDocument()
  })
})
