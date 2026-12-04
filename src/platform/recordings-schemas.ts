import * as v from "valibot"

// Settings "Transcription" (`speech.rs`, in the app's own camelCase) and the Recordings page (`recordings.rs`, which
// passes wcat's answers on as wcat printed them, in snake_case). States, kinds and places stay strings: a newer wcat
// may add one, and the page shows what it does not know as it came.

const text = v.nullable(v.string())
const count = v.nullable(v.number())
const at = v.optional(text, null)

export const SpeechSettingSchema = v.object({
  engine: v.picklist(["local", "openai"]),
  chosen: v.boolean(),
  model: text,
  baseUrl: text,
  addressFrom: v.nullable(v.picklist(["speech", "ai-model", "openai"])),
  origin: text,
  leavesComputer: v.boolean(),
  /** `stored` is null when the keyring did not answer: not known, not empty. */
  key: v.object({ stored: v.nullable(v.boolean()), source: text }),
})

export const SpeechSchema = v.variant("state", [
  v.object({ state: v.literal("old"), version: text, need: v.string() }),
  v.object({ state: v.literal("ready"), setting: SpeechSettingSchema }),
])

export const SpeechKeySchema = v.object({ stored: v.nullable(v.boolean()), source: text })
export const SpeechKeyRemovedSchema = v.object({
  removed: v.boolean(),
  /** `keyring`, `file`: where wcat removed a copy from. */
  removedFrom: v.array(v.string()),
  stillFound: v.boolean(),
  /** false: the keyring did not answer, so a copy kept there may remain. */
  keyringAnswered: v.boolean(),
})

export const RunnerSchema = v.object({
  on: v.boolean(),
  every_minutes: v.optional(count, null),
  last_run_at: at,
  last_exit_code: v.optional(count, null),
  rules: v.optional(
    v.array(
      v.object({
        rule: v.string(),
        waiting: v.optional(v.number(), 0),
        tokens_today: v.optional(v.number(), 0),
        tokens_per_day: v.optional(count, null),
        problem: at,
      }),
    ),
    [],
  ),
})

export const RecordingsSchema = v.variant("state", [
  v.object({ state: v.literal("old"), version: text, need: v.string() }),
  v.object({ state: v.literal("ready"), status: RunnerSchema }),
])

const ModelSchema = v.union([
  v.string(),
  v.looseObject({ provider: v.string(), base_url: v.optional(v.string()), model: v.string() }),
])

export const StepSchema = v.looseObject({
  id: v.string(),
  prompt: v.string(),
  model: v.optional(ModelSchema, "default"),
  output: v.string(),
})

export const DestinationSchema = v.looseObject({
  to: v.string(),
  tool: v.optional(v.string()),
  profile: v.optional(v.string()),
  on: v.optional(v.string()),
  comment: v.optional(v.string()),
  tasks: v.optional(v.string()),
  parent: v.optional(v.string()),
  into: v.optional(v.string()),
  path: v.optional(v.string()),
  format: v.optional(v.string()),
  steps: v.optional(v.array(v.string())),
})

/** The rule as wcat keeps it. Loose: fields the editor does not show (match, trigger, transcribe) go back unchanged. */
export const RuleBodySchema = v.looseObject({
  sources: v.array(v.object({ tool: v.string(), profile: v.string() })),
  steps: v.array(StepSchema),
  deliver: v.optional(v.array(DestinationSchema)),
  limits: v.optional(
    v.looseObject({
      recordings_per_run: v.optional(v.number()),
      tokens_per_run: v.optional(v.number()),
      tokens_per_day: v.optional(v.number()),
    }),
  ),
  ask_first: v.optional(v.boolean()),
})

const LimitsSchema = v.object({
  recordings_per_run: v.optional(count, null),
  tokens_per_run: v.optional(count, null),
  tokens_per_day: v.optional(count, null),
})

export const RuleSchema = v.object({
  id: v.number(),
  name: v.string(),
  enabled: v.boolean(),
  sources: v.array(v.string()),
  steps: v.array(v.string()),
  deliver: v.array(v.string()),
  limits: v.optional(LimitsSchema, {}),
  updated_at: at,
})

export const RulesSchema = v.array(RuleSchema)
export const RuleShownSchema = v.object({ ...RuleSchema.entries, body: RuleBodySchema })
export const RuleSavedSchema = v.looseObject({ id: v.number(), name: v.string(), enabled: v.boolean() })

export const RecordingRunSchema = v.object({
  ref: v.string(),
  title: text,
  provider: text,
  started_at: at,
  rule: v.string(),
  status: v.string(),
  steps: v.optional(v.record(v.string(), v.string()), {}),
  tokens: v.optional(count, null),
  cost_usd: v.optional(count, null),
  problem: at,
})

export const RecordingRunsSchema = v.object({ runs: v.array(RecordingRunSchema), hasMore: v.boolean() })

/** wcat's failure record on a ledger row: what happened, why, the fix and what happens next. */
export const FailureSchema = v.looseObject({
  message: v.optional(v.string()),
  why: v.optional(v.string()),
  fix: v.optional(v.string()),
  next: v.optional(v.string()),
  desktop: v.optional(v.string()),
})

export const LogEntrySchema = v.object({
  id: v.number(),
  kind: v.string(),
  what: v.string(),
  attempt: v.optional(v.number(), 1),
  status: v.string(),
  output: v.optional(v.unknown(), null),
  result: v.optional(v.unknown(), null),
  error: v.optional(v.nullable(FailureSchema), null),
  prompt_version: at,
  model: at,
  tokens: v.optional(count, null),
  cost_usd: v.optional(count, null),
  at: at,
})

export const RecordingShownSchema = v.object({
  ref: v.string(),
  title: text,
  provider: text,
  started_at: at,
  rules: v.array(v.object({ rule: v.string(), status: v.string(), log: v.array(LogEntrySchema) })),
})

export const DecidedSchema = v.looseObject({
  id: v.number(),
  status: v.string(),
  result: v.optional(v.unknown()),
  edited: v.optional(v.boolean(), false),
})
export const RetriedSchema = v.unknown()

export const RuleTestSchema = v.object({
  rule: v.string(),
  ref: v.optional(v.string()),
  transcript: v.optional(v.boolean()),
  tokens: v.optional(count, null),
  recordings: v.optional(
    v.array(v.object({ ref: v.string(), title: text, transcript: v.boolean(), tokens: v.optional(count, null) })),
  ),
  steps: v.optional(
    v.array(
      v.object({
        step: v.string(),
        model: text,
        tokens: v.optional(count, null),
        prompt: text,
        output: v.optional(v.unknown(), null),
        problem: at,
      }),
    ),
  ),
})

export const PromptSchema = v.object({
  key: v.string(),
  language: v.string(),
  about: at,
  source: v.string(),
})

export const PromptsSchema = v.array(PromptSchema)
export const PromptShownSchema = v.object({
  key: v.string(),
  language: v.string(),
  source: v.string(),
  body: v.string(),
})
export const PromptSavedSchema = v.looseObject({ key: v.string() })

export type Speech = v.InferOutput<typeof SpeechSchema>
export type SpeechSetting = v.InferOutput<typeof SpeechSettingSchema>
export type SpeechKey = v.InferOutput<typeof SpeechKeySchema>
export type SpeechKeyRemoved = v.InferOutput<typeof SpeechKeyRemovedSchema>
export type SpeechChoice = { engine: SpeechSetting["engine"]; model: string | null; baseUrl: string | null }
export type Runner = v.InferOutput<typeof RunnerSchema>
export type RecordingsState = v.InferOutput<typeof RecordingsSchema>
export type Rule = v.InferOutput<typeof RuleSchema>
export type RuleShown = v.InferOutput<typeof RuleShownSchema>
export type RuleBody = v.InferOutput<typeof RuleBodySchema>
export type Step = v.InferOutput<typeof StepSchema>
export type Destination = v.InferOutput<typeof DestinationSchema>
export type RuleSaved = v.InferOutput<typeof RuleSavedSchema>
export type RecordingRun = v.InferOutput<typeof RecordingRunSchema>
export type RecordingRuns = v.InferOutput<typeof RecordingRunsSchema>
export type RecordingShown = v.InferOutput<typeof RecordingShownSchema>
export type LogEntry = v.InferOutput<typeof LogEntrySchema>
export type Failure = v.InferOutput<typeof FailureSchema>
export type Decided = v.InferOutput<typeof DecidedSchema>
export type RuleTest = v.InferOutput<typeof RuleTestSchema>
export type Prompt = v.InferOutput<typeof PromptSchema>
export type PromptShown = v.InferOutput<typeof PromptShownSchema>
export type PromptSaved = v.InferOutput<typeof PromptSavedSchema>
