import { describe, expect, it } from "vitest"
import { blankRule, draftOfRule, freshNotices, placeOf, ruleBodyOf, ruleRemoval } from "./tool-notifications"

const notice = (id: number, routes: string[] = ["desktop"], read = false, level = "error") => ({
  id,
  key: "event/sync.failed",
  level,
  tool: "tg",
  read,
  deliveries: routes.map((route) => ({ route, status: "sent" })),
})

describe("placeOf", () => {
  it("opens an expired sign-in at the tool's accounts and a failed sync at its sync", () => {
    expect(placeOf({ key: "event/auth.expired", tool: "tg" })).toEqual({ tool: "tg", place: "accounts" })
    expect(placeOf({ key: "event/sync.failed", tool: "mail" })).toEqual({ tool: "email", place: "sync" })
  })

  it("opens the tool itself for another event, wcat by its short command too", () => {
    expect(placeOf({ key: "event/notification.failed", tool: "wcat" })).toEqual({ tool: "memo", place: null })
  })

  it("points nowhere for a tool this app does not know", () => {
    expect(placeOf({ key: "event/auth.expired", tool: "acme-crm" })).toBeNull()
  })
})

describe("freshNotices", () => {
  it("remembers where the list stands on the first look and announces nothing", () => {
    expect(freshNotices([notice(7), notice(5)], null)).toEqual({ notify: [], seenUpTo: 7, waiting: [] })
  })

  it("announces each new unread one kept for Desktop once, oldest first, and none the tool showed already", () => {
    const shown = notice(11, ["os", "desktop"])
    const items = [shown, notice(10), notice(9, ["os"]), notice(8, ["desktop"], true), notice(7)]
    const first = freshNotices(items, 6)
    expect(first.notify.map((n) => n.id)).toEqual([7, 10])
    expect(freshNotices(items, first.seenUpTo).notify).toEqual([])
  })

  it("announces one the tool could not show on this computer, and waits for one it holds or still sends", () => {
    const withOs = (id: number, status: string) => ({
      ...notice(id),
      deliveries: [
        { route: "os", status },
        { route: "desktop", status: "sent" },
      ],
    })
    const items = [withOs(5, "failed"), withOs(4, "suppressed"), withOs(3, "held"), withOs(2, "pending")]
    const first = freshNotices(items, 0)
    expect(first.notify.map((n) => n.id)).toEqual([4, 5])
    expect(first.waiting).toEqual([3, 2])
  })

  it("announces one it saw waiting once a run of this app suppresses the tool's notice, and drops one the tool showed", () => {
    const withOs = (id: number, status: string) => ({
      ...notice(id),
      deliveries: [
        { route: "os", status },
        { route: "desktop", status: "sent" },
      ],
    })
    const seen = freshNotices([withOs(3, "held"), withOs(2, "held")], 1)
    expect(seen).toMatchObject({ notify: [], seenUpTo: 3, waiting: [3, 2] })
    const later = freshNotices([withOs(3, "suppressed"), withOs(2, "sent")], seen.seenUpTo, seen.waiting)
    expect(later.notify.map((n) => n.id)).toEqual([3])
    expect(later.waiting).toEqual([])
  })

  it("waits out the rule's quiet hours on the desktop route, and announces when they end", () => {
    const nightEnd = "2026-12-04T07:00:00.000Z"
    const held = { ...notice(4), deliveries: [{ route: "desktop", status: "held", next_at: nightEnd }] }
    const night = freshNotices([held], 3, [], Date.parse("2026-12-03T23:30:00.000Z"))
    expect(night).toEqual({ notify: [], seenUpTo: 4, waiting: [4] })
    const morning = freshNotices([held], night.seenUpTo, night.waiting, Date.parse(nightEnd))
    expect(morning.notify.map((n) => n.id)).toEqual([4])
    const marked = { ...held, deliveries: [{ route: "desktop", status: "sent" }] }
    expect(freshNotices([marked], night.seenUpTo, night.waiting).notify.map((n) => n.id)).toEqual([4])
  })

  it("announces warnings and errors only; info and notice wait in the bell", () => {
    const quiet = (id: number, level: string) => notice(id, ["desktop"], false, level)
    const items = [quiet(4, "info"), quiet(3, "notice"), notice(2), quiet(1, "warning")]
    expect(freshNotices(items, 0).notify.map((n) => n.id)).toEqual([1, 2])
  })

  it("keeps the mark when the unread list empties", () => {
    expect(freshNotices([], 12)).toEqual({ notify: [], seenUpTo: 12, waiting: [] })
  })
})

describe("ruleBodyOf", () => {
  it("sends only the five keys wcat saves, empty ones left out", () => {
    const shown = {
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
    expect(ruleBodyOf(draftOfRule(shown))).toEqual({ match: "type:auth.expired", to: ["os", "desktop"], dedupe: "6h" })
  })

  it("trims what the owner typed and drops a route given twice", () => {
    const draft = {
      ...blankRule(),
      match: " level:error ",
      to: ["os", "os"],
      quietHours: " 22:00-08:00",
      bypassQuiet: true,
    }
    expect(ruleBodyOf(draft)).toEqual({
      match: "level:error",
      to: ["os"],
      quiet_hours: "22:00-08:00",
      bypass_quiet: true,
    })
  })
})

describe("ruleRemoval", () => {
  it("deletes the owner's rule, restores a changed shipped one and leaves a shipped one as it is", () => {
    expect(ruleRemoval({ shipped: false, changed: false })).toBe("delete")
    expect(ruleRemoval({ shipped: true, changed: true })).toBe("restore")
    expect(ruleRemoval({ shipped: true, changed: false })).toBeNull()
  })
})
