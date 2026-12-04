import { delay } from "./mock-delay"
import { memoDefault } from "./mock-memo"
import { showcase } from "./mock-showcase"
import type { NotificationRule, RuleTest, ToolNotification } from "./tool-notifications-schemas"
import type { Platform } from "./types"

// wcat's `notifications …` in the shapes cli-core 3.12 prints, on synthetic profiles and made-up event numbers.
// `?tool-notifications=none` (nothing told yet), `?tool-notifications=many` (60 notifications, three pages),
// `?tool-notifications=old` (a wcat before the one with notifications: no bell, the rules ask for the update),
// `?tool-notifications=fail` (every read refused), `?tool-notifications=arrive` (a new one arrives a few seconds after
// the window opens, as a sync fails), `?tool-notifications-fail=save` (every rule save refused with wcat's words).

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()

const sent = (route: string, h: number) => ({
  route,
  status: "sent",
  attempts: route === "desktop" ? 0 : 1,
  error_code: null,
  sent_at: hoursAgo(h),
  next_at: null,
})

function made(
  id: number,
  type: string,
  tool: string,
  profile: string | null,
  h: number,
  read: boolean,
  title: string,
  body: string,
): ToolNotification {
  return {
    id,
    rule: type === "auth.expired" ? "sign-in" : type === "sync.failed" ? "sync-failed" : "notification-failed",
    key: `event/${type}`,
    level: type === "notification.failed" ? "warning" : "error",
    tool,
    profile,
    subject: profile ? `${tool}/${profile}` : tool,
    title,
    body,
    read,
    deliveries: [sent("os", h), sent("desktop", h)],
    created_at: hoursAgo(h),
    read_at: read ? hoursAgo(h - 0.5) : null,
  }
}

const SAMPLE: ToolNotification[] = [
  made(
    14,
    "auth.expired",
    "tg",
    "work",
    0.4,
    false,
    "tg work: sign-in expired",
    "The service refused the sign-in (auth.session-revoked), so nothing syncs. Sign in again: `tg work session start`",
  ),
  made(
    13,
    "sync.failed",
    "mail",
    "personal",
    2.5,
    false,
    "mail personal: sync failed",
    "The sync stopped (network.timeout). What happened: `mail runs show 4f1c`",
  ),
  {
    ...made(
      12,
      "notification.failed",
      "wcat",
      null,
      20,
      true,
      "wcat: a notification was not delivered",
      "Notification 9 could not be sent by telegram-bot after 4 tries (bot.blocked). Send it again: " +
        "`wcat notifications retry 9`",
    ),
    deliveries: [sent("desktop", 20), { ...sent("telegram-bot:alerts/user:1001", 20), status: "failed" }],
  },
  made(
    11,
    "sync.failed",
    "max",
    "personal",
    50,
    true,
    "max personal: sync failed",
    "The sync stopped (rate.limited). Check: `max personal doctor`",
  ),
]

const MANY: ToolNotification[] = Array.from({ length: 60 }, (_, i) => {
  const id = 60 - i
  const tool = ["tg", "max", "wa", "mail"][i % 4] ?? "tg"
  return made(
    id,
    i % 3 === 0 ? "auth.expired" : "sync.failed",
    tool,
    "personal",
    i * 3 + 0.2,
    i > 5,
    `${tool} personal: ${i % 3 === 0 ? "sign-in expired" : "sync failed"}`,
    i % 3 === 0
      ? `The service refused the sign-in, so nothing syncs. Sign in again: \`${tool} personal session start\``
      : `The sync stopped (network.timeout). Check: \`${tool} personal doctor\``,
  )
})

const ARRIVING = made(
  15,
  "sync.failed",
  "wa",
  "personal",
  0,
  false,
  "wa personal: sync failed",
  "The sync stopped (network.offline). Check: `wa personal doctor`",
)

const shipped = (name: string, type: string, dedupe: string): NotificationRule => ({
  name,
  enabled: true,
  shipped: true,
  changed: false,
  match: `type:${type}`,
  to: ["os", "desktop"],
  quiet_hours: null,
  bypass_quiet: false,
  dedupe,
})

const RULES: NotificationRule[] = [
  shipped("sign-in", "auth.expired", "6h"),
  shipped("sync-failed", "sync.failed", "1h"),
  shipped("notification-failed", "notification.failed", "1h"),
  {
    name: "tg-errors",
    enabled: true,
    shipped: false,
    changed: false,
    match: "level:error tool:tg",
    to: ["desktop", "telegram-bot:alerts/user:1001"],
    quiet_hours: "22:00-08:00",
    bypass_quiet: false,
    dedupe: "1h",
  },
]

const SHIPPED_BODY = new Map(RULES.filter((r) => r.shipped).map((r) => [r.name, r]))

const REFUSED =
  'rule "{name}" was not saved: one problem\n- match: "level:fatal" is not a level. Fix: write it as `wcat ' +
  "system-events list` takes it; `wcat system-events types` lists the types\nNothing changed."

export function toolNotificationsMock(
  params: URLSearchParams,
): Pick<
  Platform,
  | "toolNotificationsUnread"
  | "toolNotificationsList"
  | "toolNotificationsMarkRead"
  | "toolNotificationsRetry"
  | "toolNotificationNotify"
  | "toolNotificationRules"
  | "toolNotificationRuleShow"
  | "toolNotificationRuleSave"
  | "toolNotificationRuleEnable"
  | "toolNotificationRuleDelete"
  | "toolNotificationRuleTest"
> {
  // The showcase is a healthy machine: no tool has anything to tell.
  const scenario =
    params.get("tool-notifications") ?? memoDefault({ old: "old", failing: "fail" }) ?? (showcase ? "none" : null)
  const failSave = params.get("tool-notifications-fail") === "save"
  const opened = Date.now()
  let all = scenario === "none" ? [] : scenario === "many" ? MANY.map((n) => ({ ...n })) : SAMPLE.map((n) => ({ ...n }))
  let arrived = false
  const rules = new Map(RULES.map((r) => [r.name, { ...r, to: [...r.to] }]))

  const current = () => {
    if (scenario === "arrive" && !arrived && Date.now() - opened > 4000) {
      arrived = true
      all = [{ ...ARRIVING, created_at: new Date().toISOString() }, ...all]
    }
    return all
  }
  const refuseRead = () => {
    if (scenario === "fail") throw new Error("wcat could not open the store: it is busy; try again in a moment")
  }
  const ruleOf = (name: string) => {
    const r = rules.get(name)
    if (!r) throw new Error(`there is no notification rule "${name}"; \`wcat notifications rules list\` lists them`)
    return r
  }
  const tested = (name: string): RuleTest => {
    const rule = ruleOf(name)
    const events = current()
      .filter((n) => rule.match.includes(n.key.slice("event/".length)) || rule.match.includes(`tool:${n.tool}`))
      .map((n, i) => ({
        seq: 900 - i,
        type: n.key.slice("event/".length),
        level: n.level,
        tool: n.tool,
        at: n.created_at,
      }))
    return {
      rule: name,
      enabled: rule.enabled,
      events_tried: 200,
      would_notify: events.length,
      to: rule.to,
      events,
    }
  }

  return {
    async toolNotificationsUnread(limit) {
      await delay(250)
      if (scenario === "old") return { state: "old", version: "3.10.21", need: "3.10.22" }
      refuseRead()
      const unread = current().filter((n) => !n.read)
      return { state: "ready", items: unread.slice(0, limit), hasMore: unread.length > limit }
    },
    async toolNotificationsList(cursor, limit) {
      await delay(350)
      refuseRead()
      const from = Number(cursor ?? 0)
      const items = current().slice(from, from + limit)
      const more = from + items.length < current().length
      return { items, nextCursor: more ? String(from + items.length) : null }
    },
    async toolNotificationsMarkRead(ids) {
      await delay(300)
      const at = new Date().toISOString()
      let marked = 0
      all = all.map((n) => {
        if (n.read || (ids !== null && !ids.includes(n.id))) return n
        marked++
        return { ...n, read: true, read_at: at }
      })
      return { marked }
    },
    async toolNotificationsRetry(id) {
      await delay(500)
      const n = all.find((one) => one.id === id)
      const failed = n?.deliveries.filter((d) => d.status === "failed").map((d) => d.route) ?? []
      if (failed.length === 0)
        throw new Error(`notification ${id} failed on no route, so there is nothing to send again`)
      all = all.map((one) =>
        one.id === id
          ? { ...one, deliveries: one.deliveries.map((d) => (d.status === "failed" ? { ...d, status: "pending" } : d)) }
          : one,
      )
      return { id, routes: failed }
    },
    async toolNotificationNotify() {},
    async toolNotificationRules() {
      await delay(300)
      if (scenario === "old") throw new Error("unknown command 'notifications'")
      refuseRead()
      return [...rules.values()]
    },
    async toolNotificationRuleShow(name) {
      await delay(200)
      return ruleOf(name)
    },
    async toolNotificationRuleSave(name, body, create, enabled) {
      await delay(450)
      if (failSave) throw new Error(REFUSED.replace("{name}", name))
      if (create && rules.has(name))
        throw new Error(`rule "${name}" exists already; change it with: wcat notifications rules update ${name}`)
      const old = create ? undefined : ruleOf(name)
      const saved: NotificationRule = {
        name,
        enabled,
        shipped: old?.shipped ?? false,
        changed: old?.shipped ?? false,
        match: body.match,
        to: body.to,
        quiet_hours: body.quiet_hours ?? null,
        bypass_quiet: body.bypass_quiet ?? false,
        dedupe: body.dedupe ?? "1h",
      }
      rules.set(name, saved)
      return saved
    },
    async toolNotificationRuleEnable(name, enabled) {
      await delay(300)
      const old = ruleOf(name)
      const saved = { ...old, enabled, changed: old.shipped }
      rules.set(name, saved)
      return saved
    },
    async toolNotificationRuleDelete(name) {
      await delay(350)
      const old = ruleOf(name)
      const original = SHIPPED_BODY.get(name)
      if (original) {
        if (!old.changed) throw new Error(`"${name}" is a shipped rule and cannot be removed; switch it off instead`)
        rules.set(name, { ...original, to: [...original.to] })
        return { name, deleted: false, restored: true }
      }
      rules.delete(name)
      return { name, deleted: true, restored: false }
    },
    async toolNotificationRuleTest(name) {
      await delay(500)
      return tested(name)
    },
  }
}
