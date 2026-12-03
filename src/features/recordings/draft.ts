import type { Destination, RuleBody, Step } from "@/platform/recordings-schemas"

/** wcat's default daily token limit for a rule (owner, NEED-2990): 1,000,000 tokens a day. */
export const DAILY_TOKENS = 1_000_000
export const MAX_DAILY_TOKENS = 1_000_000_000

/** Sources whose recordings wcat processes, by the command a rule names; Desktop's catalog id where it has one. */
export const SOURCE_TOOLS = ["beeline", "pbx", "zm", "gcal"] as const
export const CRM_TOOLS = ["hubspot", "attio", "b24", "amo"] as const
export const OUTPUTS = ["note", "text", "tasks"] as const
export const PROVIDERS = ["openai", "anthropic", "ollama"] as const
export const PLACES = ["wirecat", "crm", "notion", "folder"] as const
export type Place = (typeof PLACES)[number]

/** A rule names a tool by its command; the catalog may know it by another id. */
const CATALOG_ID: Record<string, string> = { b24: "bitrix" }
export const catalogId = (tool: string) => CATALOG_ID[tool] ?? tool

/** The names wcat takes, checked here too so the owner reads why at the field, in their language. */
export const RULE_NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,63}$/u
export const PROMPT_NAME = /^[a-z0-9][a-z0-9._-]{0,63}$/

/** Placeholders: the shape of a value wcat takes, the same in every language. */
export const EXAMPLE = {
  address: "http://localhost:11434/v1",
  notion: "https://www.notion.so/…",
  folder: "/home/me/Notes/Calls",
  prompt: "call-review",
}

export type ModelChoice = "default" | "agent" | "address"
export type Address = { provider: string; base_url?: string; model: string }

export type Draft = {
  name: string
  enabled: boolean
  sources: { tool: string; profile: string }[]
  steps: Step[]
  deliver: Destination[]
  askFirst: boolean
  tokensPerDay: number
  /** The rule as wcat had it: fields the editor does not show go back unchanged. */
  rest: Partial<RuleBody>
}

export const modelChoice = (model: Step["model"]): ModelChoice =>
  typeof model === "object" ? "address" : model === "agent" ? "agent" : "default"

/** A new rule starts with nothing chosen for the owner: no source, no profile, no place but WireCat itself. */
export const fresh = (): Draft => ({
  name: "",
  enabled: true,
  sources: [],
  steps: [{ id: "summary", prompt: "call-summary", model: "default", output: "note" }],
  deliver: [{ to: "wirecat" }],
  askFirst: false,
  tokensPerDay: DAILY_TOKENS,
  rest: {},
})

export const draftOf = (name: string, enabled: boolean, body: RuleBody): Draft => ({
  name,
  enabled,
  sources: body.sources.map((s) => ({ ...s })),
  steps: body.steps.map((s) => ({ ...s })),
  deliver: (body.deliver ?? [{ to: "wirecat" }]).map((d) => ({ ...d })),
  askFirst: body.ask_first ?? false,
  tokensPerDay: body.limits?.tokens_per_day ?? DAILY_TOKENS,
  rest: body,
})

const trimmed = <T extends Record<string, unknown>>(o: T): T =>
  Object.fromEntries(
    Object.entries(o)
      .map(([k, v]) => [k, typeof v === "string" ? v.trim() : v] as const)
      .filter(([, v]) => v !== "" && v !== undefined),
  ) as T

/** The rule as wcat takes it with `--file`; wcat checks every source, profile, prompt and place before it saves. */
export function bodyOf(d: Draft): RuleBody {
  return {
    ...d.rest,
    sources: d.sources.map((s) => ({ tool: s.tool.trim(), profile: s.profile.trim() })),
    steps: d.steps.map((s) => trimmed({ ...s, model: typeof s.model === "object" ? trimmed(s.model) : s.model })),
    deliver: d.deliver.map((p) => trimmed(p)),
    limits: { ...d.rest.limits, tokens_per_day: d.tokensPerDay },
    ask_first: d.askFirst,
  }
}

const keys = new WeakMap<object, number>()
let lastKey = 0

/** A row's React key: rows have no id of their own, and an index key would hand one row's open list to the next. */
export function rowKey(row: object): number {
  const known = keys.get(row)
  if (known !== undefined) return known
  lastKey += 1
  keys.set(row, lastKey)
  return lastKey
}

/** The changed copy of a row keeps the row's key. */
export function replaced<T extends object>(old: T, value: T): T {
  keys.set(value, rowKey(old))
  return value
}

export const newPlace = (to: Place): Destination =>
  to === "crm"
    ? { to, tool: "", profile: "", on: "contact" }
    : to === "folder"
      ? { to, path: "", format: "markdown" }
      : { to }
