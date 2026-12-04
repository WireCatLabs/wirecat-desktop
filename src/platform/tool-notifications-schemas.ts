import * as v from "valibot"

// The tools' notifications (`tool_notifications.rs`): wcat's `notifications …` answers as wcat printed them, in
// snake_case. Not the WireCat news of `notifications-schemas.ts`. Levels, routes and states stay strings: a newer wcat
// may add one, and the bell shows what it does not know as it came.

const text = v.nullable(v.string())

const DeliverySchema = v.object({
  route: v.string(),
  status: v.string(),
  attempts: v.optional(v.number(), 0),
  error_code: v.optional(text, null),
  sent_at: v.optional(text, null),
  next_at: v.optional(text, null),
})

export const ToolNotificationSchema = v.object({
  id: v.number(),
  rule: v.optional(text, null),
  key: v.string(),
  level: v.string(),
  tool: v.string(),
  profile: v.optional(text, null),
  subject: v.optional(text, null),
  title: v.optional(text, null),
  body: v.optional(text, null),
  read: v.boolean(),
  deliveries: v.optional(v.array(DeliverySchema), []),
  created_at: v.string(),
  read_at: v.optional(text, null),
})

export const UnreadSchema = v.variant("state", [
  v.object({ state: v.literal("old"), version: text, need: v.string() }),
  v.object({ state: v.literal("ready"), items: v.array(ToolNotificationSchema), hasMore: v.boolean() }),
])

export const NotificationPageSchema = v.object({
  items: v.array(ToolNotificationSchema),
  nextCursor: v.optional(text, null),
})

export const MarkedSchema = v.object({ marked: v.optional(v.number(), 0) })

export const RetriedSchema = v.object({ id: v.number(), routes: v.optional(v.array(v.string()), []) })

export const NotificationRuleSchema = v.object({
  name: v.string(),
  enabled: v.boolean(),
  shipped: v.boolean(),
  changed: v.boolean(),
  match: v.string(),
  to: v.array(v.string()),
  quiet_hours: v.optional(text, null),
  bypass_quiet: v.optional(v.boolean(), false),
  dedupe: v.optional(v.string(), "1h"),
})

export const NotificationRulesSchema = v.array(NotificationRuleSchema)

/** `delete` answers `deleted` for the owner's own rule and `restored` for a shipped rule back as it shipped. */
export const RuleDeletedSchema = v.object({
  name: v.string(),
  deleted: v.optional(v.boolean(), false),
  restored: v.optional(v.boolean(), false),
})

export const RuleTestSchema = v.object({
  rule: v.string(),
  enabled: v.boolean(),
  events_tried: v.number(),
  would_notify: v.number(),
  to: v.array(v.string()),
  events: v.array(v.object({ seq: v.number(), type: v.string(), level: v.string(), tool: v.string(), at: v.string() })),
})

export type ToolNotification = v.InferOutput<typeof ToolNotificationSchema>
export type Unread = v.InferOutput<typeof UnreadSchema>
export type NotificationPage = v.InferOutput<typeof NotificationPageSchema>
export type NotificationRule = v.InferOutput<typeof NotificationRuleSchema>
export type RuleDeleted = v.InferOutput<typeof RuleDeletedSchema>
export type RuleTest = v.InferOutput<typeof RuleTestSchema>

/** The JSON a rule is saved from (`--file -`): only these keys, an empty one left out, as wcat refuses any other. */
export type NotificationRuleBody = {
  match: string
  to: string[]
  quiet_hours?: string
  bypass_quiet?: boolean
  dedupe?: string
}
