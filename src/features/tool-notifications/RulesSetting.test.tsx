import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { platform } from "@/platform/bridge"
import type { NotificationRule } from "@/platform/tool-notifications-schemas"
import { useTools } from "@/shared/tools-store"
import { render, screen, within } from "@/testing/render"
import { RulesSetting } from "./RulesSetting"
import { useToolNotifications } from "./store"

const signIn: NotificationRule = {
  name: "sign-in",
  enabled: true,
  shipped: true,
  changed: false,
  match: "type:auth.expired",
  to: ["os", "desktop"],
  quiet_hours: null,
  bypass_quiet: false,
  dedupe: "6h",
}
const own: NotificationRule = {
  ...signIn,
  name: "tg-errors",
  shipped: false,
  match: "level:error tool:tg",
  to: ["desktop", "telegram-bot:alerts/user:1001"],
  quiet_hours: "22:00-08:00",
}

describe("Tool alert rules", () => {
  beforeEach(() => {
    useTools.setState({
      installs: { memo: [{ path: "/bin/wcat", version: "3.10.21", manager: "npm", problem: null }] },
    })
    useToolNotifications.setState({ gate: "ready" })
    vi.spyOn(platform, "toolNotificationRules").mockResolvedValue([signIn, own])
  })
  afterEach(() => vi.restoreAllMocks())

  it("lists every rule with where it sends, switches one off, and deletes only the owner's own", async () => {
    const enable = vi.spyOn(platform, "toolNotificationRuleEnable").mockResolvedValue({ ...signIn, enabled: false })
    const remove = vi
      .spyOn(platform, "toolNotificationRuleDelete")
      .mockResolvedValue({ name: "tg-errors", deleted: true, restored: false })
    const user = userEvent.setup()
    render(<RulesSetting />)

    const list = await screen.findByRole("list", { name: "Alert rules" })
    const row = (name: string) => within(list).getByText(name).closest("li") as HTMLElement
    expect(within(row("sign-in")).getByText("This computer’s notice, WireCat Desktop’s bell")).toBeInTheDocument()
    expect(
      within(row("tg-errors")).getByText("Telegram bot (alerts → user:1001)", { exact: false }),
    ).toBeInTheDocument()
    expect(within(row("sign-in")).queryByRole("button", { name: "Delete rule sign-in" })).toBeNull()

    await user.click(within(row("sign-in")).getByRole("switch", { name: "Rule sign-in on" }))
    expect(enable).toHaveBeenCalledWith("sign-in", false)

    await user.click(within(row("tg-errors")).getByRole("button", { name: "Delete rule tg-errors" }))
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }))
    expect(remove).toHaveBeenCalledWith("tg-errors")
  })

  it("creates a rule from the form, says where the name is missing, and tests it once saved", async () => {
    const save = vi
      .spyOn(platform, "toolNotificationRuleSave")
      .mockResolvedValue({ ...own, name: "sync-errors", to: ["os", "desktop"], quiet_hours: null })
    vi.spyOn(platform, "toolNotificationRuleTest").mockResolvedValue({
      rule: "sync-errors",
      enabled: true,
      events_tried: 200,
      would_notify: 1,
      to: ["os", "desktop"],
      events: [{ seq: 9, type: "sync.failed", level: "error", tool: "tg", at: new Date().toISOString() }],
    })
    const user = userEvent.setup()
    render(<RulesSetting />)

    await user.click(await screen.findByRole("button", { name: "New rule" }))
    const dialog = await screen.findByRole("dialog", { name: "New alert rule" })
    await user.click(within(dialog).getByRole("button", { name: "Save" }))
    expect(await within(dialog).findByText("Enter a name for the rule")).toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()

    await user.paste("sync-errors")
    await user.click(within(dialog).getByRole("textbox", { name: "Which events" }))
    await user.paste("type:sync.failed")
    await user.click(within(dialog).getByRole("button", { name: "Save" }))

    expect(save).toHaveBeenCalledWith("sync-errors", { match: "type:sync.failed", to: ["os", "desktop"] }, true, true)
    expect(await within(dialog).findByText("Rule sync-errors saved.")).toBeInTheDocument()

    await user.click(within(dialog).getByRole("button", { name: "Test" }))
    const test = await screen.findByRole("dialog", { name: "Test rule sync-errors" })
    expect(await within(test).findByText("Of the last 200 events, 1 would make an alert.")).toBeInTheDocument()
  })

  it("shows wcat's own list of problems when it refuses a rule", async () => {
    vi.spyOn(platform, "toolNotificationRuleShow").mockResolvedValue(signIn)
    vi.spyOn(platform, "toolNotificationRuleSave").mockRejectedValue(
      new Error('rule "sign-in" was not saved: one problem\n- quiet_hours: "late" is not a window of local time'),
    )
    const user = userEvent.setup()
    render(<RulesSetting />)

    const list = await screen.findByRole("list", { name: "Alert rules" })
    const row = within(list).getByText("sign-in").closest("li") as HTMLElement
    await user.click(within(row).getByRole("button", { name: "Edit" }))
    const dialog = await screen.findByRole("dialog", { name: "Rule sign-in" })
    await user.click(await within(dialog).findByRole("button", { name: "Save" }))

    expect(await within(dialog).findByText(/is not a window of local time/)).toBeInTheDocument()
  })

  it("says when wcat's alerts could not be read, and reads again on request", async () => {
    const unread = vi
      .spyOn(platform, "toolNotificationsUnread")
      .mockRejectedValueOnce(new Error("store is locked"))
      .mockResolvedValue({ state: "ready", items: [], hasMore: false })
    useToolNotifications.setState({ gate: null })
    render(<RulesSetting />)

    await userEvent.setup().click(await screen.findByRole("button", { name: "Read again" }))

    expect(unread).toHaveBeenCalledTimes(2)
    expect(await screen.findByRole("list", { name: "Alert rules" })).toBeInTheDocument()
  })

  it("asks for a newer wcat below the one that has notifications", async () => {
    useToolNotifications.setState({ gate: { version: "3.10.20", need: "3.10.21" } })
    render(<RulesSetting />)
    expect(await screen.findByText(/3\.10\.21 or newer/)).toBeInTheDocument()
  })
})
