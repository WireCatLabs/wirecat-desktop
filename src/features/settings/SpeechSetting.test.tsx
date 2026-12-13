import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { platform } from "@/platform/bridge"
import type { SpeechSetting as Setting } from "@/platform/recordings-schemas"
import { useTools } from "@/shared/tools-store"
import { render, screen } from "@/testing/render"
import { SpeechSetting } from "./SpeechSetting"
import { useSpeech } from "./speech-store"

const local: Setting = {
  engine: "local",
  chosen: false,
  model: null,
  baseUrl: null,
  addressFrom: null,
  origin: null,
  leavesComputer: false,
  key: { stored: false, source: null },
}
const openai: Setting = {
  engine: "openai",
  chosen: true,
  model: "gpt-transcribe",
  baseUrl: "https://api.openai.com/v1",
  addressFrom: "openai",
  origin: "https://api.openai.com",
  leavesComputer: true,
  key: { stored: true, source: "keyring" },
}

describe("Transcription", () => {
  beforeEach(() => {
    useTools.setState({
      installs: { memo: [{ path: "/bin/wcat", version: "3.10.19", manager: "npm", problem: null }] },
    })
    useSpeech.setState({ answer: null, error: null, busy: null, actionError: null, removal: null })
  })

  it("removes a key while the keyring does not answer, and says a copy there may remain", async () => {
    const unknown = { ...openai, key: { stored: null, source: null } }
    vi.spyOn(platform, "speechStatus").mockResolvedValue({ state: "ready", setting: unknown })
    // wcat 3.10.19's answer with no keyring, captured in a throwaway HOME.
    const remove = vi
      .spyOn(platform, "speechKeyRemove")
      .mockResolvedValue({ removed: true, removedFrom: ["file"], stillFound: false, keyringAnswered: false })
    const user = userEvent.setup()
    render(<SpeechSetting />)

    expect(await screen.findByText(/cannot tell whether a key is kept there/)).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Remove the key" }))

    expect(remove).toHaveBeenCalledWith("https://api.openai.com")
    expect(await screen.findByText("The key is removed from the file only you can read.")).toBeInTheDocument()
    expect(screen.getByText(/a copy kept there may remain/)).toBeInTheDocument()
  })

  it("says where audio goes now, and goes back to this computer with wcat's answer", async () => {
    vi.spyOn(platform, "speechStatus").mockResolvedValue({ state: "ready", setting: openai })
    const set = vi.spyOn(platform, "speechSet").mockResolvedValue({ ...local, chosen: true })
    const user = userEvent.setup()
    render(<SpeechSetting />)

    expect(await screen.findByText("Now: audio leaves this computer for api.openai.com.")).toBeInTheDocument()
    expect(screen.getByText("A key is stored (in the system keyring).")).toBeInTheDocument()

    await user.click(screen.getByRole("radio", { name: "On this computer" }))
    await user.click(screen.getByRole("button", { name: "Save" }))

    expect(set).toHaveBeenCalledWith({ engine: "local", model: null, baseUrl: null })
    expect(await screen.findByText("Now: audio stays on this computer.")).toBeInTheDocument()
  })

  it("puts a refused address on the address field", async () => {
    vi.spyOn(platform, "speechStatus").mockResolvedValue({ state: "ready", setting: local })
    vi.spyOn(platform, "speechSet").mockRejectedValue(new Error("model.address-refused"))
    const user = userEvent.setup()
    render(<SpeechSetting />)

    await user.click(await screen.findByRole("radio", { name: "A speech service" }))
    await user.type(screen.getByLabelText("Service address"), "http://speech.acme-test.org/v1")
    await user.click(screen.getByRole("button", { name: "Save" }))

    expect(screen.getByLabelText("Service address")).toHaveAccessibleDescription(/wcat does not take this address/)
  })

  it("words a change refused from an agent's terminal", async () => {
    vi.spyOn(platform, "speechStatus").mockResolvedValue({ state: "ready", setting: openai })
    vi.spyOn(platform, "speechUnset").mockRejectedValue(new Error("ai.owner-only"))
    const user = userEvent.setup()
    render(<SpeechSetting />)

    await user.click(await screen.findByRole("button", { name: "Back to the default" }))

    expect(await screen.findByText(/WireCat was started from an AI agent's terminal/)).toBeInTheDocument()
  })

  it("asks to unlock the keyring when it is locked, whichever name wcat gives the reason", async () => {
    // Rust turns cli-base 3.8's credentials.unreachable into this reason (speech.rs `worded`).
    vi.spyOn(platform, "speechStatus").mockResolvedValue({ state: "ready", setting: openai })
    vi.spyOn(platform, "speechUnset").mockRejectedValue(new Error("keyring.unreachable"))
    const user = userEvent.setup()
    render(<SpeechSetting />)

    await user.click(await screen.findByRole("button", { name: "Back to the default" }))

    expect(await screen.findByText(/The system keyring did not answer.*Unlock the keyring/)).toBeInTheDocument()
  })

  it("offers the default when the saved setting is broken", async () => {
    vi.spyOn(platform, "speechStatus").mockRejectedValue(new Error("ai.setting-invalid"))
    const unset = vi.spyOn(platform, "speechUnset").mockResolvedValue(local)
    const user = userEvent.setup()
    render(<SpeechSetting />)

    expect(await screen.findByText(/The saved transcription setting is broken/)).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Back to the default" }))

    expect(unset).toHaveBeenCalled()
    expect(await screen.findByText("Now: audio stays on this computer.")).toBeInTheDocument()
  })

  it("asks for a key before sending one, then hands it to wcat for the setting's address", async () => {
    vi.spyOn(platform, "speechStatus").mockResolvedValue({
      state: "ready",
      setting: { ...openai, key: { stored: false, source: null } },
    })
    const keySet = vi.spyOn(platform, "speechKeySet").mockResolvedValue({ stored: true, source: "keyring" })
    const user = userEvent.setup()
    render(<SpeechSetting />)

    await user.click(await screen.findByRole("button", { name: "Save the key" }))
    expect(screen.getByText("Paste the key first.")).toBeInTheDocument()
    expect(keySet).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText("API key"), "sk-test-123")
    await user.click(screen.getByRole("button", { name: "Save the key" }))

    expect(keySet).toHaveBeenCalledWith("https://api.openai.com", "sk-test-123")
  })

  it("saves the key, not the setting, on Enter in the key field", async () => {
    vi.spyOn(platform, "speechStatus").mockResolvedValue({ state: "ready", setting: openai })
    const set = vi.spyOn(platform, "speechSet")
    const keySet = vi.spyOn(platform, "speechKeySet").mockResolvedValue({ stored: true, source: "keyring" })
    const user = userEvent.setup()
    render(<SpeechSetting />)

    await user.type(await screen.findByLabelText("API key"), "sk-test-456{Enter}")

    expect(keySet).toHaveBeenCalledWith("https://api.openai.com", "sk-test-456")
    expect(set).not.toHaveBeenCalled()
  })

  it("puts an address that is not http or https on the field before asking wcat", async () => {
    vi.spyOn(platform, "speechStatus").mockResolvedValue({ state: "ready", setting: openai })
    const set = vi.spyOn(platform, "speechSet")
    const user = userEvent.setup()
    render(<SpeechSetting />)

    await user.type(await screen.findByLabelText("Service address"), "ftp://speech.acme-test.org")
    await user.click(screen.getByRole("button", { name: "Save" }))

    expect(set).not.toHaveBeenCalled()
    expect(screen.getByLabelText("Service address")).toHaveAccessibleDescription(/wcat does not take this address/)
  })

  it("offers the wcat update when wcat is older than 3.10.19", async () => {
    vi.spyOn(platform, "speechStatus").mockResolvedValue({ state: "old", version: "3.10.16", need: "3.10.19" })
    render(<SpeechSetting />)

    expect(await screen.findByText(/3\.10\.19/)).toBeInTheDocument()
  })
})
