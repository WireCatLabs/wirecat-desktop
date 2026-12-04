import { afterEach, describe, expect, it, vi } from "vitest"
import { platform } from "@/platform/bridge"
import type { ToolNotification } from "@/platform/tool-notifications-schemas"
import { useToolNotifications } from "./store"

const alert = (id: number): ToolNotification => ({
  id,
  rule: "sync-failed",
  key: "event/sync.failed",
  level: "error",
  tool: "tg",
  profile: "work",
  subject: "tg/work",
  title: `alert ${id}`,
  body: null,
  read: false,
  deliveries: [{ route: "desktop", status: "sent", attempts: 0, error_code: null, sent_at: null, next_at: null }],
  created_at: "2026-12-04T09:00:00.000Z",
  read_at: null,
})
const ready = (items: ToolNotification[]) => ({ state: "ready" as const, items, hasMore: false })

describe("tool alerts store", () => {
  afterEach(() => vi.restoreAllMocks())

  it("never marks anything read on its own: polling and paging only read", async () => {
    vi.spyOn(platform, "toolNotificationsUnread").mockResolvedValue(ready([alert(2), alert(1)]))
    vi.spyOn(platform, "toolNotificationsList").mockResolvedValue({ items: [alert(2)], nextCursor: "1" })
    vi.spyOn(platform, "toolNotificationNotify").mockResolvedValue()
    const mark = vi.spyOn(platform, "toolNotificationsMarkRead")
    const s = useToolNotifications.getState()

    await s.poll()
    await s.loadList()
    await s.older()
    await s.poll()

    expect(mark).not.toHaveBeenCalled()
  })

  it("keeps what the owner marked read when a poll asked before the mark answers after it", async () => {
    let answer: (a: ReturnType<typeof ready>) => void = () => undefined
    vi.spyOn(platform, "toolNotificationsUnread")
      .mockResolvedValueOnce(ready([alert(1)]))
      .mockReturnValueOnce(
        new Promise((r) => {
          answer = r
        }),
      )
    vi.spyOn(platform, "toolNotificationsMarkRead").mockResolvedValue({ marked: 1 })
    await useToolNotifications.getState().poll()

    const late = useToolNotifications.getState().poll()
    await useToolNotifications.getState().markAll()
    answer(ready([alert(1)]))
    await late

    expect(useToolNotifications.getState().unread).toEqual([])
  })

  it("shows a row once when a new alert shifts wcat's offset cursor between pages", async () => {
    vi.spyOn(platform, "toolNotificationsList")
      .mockResolvedValueOnce({ items: [alert(3), alert(2)], nextCursor: "2" })
      .mockResolvedValueOnce({ items: [alert(2), alert(1)], nextCursor: null })
    await useToolNotifications.getState().loadList()
    await useToolNotifications.getState().older()

    expect(useToolNotifications.getState().items?.map((n) => n.id)).toEqual([3, 2, 1])
  })
})
