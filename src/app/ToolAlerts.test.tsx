import userEvent from "@testing-library/user-event"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { useToolNotifications } from "@/features/tool-notifications"
import { platform } from "@/platform/bridge"
import type { ToolNotification } from "@/platform/tool-notifications-schemas"
import { useNav } from "@/shared/nav"
import { useOnboarding } from "@/shared/onboarding-store"
import { loadPages } from "@/testing/pages"
import { render, screen, waitFor, within } from "@/testing/render"
import { App } from "./App"

beforeAll(loadPages)

const alert = (id: number, type: string, tool: string, title: string, read = false): ToolNotification => ({
  id,
  rule: "sign-in",
  key: `event/${type}`,
  level: "error",
  tool,
  profile: "work",
  subject: `${tool}/work`,
  title,
  body: `Sign in again: \`${tool} work session start\``,
  read,
  deliveries: [{ route: "desktop", status: "sent", attempts: 0, error_code: null, sent_at: null, next_at: null }],
  created_at: new Date(Date.now() - 3_600_000).toISOString(),
  read_at: null,
})

const expired = alert(14, "auth.expired", "tg", "tg work: sign-in expired")
const failed = alert(13, "sync.failed", "mail", "mail work: sync failed")
const old = alert(11, "sync.failed", "max", "max work: sync failed", true)

const answer = (items: ToolNotification[]) => ({ state: "ready" as const, items, hasMore: false })

describe("Tool alerts", () => {
  beforeEach(() => {
    useOnboarding.setState({ status: "done", open: false })
  })
  afterEach(() => vi.restoreAllMocks())

  it("counts the unread alerts, lists them, and marks one and then all read only when the owner says so", async () => {
    vi.spyOn(platform, "toolNotificationsUnread").mockResolvedValue(answer([expired, failed]))
    vi.spyOn(platform, "toolNotificationsList").mockResolvedValue({ items: [expired, failed, old], nextCursor: null })
    const mark = vi.spyOn(platform, "toolNotificationsMarkRead").mockResolvedValue({ marked: 1 })
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole("button", { name: "Tool alerts, 2 unread" }))
    const panel = screen.getByRole("dialog", { name: "Tool alerts" })
    expect(within(panel).getByText("tg work: sign-in expired")).toBeInTheDocument()
    expect(within(panel).getByText("max work: sync failed")).toBeInTheDocument()
    expect(mark).not.toHaveBeenCalled()

    await user.click(within(panel).getByRole("button", { name: "Mark “tg work: sign-in expired” read" }))
    expect(mark).toHaveBeenCalledWith([14])
    expect(await screen.findByRole("button", { name: "Tool alerts, 1 unread" })).toBeInTheDocument()

    await user.click(within(panel).getByRole("button", { name: "Mark all read" }))
    expect(mark).toHaveBeenLastCalledWith(null)
    expect(await screen.findByRole("button", { name: "Tool alerts" })).toBeInTheDocument()
  })

  it("opens what an alert points to: an expired sign-in at the tool's accounts, read once opened", async () => {
    vi.spyOn(platform, "toolNotificationsUnread").mockResolvedValue(answer([expired]))
    vi.spyOn(platform, "toolNotificationsList").mockResolvedValue({ items: [expired], nextCursor: null })
    const mark = vi.spyOn(platform, "toolNotificationsMarkRead").mockResolvedValue({ marked: 1 })
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole("button", { name: "Tool alerts, 1 unread" }))
    await user.click(await screen.findByRole("button", { name: "Sign in to Telegram again" }))

    expect(mark).toHaveBeenCalledWith([14])
    await waitFor(() => expect(useNav.getState().active).toBe("tools"))
    expect(screen.queryByRole("dialog", { name: "Tool alerts" })).not.toBeInTheDocument()
  })

  it("pages older alerts with wcat's cursor", async () => {
    vi.spyOn(platform, "toolNotificationsUnread").mockResolvedValue(answer([expired]))
    const list = vi
      .spyOn(platform, "toolNotificationsList")
      .mockResolvedValueOnce({ items: [expired], nextCursor: "1" })
      .mockResolvedValueOnce({ items: [old], nextCursor: null })
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole("button", { name: "Tool alerts, 1 unread" }))
    await user.click(await screen.findByRole("button", { name: "Show older" }))

    expect(await screen.findByText("max work: sync failed")).toBeInTheDocument()
    expect(list).toHaveBeenLastCalledWith("1", 20)
    expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument()
  })

  it("shows no bell below the wcat that has notifications", async () => {
    const unread = vi
      .spyOn(platform, "toolNotificationsUnread")
      .mockResolvedValue({ state: "old", version: "3.10.20", need: "3.10.21" })
    render(<App />)

    await waitFor(() => expect(unread).toHaveBeenCalled())
    await waitFor(() => expect(useToolNotifications.getState().gate).toEqual({ version: "3.10.20", need: "3.10.21" }))
    expect(screen.queryByRole("button", { name: /^Tool alerts/ })).not.toBeInTheDocument()
  })

  it("gives a new alert kept for Desktop one system notice, none for those there at start, and a click opens it", async () => {
    const unread = vi.spyOn(platform, "toolNotificationsUnread").mockResolvedValue(answer([expired]))
    const notify = vi.spyOn(platform, "toolNotificationNotify").mockResolvedValue()
    vi.spyOn(platform, "toolNotificationsMarkRead").mockResolvedValue({ marked: 1 })
    render(<App />)
    await screen.findByRole("button", { name: "Tool alerts, 1 unread" })
    expect(notify).not.toHaveBeenCalled()

    const fresh = alert(15, "sync.failed", "wa", "wa work: sync failed")
    unread.mockResolvedValue(answer([fresh, expired]))
    await useToolNotifications.getState().poll()
    await useToolNotifications.getState().poll()

    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenCalledWith(15, "wa work: sync failed", fresh.body, "Open", expect.any(Function))
    const onClick = notify.mock.calls[0]?.[4]
    onClick?.(15)
    await waitFor(() => expect(useNav.getState().active).toBe("tools"))
  })
})
