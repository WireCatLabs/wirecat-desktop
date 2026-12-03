import userEvent from "@testing-library/user-event"
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { platform } from "@/platform/bridge"
import { useOnboarding } from "@/shared/onboarding-store"
import { loadPages } from "@/testing/pages"
import { render, screen, within } from "@/testing/render"
import { App } from "./App"

beforeAll(loadPages)

const open = async (tab?: RegExp) => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole("button", { name: /^Recordings/ }))
  if (tab) await user.click(await screen.findByRole("tab", { name: tab }))
  return user
}

describe("Recordings", () => {
  beforeEach(() => useOnboarding.setState({ status: "done", open: false }))

  it("shows each recording's steps and places, retries a failed place and sends a proposal", async () => {
    const retry = vi.spyOn(platform, "recordingsRetry")
    const decide = vi.spyOn(platform, "recordingsDecide")
    const user = await open()

    const list = await screen.findByRole("region", { name: "Processed recordings" })
    await user.click(within(list).getByRole("button", { name: /Call with Dana Ortiz/ }))

    const notion = (await screen.findByText("notion/team:Calls")).closest("li") as HTMLElement
    expect(within(notion).getByText("Failed")).toBeInTheDocument()
    expect(within(notion).getByText(/Fix:/)).toBeInTheDocument()
    await user.click(within(notion).getByRole("button", { name: "Retry" }))
    expect(retry).toHaveBeenCalledWith("meeting:1/1", "notion/team:Calls")
    expect(await within(notion).findByText("Done")).toBeInTheDocument()

    const folder = screen.getByText("folder:/home/me/Notes/Calls").closest("li") as HTMLElement
    expect(within(folder).getByText("Waits for you")).toBeInTheDocument()
    await user.click(within(folder).getByRole("button", { name: "Send" }))
    expect(decide).toHaveBeenCalledWith(16, true)
    expect(await within(folder).findByText(/Written:/)).toBeInTheDocument()
  })

  it("turns processing on and shows wcat's own words when a rule is refused", async () => {
    const save = vi.spyOn(platform, "recordingRuleSave")
    const user = await open(/^Rules/)

    const runner = await screen.findByRole("switch", { name: "Process recordings automatically" })
    expect(runner).toHaveAttribute("aria-checked", "false")
    await user.click(runner)
    expect(await screen.findByText(/On: every 15 minutes/)).toBeInTheDocument()

    const rules = await screen.findByRole("region", { name: "Rules" })
    expect(within(rules).getByText("follow ups")).toBeInTheDocument()
    expect(within(rules).getAllByText("1,000,000")).toHaveLength(2)

    await user.click(screen.getByRole("button", { name: "New rule" }))
    const dialog = await screen.findByRole("dialog", { name: "New rule" })
    await user.click(within(dialog).getByRole("button", { name: "Save rule" }))
    expect(within(dialog).getByText("Name the rule.")).toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()

    await user.type(within(dialog).getByLabelText("Name"), "calls")
    await user.click(within(dialog).getByRole("button", { name: "Save rule" }))
    expect(save).toHaveBeenCalledWith(
      null,
      "calls",
      expect.objectContaining({ ask_first: false, limits: { tokens_per_day: 1_000_000 } }),
      true,
    )
    expect(await within(dialog).findByText(/name at least one source/)).toBeInTheDocument()
  })

  it("saves a renamed rule twice in one dialog under the name wcat holds now", async () => {
    const save = vi.spyOn(platform, "recordingRuleSave")
    const user = await open(/^Rules/)

    const rules = await screen.findByRole("region", { name: "Rules" })
    const card = (await within(rules).findByText("sales notes")).closest("li") as HTMLElement
    await user.click(within(card).getByRole("button", { name: "Edit" }))
    const dialog = await screen.findByRole("dialog", { name: "Rule “sales notes”" })
    const name = await within(dialog).findByLabelText("Name")
    await user.clear(name)
    await user.type(name, "sales calls")
    await user.click(within(dialog).getByRole("button", { name: "Save rule" }))
    expect(await within(dialog).findByText("Saved rule “sales calls”.")).toBeInTheDocument()
    await user.click(within(dialog).getByLabelText("On"))
    await user.click(within(dialog).getByRole("button", { name: "Save rule" }))

    expect(save.mock.calls.map((c) => [c[0], c[1]])).toEqual([
      ["sales notes", "sales calls"],
      ["sales calls", "sales calls"],
    ])
    expect(await within(dialog).findByText("Saved rule “sales calls”.")).toBeInTheDocument()
  })

  it("tests a rule without sending, and drafts with the models only after the owner agrees", async () => {
    const test = vi.spyOn(platform, "recordingRuleTest")
    const user = await open(/^Rules/)

    const rules = await screen.findByRole("region", { name: "Rules" })
    const card = (await within(rules).findByText("follow ups")).closest("li") as HTMLElement
    await user.click(within(card).getByRole("button", { name: "Test rule" }))
    const dialog = await screen.findByRole("dialog", { name: "Test “follow ups”" })
    await user.click(await within(dialog).findByRole("button", { name: /Call with Lee Park/ }))
    expect(test).toHaveBeenLastCalledWith("follow ups", "meeting:1/2", false)
    expect((await within(dialog).findAllByText("The whole prompt")).length).toBeGreaterThan(0)

    await user.click(within(dialog).getByRole("button", { name: "Draft with the models" }))
    expect(within(dialog).getByText(/It spends tokens/)).toBeInTheDocument()
    expect(test).toHaveBeenLastCalledWith("follow ups", "meeting:1/2", false)
    await user.click(within(dialog).getByRole("button", { name: "Draft now" }))
    expect(test).toHaveBeenLastCalledWith("follow ups", "meeting:1/2", true)
    expect(await within(dialog).findByText(/Dana wants the yearly plan/)).toBeInTheDocument()
  })
})
