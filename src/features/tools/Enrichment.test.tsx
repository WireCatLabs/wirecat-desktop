import { afterEach, expect, it, vi } from "vitest"
import { findTool } from "@/domain/catalog"
import type { EnrichmentStatus, EnrichmentTarget } from "@/platform/bindings"
import { platform } from "@/platform/bridge"
import { act, fireEvent, render, screen, within } from "@/testing/render"
import { Enrichment } from "./Enrichment"
import { useSync } from "./sync-store"

const memo = findTool("memo") as NonNullable<ReturnType<typeof findTool>>
const target = (provider: string, model: string, host: string, present = false): EnrichmentTarget => ({
  provider,
  model,
  endpointHost: host,
  baseUrl: null,
  key: present
    ? { present: true, source: "keyring", envVar: "OPENAI_API_KEY" }
    : { present: false, source: null, envVar: provider === "openai" ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY" },
  priceKnown: true,
})
const off: EnrichmentStatus = {
  on: false,
  consentedAt: null,
  target: target("openai", "gpt-4o-mini", "api.openai.com"),
  records: 10_444,
  enriched: 0,
  pending: 10_444,
  estimate: { records: 10_444, inputTokens: 689_496, outputTokens: 731_080, usd: 0.5421 },
  perSync: 600,
  syncsNeeded: 18,
  offered: [
    { provider: "openai", model: "gpt-4o-mini", default: true, usdPerMillionInput: 0.15, usdPerMillionOutput: 0.6 },
    {
      provider: "anthropic",
      model: "claude-haiku-5-5",
      default: false,
      usdPerMillionInput: 0.1,
      usdPerMillionOutput: 0.5,
    },
  ],
  measured: { rewordedOff: 0.62, rewordedOn: 0.79, ownWordsFirstOff: 0.54, ownWordsFirstOn: 0.48 },
  keys: true,
  addresses: false,
  deleted: null,
}
const on: EnrichmentStatus = {
  ...off,
  on: true,
  consentedAt: "2026-11-08T09:12:00.000Z",
  target: target("openai", "gpt-4o-mini", "api.openai.com", true),
  enriched: 10_160,
  pending: 284,
  syncsNeeded: 1,
  estimate: { records: 284, inputTokens: 18_744, outputTokens: 19_880, usd: 0.0148 },
}

afterEach(() => vi.restoreAllMocks())

it("is offered only for wcat", () => {
  expect(memo.enrichment).not.toBeNull()
  expect(findTool("tg")?.enrichment).toBeNull()
})

it("shows wcat's price while off, before anything is sent", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: off })
  render(<Enrichment tool={memo} />)

  expect(
    await screen.findByText(/Turning it on would send 10,444 records to OpenAI, for about \$0\.54\./),
  ).toBeInTheDocument()
  expect(screen.getByText(/79 times in 100 instead of 62/)).toBeInTheDocument()
})

it("turns on only after the consent step shows what is sent, to whom, how many, the cost and the missing key", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: off })
  const preview = vi.spyOn(platform, "enrichmentPreview").mockResolvedValue(off)
  const turnOn = vi.spyOn(platform, "enrichmentOn").mockResolvedValue({ ...on, enriched: 0, pending: 10_444 })
  render(<Enrichment tool={memo} />)

  fireEvent.click(await screen.findByRole("button", { name: "Turn on" }))

  const consent = await screen.findByRole("region", { name: "What turning it on sends" })
  expect(preview).toHaveBeenCalledWith("memo", { provider: "openai", model: "gpt-4o-mini", baseUrl: null })
  expect(await within(consent).findByText(/from every account: 10,444 records now/)).toBeInTheDocument()
  expect(within(consent).getByText("It goes to OpenAI (api.openai.com), model gpt-4o-mini.")).toBeInTheDocument()
  expect(
    within(consent).getByText(/costs about \$0\.54 \(689,496 input and 731,080 output tokens\)/),
  ).toBeInTheDocument()
  expect(within(consent).getByText(/up to 600 records per sync: 18 syncs/)).toBeInTheDocument()
  expect(within(consent).getByText(/No API key found\. Until you add one, nothing is sent/)).toBeInTheDocument()
  expect(within(consent).getByLabelText("API key for OpenAI")).toBeInTheDocument()
  expect(turnOn).not.toHaveBeenCalled()

  fireEvent.click(within(consent).getByRole("button", { name: "Send 10,444 records to OpenAI and turn on" }))

  expect(await screen.findByText(/Search rewriting is on/)).toBeInTheDocument()
  expect(turnOn).toHaveBeenCalledWith("memo", { provider: "openai", model: "gpt-4o-mini", baseUrl: null })
})

it("asks wcat again for the other offer, and turns on with that one", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: off })
  const anthropic = { ...off, target: target("anthropic", "claude-haiku-5-5", "api.anthropic.com", true) }
  const preview = vi
    .spyOn(platform, "enrichmentPreview")
    .mockImplementation(async (_id, choice) => (choice.provider === "anthropic" ? anthropic : off))
  const turnOn = vi.spyOn(platform, "enrichmentOn").mockResolvedValue(on)
  render(<Enrichment tool={memo} />)

  fireEvent.click(await screen.findByRole("button", { name: "Turn on" }))
  fireEvent.click(await screen.findByRole("radio", { name: /Anthropic claude-haiku-5-5/ }))

  expect(
    await screen.findByText("It goes to Anthropic (api.anthropic.com), model claude-haiku-5-5."),
  ).toBeInTheDocument()
  expect(preview).toHaveBeenLastCalledWith("memo", { provider: "anthropic", model: "claude-haiku-5-5", baseUrl: null })
  expect(screen.getByText("wcat found your API key (in the system keyring).")).toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "Send 10,444 records to Anthropic and turn on" }))
  await screen.findByText(/Search rewriting is on/)
  expect(turnOn).toHaveBeenCalledWith("memo", { provider: "anthropic", model: "claude-haiku-5-5", baseUrl: null })
})

it("cancelling the consent step sends nothing", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: off })
  vi.spyOn(platform, "enrichmentPreview").mockResolvedValue(off)
  const turnOn = vi.spyOn(platform, "enrichmentOn")
  render(<Enrichment tool={memo} />)

  fireEvent.click(await screen.findByRole("button", { name: "Turn on" }))
  await screen.findByText(/10,444 records now/)
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }))

  expect(await screen.findByRole("button", { name: "Turn on" })).toBeInTheDocument()
  expect(turnOn).not.toHaveBeenCalled()
})

it("while on, says how many syncs are left and what the last sync rewrote, read again after it", async () => {
  const status = vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: on })
  render(<Enrichment tool={memo} />)

  expect(
    await screen.findByText(/284 records wait: they are rewritten at the next sync, for about \$0\.01/),
  ).toBeInTheDocument()
  const enrichment = {
    status: "done",
    sent: 284,
    enriched: 284,
    failed: 0,
    left: 0,
    costUsd: 0.0141,
    reason: null,
    reasonId: null,
  }
  act(() =>
    useSync.setState({
      runs: {
        "memo:": {
          phase: "done",
          startedAt: 1,
          endedAt: 2,
          stage: null,
          progress: null,
          stopping: false,
          failure: null,
          summary: { new: 3, places: 1, failed: 0, left: 0, complete: true, enrichment },
        },
      },
    }),
  )

  expect(await screen.findByText("Last sync: sent 284 records, 284 rewritten, cost $0.01.")).toBeInTheDocument()
  expect(status).toHaveBeenCalledTimes(2)
})

it("says why a sync sent nothing, in wcat's words", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({
    state: "ready",
    status: { ...on, target: target("openai", "gpt-4o-mini", "api.openai.com") },
  })
  render(<Enrichment tool={memo} />)
  await screen.findByText(/No API key found/)
  const reason = "no openai key: set OPENAI_API_KEY, or the tool's own key; nothing was sent"
  const enrichment = {
    status: "stopped",
    sent: 0,
    enriched: 0,
    failed: 0,
    left: 284,
    costUsd: 0,
    reason,
    reasonId: "enrichment.mystery",
  }
  act(() =>
    useSync.setState({
      runs: {
        "memo:": {
          phase: "done",
          startedAt: 1,
          endedAt: 2,
          stage: null,
          progress: null,
          stopping: false,
          failure: null,
          summary: { new: 0, places: 0, failed: 0, left: 0, complete: true, enrichment },
        },
      },
    }),
  )

  expect(await screen.findByText(`Last sync rewrote nothing: ${reason}`)).toBeInTheDocument()
})

it("asks before turning off, says the model's text is deleted, then says how much was", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: on })
  const turnOff = vi.spyOn(platform, "enrichmentOff").mockResolvedValue({ ...off, deleted: 10_160 })
  render(<Enrichment tool={memo} />)

  fireEvent.click(await screen.findByRole("button", { name: "Turn off" }))
  const dialog = await screen.findByRole("dialog", { name: "Turn off and delete the model's text?" })
  expect(within(dialog).getByText(/the model wrote for 10,160 records/)).toBeInTheDocument()
  expect(turnOff).not.toHaveBeenCalled()

  fireEvent.click(within(dialog).getByRole("button", { name: "Turn off and delete" }))

  expect(await screen.findByText(/Off\. Deleted the model's text for 10,160 records\./)).toBeInTheDocument()
  expect(turnOff).toHaveBeenCalledWith("memo")
})

it("shows wcat's words when turning on fails, and stays off", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: off })
  vi.spyOn(platform, "enrichmentPreview").mockResolvedValue(off)
  vi.spyOn(platform, "enrichmentOn").mockRejectedValue(new Error("permission denied"))
  render(<Enrichment tool={memo} />)

  fireEvent.click(await screen.findByRole("button", { name: "Turn on" }))
  fireEvent.click(await screen.findByRole("button", { name: /^Send 10,444 records/ }))

  expect(await screen.findByText("Could not turn it on: permission denied")).toBeInTheDocument()
  expect(screen.getByRole("button", { name: /^Send 10,444 records/ })).toBeEnabled()
})

it("says a wcat without the command needs an update", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "old", version: "0.131.50" })
  render(<Enrichment tool={memo} />)

  expect(
    await screen.findByText("wcat 0.131.50 cannot rewrite records yet. It comes with a wcat update."),
  ).toBeInTheDocument()
  expect(screen.queryByRole("button", { name: "Turn on" })).toBeNull()
})

const synced = (enrichment: object) =>
  act(() =>
    useSync.setState({
      runs: {
        "memo:": {
          phase: "done",
          startedAt: 1,
          endedAt: 2,
          stage: null,
          progress: null,
          stopping: false,
          failure: null,
          summary: {
            new: 0,
            places: 0,
            failed: 0,
            left: 0,
            complete: true,
            enrichment: {
              status: "stopped",
              sent: 0,
              enriched: 0,
              failed: 0,
              left: 284,
              costUsd: 0,
              reason: null,
              reasonId: null,
              ...enrichment,
            },
          },
        },
      },
    }),
  )
const noKey = { ...on, target: target("openai", "gpt-4o-mini", "api.openai.com") }
// Not a real key: the tests only follow it to the platform call and check it is cleared.
const TYPED = "synthetic-test-key"

it("saves a key through wcat from a masked field, clears the field at once, then offers to remove it", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: noKey })
  const save = vi.spyOn(platform, "enrichmentKeySet").mockResolvedValue(on)
  render(<Enrichment tool={memo} />)

  const field = await screen.findByLabelText("API key for OpenAI")
  expect(field).toHaveAttribute("type", "password")
  expect(screen.getByText(/never stores or shows it/)).toBeInTheDocument()
  fireEvent.change(field, { target: { value: TYPED } })
  fireEvent.click(screen.getByRole("button", { name: "Save key" }))

  expect(field).toHaveValue("")
  expect(await screen.findByText("wcat found your API key (in the system keyring).")).toBeInTheDocument()
  expect(save).toHaveBeenCalledWith("memo", "openai", TYPED)
  expect(screen.getByRole("button", { name: "Remove key" })).toBeInTheDocument()
  expect(document.body.innerHTML).not.toContain(TYPED)
})

it("removes the key wcat keeps, and the field comes back", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: on })
  const remove = vi.spyOn(platform, "enrichmentKeyRemove").mockResolvedValue(noKey)
  render(<Enrichment tool={memo} />)

  fireEvent.click(await screen.findByRole("button", { name: "Remove key" }))

  expect(await screen.findByText("Key removed. Nothing is sent until you add one again.")).toBeInTheDocument()
  expect(screen.getByLabelText("API key for OpenAI")).toBeInTheDocument()
  expect(remove).toHaveBeenCalledWith("memo", "openai")
})

it("says why a key was not saved and asks for it again", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: noKey })
  vi.spyOn(platform, "enrichmentKeySet").mockRejectedValue(new Error("no keyring and no key file"))
  render(<Enrichment tool={memo} />)

  const field = await screen.findByLabelText("API key for OpenAI")
  fireEvent.change(field, { target: { value: TYPED } })
  fireEvent.click(screen.getByRole("button", { name: "Save key" }))

  expect(await screen.findByText("Could not save the key: no keyring and no key file")).toBeInTheDocument()
  expect(field).toHaveValue("")
  const save = screen.getByRole("button", { name: "Save key" })
  expect(save).toBeEnabled()
  fireEvent.click(save)
  expect(await screen.findByText("Paste the key first, then save.")).toBeInTheDocument()
  expect(field).toHaveAttribute("aria-invalid", "true")
})

it("names the variable instead of a field when wcat cannot store a key, and keeps an environment key", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: { ...noKey, keys: false } })
  const { unmount } = render(<Enrichment tool={memo} />)

  expect(await screen.findByText(/Add it as OPENAI_API_KEY where wcat runs/)).toBeInTheDocument()
  expect(screen.queryByLabelText("API key for OpenAI")).toBeNull()
  unmount()

  const env = {
    ...on,
    target: {
      ...target("openai", "gpt-4o-mini", "api.openai.com", true),
      key: { present: true, source: "env", envVar: "OPENAI_API_KEY" },
    },
  }
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: env })
  render(<Enrichment tool={memo} />)
  expect(await screen.findByText(/This key comes from OPENAI_API_KEY. Remove it there/)).toBeInTheDocument()
  expect(screen.queryByRole("button", { name: "Remove key" })).toBeNull()
})

it("saving a key in the consent step asks wcat's preview again", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: off })
  const preview = vi.spyOn(platform, "enrichmentPreview").mockResolvedValue(off)
  vi.spyOn(platform, "enrichmentKeySet").mockResolvedValue(off)
  render(<Enrichment tool={memo} />)

  fireEvent.click(await screen.findByRole("button", { name: "Turn on" }))
  fireEvent.change(await screen.findByLabelText("API key for OpenAI"), { target: { value: TYPED } })
  fireEvent.click(screen.getByRole("button", { name: "Save key" }))

  await vi.waitFor(() => expect(preview).toHaveBeenCalledTimes(2))
})

it("words a sync's reason by its id in the window's language", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: on })
  render(<Enrichment tool={memo} />)
  await screen.findByText(/wcat found your API key/)

  synced({
    status: "failed",
    sent: 3,
    failed: 3,
    reason: "openai refused the key (HTTP 401)",
    reasonId: "enrichment.key-rejected",
  })

  expect(
    await screen.findByText("Last sync could not rewrite: the provider refused the API key, so save a new one"),
  ).toBeInTheDocument()
  expect(screen.queryByText(/HTTP 401/)).toBeNull()
})

it("turns on with a model at an address on this computer, and asks it for no key", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: { ...off, addresses: true } })
  const local = {
    ...off,
    estimate: { ...off.estimate, usd: null },
    target: { ...target("openai", "llama3.1:8b", "localhost:11434"), baseUrl: "http://localhost:11434/v1" },
  }
  const preview = vi.spyOn(platform, "enrichmentPreview").mockResolvedValue(local)
  const turnOn = vi
    .spyOn(platform, "enrichmentOn")
    .mockResolvedValue({ ...local, on: true, consentedAt: on.consentedAt })
  render(<Enrichment tool={memo} />)

  fireEvent.click(await screen.findByRole("button", { name: "Turn on" }))
  await screen.findByText(/10,444 records now/)
  fireEvent.click(screen.getByRole("radio", { name: /Another model at an address/ }))
  expect(screen.getByText(/Type the model's name and the address/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText("Model"), { target: { value: "llama3.1:8b" } })
  fireEvent.change(screen.getByLabelText("Address (base URL)"), { target: { value: "http://localhost:11434/v1" } })

  const choice = { provider: "openai", model: "llama3.1:8b", baseUrl: "http://localhost:11434/v1" }
  expect(
    await screen.findByText("It stays on this computer: model llama3.1:8b at localhost:11434."),
  ).toBeInTheDocument()
  expect(preview).toHaveBeenLastCalledWith("memo", choice)
  expect(screen.getByText("The model is on this computer, so it needs no API key.")).toBeInTheDocument()
  expect(screen.queryByText(/No API key found/)).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Send 10,444 records to localhost:11434 and turn on" }))
  expect(await screen.findByText(/On since .*: model llama3\.1:8b at localhost:11434\./)).toBeInTheDocument()
  expect(turnOn).toHaveBeenCalledWith("memo", choice)
})

it("says in plain words why wcat refuses plain http to another computer, and what to do", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: { ...off, addresses: true } })
  vi.spyOn(platform, "enrichmentPreview").mockImplementation(async (_id, c) => {
    if (c.baseUrl) throw new Error("model.address-refused")
    return off
  })
  const turnOn = vi.spyOn(platform, "enrichmentOn")
  render(<Enrichment tool={memo} />)

  fireEvent.click(await screen.findByRole("button", { name: "Turn on" }))
  fireEvent.click(await screen.findByRole("radio", { name: /Another model at an address/ }))
  fireEvent.change(screen.getByLabelText("Model"), { target: { value: "llama3.1:8b" } })
  fireEvent.change(screen.getByLabelText("Address (base URL)"), { target: { value: "http://192.168.1.20:11434/v1" } })

  expect(
    await screen.findByText(/wcat refused this address\. It is plain http to another computer/),
  ).toBeInTheDocument()
  expect(screen.getByText(/Use an https address, or a server on this computer/)).toBeInTheDocument()
  expect(screen.queryByText("model.address-refused")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Turn on" }))
  expect(turnOn).not.toHaveBeenCalled()
})

it("offers no address on a wcat that cannot take one", async () => {
  vi.spyOn(platform, "enrichmentStatus").mockResolvedValue({ state: "ready", status: off })
  vi.spyOn(platform, "enrichmentPreview").mockResolvedValue(off)
  render(<Enrichment tool={memo} />)
  fireEvent.click(await screen.findByRole("button", { name: "Turn on" }))
  await screen.findByText(/10,444 records now/)
  expect(screen.queryByRole("radio", { name: /Another model at an address/ })).toBeNull()
})
