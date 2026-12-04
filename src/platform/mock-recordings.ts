import { delay } from "./mock-delay"
import { memoDefault } from "./mock-memo"
import type {
  LogEntry,
  Prompt,
  RecordingRun,
  RecordingShown,
  Rule,
  RuleBody,
  Runner,
  SpeechSetting,
} from "./recordings-schemas"
import type { Platform } from "./types"

// wcat's `models speech` and `recordings …` in the shapes wcat 3.10.19 printed on synthetic acme-test.org data.
// Speech: `?speech=local` (default: nothing chosen), `?speech=openai` (OpenAI's address, a key in the keyring),
// `?speech=ai-model` (the shared AI model's address, the keyring did not answer), `?speech=invalid` (the saved setting
// is broken), `?speech=old` (a wcat before 3.10.19), `?speech-fail=owner|address|local-only` (choosing is
// refused). Recordings: `?recordings=empty` (no rules, nothing processed), `?recordings=on` (the runner is on),
// `?recordings=many` (120 processed recordings, three pages), `?recordings=old` (a wcat before 3.10.19),
// `?recordings-fail=retry|edit` (a retry fails again; an edited proposal is refused).

const LOCAL: SpeechSetting = {
  engine: "local",
  chosen: false,
  model: null,
  baseUrl: null,
  addressFrom: null,
  origin: null,
  leavesComputer: false,
  key: { stored: false, source: null },
}

const OPENAI: SpeechSetting = {
  engine: "openai",
  chosen: true,
  model: "gpt-transcribe",
  baseUrl: "https://api.openai.com/v1",
  addressFrom: "openai",
  origin: "https://api.openai.com",
  leavesComputer: true,
  key: { stored: true, source: "keyring" },
}

const AI_MODEL: SpeechSetting = {
  ...OPENAI,
  baseUrl: "https://ai.acme-test.org/v1",
  addressFrom: "ai-model",
  origin: "https://ai.acme-test.org",
  key: { stored: null, source: null },
}

function originOf(url: string): string | null {
  try {
    return new URL(url).origin
  } catch {
    return null
  }
}

export function speechMock(
  params: URLSearchParams,
): Pick<Platform, "speechStatus" | "speechSet" | "speechUnset" | "speechKeySet" | "speechKeyRemove"> {
  const scenario = params.get("speech") ?? memoDefault({ old: "old" }) ?? "local"
  const fail = params.get("speech-fail")
  let broken = scenario === "invalid"
  let current = scenario === "openai" ? OPENAI : scenario === "ai-model" ? AI_MODEL : LOCAL
  return {
    async speechStatus() {
      await delay(300)
      if (scenario === "old") return { state: "old", version: "3.10.16", need: "3.10.19" }
      if (broken) throw new Error("ai.setting-invalid")
      return { state: "ready", setting: current }
    },
    async speechSet(choice) {
      await delay(500)
      if (fail === "owner") throw new Error("ai.owner-only")
      if (choice.engine === "local") {
        current = { ...LOCAL, chosen: true }
        return current
      }
      if (fail === "local-only") throw new Error("local-only.refused")
      const url = choice.baseUrl?.trim() || "https://api.openai.com/v1"
      if (fail === "address" || !/^https:\/\/|^http:\/\/(localhost|127\.)/.test(url)) {
        throw new Error("model.address-refused")
      }
      const origin = originOf(url)
      current = {
        engine: "openai",
        chosen: true,
        model: choice.model?.trim() || "gpt-transcribe",
        baseUrl: url,
        addressFrom: choice.baseUrl?.trim() ? "speech" : "openai",
        origin,
        leavesComputer: !/^http:\/\/(localhost|127\.)/.test(url),
        key: origin === current.origin ? current.key : { stored: false, source: null },
      }
      return current
    },
    async speechUnset() {
      await delay(400)
      broken = false
      current = { ...LOCAL, key: current.key }
      return current
    },
    async speechKeySet() {
      await delay(400)
      current = { ...current, key: { stored: true, source: "keyring" } }
      return current.key
    },
    async speechKeyRemove() {
      await delay(400)
      // As wcat 3.10.19 answers: a keyring that did not answer is said, and a copy there may remain.
      const answered = current.key.stored !== null
      const from = current.key.stored ? [current.key.source ?? "keyring"] : []
      current = { ...current, key: answered ? { stored: false, source: null } : current.key }
      return { removed: from.length > 0, removedFrom: from, stillFound: false, keyringAnswered: answered }
    },
  }
}

const hours = (n: number) => new Date(Date.now() - n * 3_600_000).toISOString()

const FOLLOW_UPS: RuleBody = {
  sources: [{ tool: "beeline", profile: "work" }],
  match: { kind: "call", min_seconds: 60 },
  trigger: { on: "new" },
  steps: [
    { id: "summary", prompt: "call-summary", model: "default", output: "note" },
    { id: "todo", prompt: "action-items", model: "agent", output: "tasks" },
  ],
  deliver: [
    { to: "wirecat" },
    { to: "crm", tool: "hubspot", profile: "work", on: "contact", comment: "summary", tasks: "todo" },
    { to: "notion", profile: "team", parent: "Calls" },
    { to: "folder", path: "/home/me/Notes/Calls", format: "obsidian" },
  ],
  limits: { recordings_per_run: 20, tokens_per_run: 60_000, tokens_per_day: 1_000_000 },
  ask_first: true,
}

const SALES: RuleBody = {
  sources: [{ tool: "pbx", profile: "office" }],
  steps: [{ id: "note", prompt: "crm-note", model: "default", output: "text" }],
  deliver: [{ to: "wirecat" }, { to: "crm", tool: "hubspot", profile: "work", on: "contact+deal", comment: "note" }],
  limits: { recordings_per_run: 20, tokens_per_run: 60_000, tokens_per_day: 1_000_000 },
  ask_first: false,
}

const summary = (name: string, id: number, body: RuleBody, enabled: boolean): Rule => ({
  id,
  name,
  enabled,
  sources: body.sources.map((s) => `${s.tool}/${s.profile}`),
  steps: body.steps.map((s) => s.id),
  deliver: (body.deliver ?? []).map((d) => d.to),
  limits: {
    recordings_per_run: body.limits?.recordings_per_run ?? 20,
    tokens_per_run: body.limits?.tokens_per_run ?? 60_000,
    tokens_per_day: body.limits?.tokens_per_day ?? 1_000_000,
  },
  updated_at: hours(30),
})

const PROMPTS: Prompt[] = [
  ["call-summary", "what was said, and the next steps (output: note)"],
  ["next-steps", "only the commitments: who does what, and when (output: note)"],
  ["crm-note", "a short neutral note for a CRM card, at most 1,000 characters (output: text)"],
  ["meeting-minutes", "the minutes of a group meeting: decisions, open questions, owners (output: text)"],
  ["action-items", "the tasks, with a due date and assignee when the speakers named them (output: tasks)"],
].map(([name, about]) => ({ key: `prompt/${name}`, language: "en", about: about ?? null, source: "default" }))

const PROMPT_BODY =
  "Summarise this conversation for the person who had it: what was discussed and agreed, in a few sentences, and the next steps with who does what and by when, when the speakers said so.\n{{ recording.kind }} “{{ recording.title }}”, {{ recording.started_at }}, {{ recording.minutes }} min.\nParticipants:\n{% for person in participants %}- {{ person.name }}\n{% endfor %}\nTranscript:\n{{ transcript }}"

const CALLS = [
  { ref: "meeting:1/3", title: "Call with Sam Rivera (Globex Test)", at: 1 },
  { ref: "meeting:1/2", title: "Call with Lee Park (Northwind Test)", at: 3 },
  { ref: "meeting:1/1", title: "Call with Dana Ortiz (Acme Test)", at: 5 },
]

const MANY = [
  ...CALLS,
  ...Array.from({ length: 117 }, (_, i) => ({
    ref: `meeting:1/${i + 4}`,
    title: `Call with client ${i + 4} (Acme Test)`,
    at: 6 + i * 4,
  })),
]

const DEFAULT_PROPOSAL =
  "## summary\n\nDana wants the yearly plan; a quote is due Friday.\n\n- Send the yearly quote to Dana by Friday"

const NOTE = {
  shape: "note",
  overview: "Dana wants the yearly plan; a quote is due Friday.",
  next_steps: ["Send the yearly quote to Dana by Friday"],
}

const entry = (id: number, kind: string, what: string, status: string, extra: Partial<LogEntry> = {}): LogEntry => ({
  id,
  kind,
  what,
  attempt: 1,
  status,
  output: null,
  result: null,
  error: null,
  prompt_version: null,
  model: null,
  tokens: null,
  cost_usd: null,
  at: hours(1),
  ...extra,
})

function logOf(
  ref: string,
  decided: Map<number, string>,
  edits: Map<number, string>,
  retried: Set<string>,
): RecordingShown["rules"] {
  const n = Number(ref.split("/")[1])
  const base = n * 10
  const notion = retried.has(ref) ? "done" : n === 1 ? "failed" : "done"
  return [
    {
      rule: "follow ups",
      status: n === 3 ? "pending" : "done",
      log: [
        entry(base + 1, "step", "summary", "done", {
          output: NOTE,
          prompt_version: "shipped",
          model: "gpt-5-mini",
          tokens: 1210,
          cost_usd: 0.0004,
        }),
        n === 3
          ? entry(base + 2, "step", "todo", "pending", {
              error: {
                message: "it waits for your agent",
                why: "the step is written by your own agent, not by a model WireCat calls",
                fix: `your agent reads the prompt in wcat recordings show ${ref}, then writes the answer: wcat recordings update ${ref} "follow ups" todo --file <answer>`,
                next: "the rule goes on in the first run after the agent wrote it",
              },
            })
          : entry(base + 2, "step", "todo", "done", { model: "claude-code", prompt_version: "shipped" }),
        ...(n === 3
          ? []
          : [
              entry(base + 3, "delivery", "wirecat", "done"),
              entry(base + 4, "delivery", "hubspot/work", "skipped", {
                error: {
                  message: "not sent; the outputs stay on the recording in WireCat",
                  why: "WireCat does not know who the client is",
                  fix: "hubspot work people list",
                  next: `once fixed: wcat recordings rules run "follow ups" --meeting ${ref}`,
                },
              }),
              entry(base + 5, "delivery", "notion/team:Calls", notion, {
                result: notion === "done" ? "https://www.notion.so/acme-test/Call-notes" : null,
                error:
                  notion === "failed"
                    ? {
                        message: `Rule "follow ups", beeline ${ref}: notion/team:Calls did not take the outputs`,
                        why: "give the page's id or its Notion link, such as https://www.notion.so/…",
                        fix: "notion team session status --check",
                        next: `then send it again: wcat recordings retry ${ref} notion/team:Calls; the other places got theirs`,
                      }
                    : null,
              }),
              entry(base + 6, "delivery", "folder:/home/me/Notes/Calls", decided.get(base + 6) ?? "proposed", {
                output: {
                  to: "folder",
                  name: `2026-12-03 ${MANY.find((c) => c.ref === ref)?.title ?? ref}`,
                  text: edits.get(base + 6) ?? DEFAULT_PROPOSAL,
                  ...(edits.has(base + 6) ? { edited: true } : {}),
                },
                result: decided.get(base + 6) === "done" ? "/home/me/Notes/Calls/2026-12-03 Call.md" : null,
              }),
            ]),
      ],
    },
  ]
}

export function recordingsMock(
  params: URLSearchParams,
): Pick<
  Platform,
  | "recordingsStatus"
  | "recordingsSwitch"
  | "recordingsList"
  | "recordingsShow"
  | "recordingsRetry"
  | "recordingsDecide"
  | "recordingRules"
  | "recordingRuleShow"
  | "recordingRuleSave"
  | "recordingRuleEnable"
  | "recordingRuleDelete"
  | "recordingRuleTest"
  | "recordingPrompts"
  | "recordingPromptShow"
  | "recordingPromptSave"
> {
  const scenario = params.get("recordings") ?? memoDefault({ old: "old" })
  const failRetry = params.get("recordings-fail") === "retry"
  const failEdit = params.get("recordings-fail") === "edit"
  const empty = scenario === "empty"
  const calls = scenario === "many" ? MANY : CALLS
  const edits = new Map<number, string>()
  let on = scenario === "on"
  const rules = new Map<string, { id: number; body: RuleBody; enabled: boolean }>(
    empty
      ? []
      : [
          ["follow ups", { id: 1, body: FOLLOW_UPS, enabled: true }],
          ["sales notes", { id: 2, body: SALES, enabled: false }],
        ],
  )
  let nextId = 3
  const decided = new Map<number, string>()
  const retried = new Set<string>()
  const prompts = new Map(PROMPTS.map((p) => [p.key.slice("prompt/".length), PROMPT_BODY]))

  const runner = (): Runner => ({
    on,
    every_minutes: 15,
    last_run_at: on ? hours(0.2) : null,
    last_exit_code: on ? 0 : null,
    rules: [...rules]
      .filter(([, r]) => r.enabled)
      .map(([rule]) => ({
        rule,
        waiting: rule === "follow ups" ? 1 : 0,
        tokens_today: rule === "follow ups" ? 3630 : 0,
        tokens_per_day: 1_000_000,
        problem: null,
      })),
  })

  const ruleOf = (name: string) => {
    const r = rules.get(name)
    if (!r) throw new Error(`no recording rule "${name}"; wcat recordings rules list shows them`)
    return r
  }

  return {
    async recordingsStatus() {
      await delay(300)
      if (scenario === "old") return { state: "old", version: "3.10.16", need: "3.10.19" }
      return { state: "ready", status: runner() }
    },
    async recordingsSwitch(next) {
      await delay(500)
      on = next
      return runner()
    },
    async recordingsList(page, limit) {
      await delay(350)
      if (empty) return { runs: [], hasMore: false }
      const rows: RecordingRun[] = calls.flatMap((c) => {
        const n = Number(c.ref.split("/")[1])
        return [
          {
            ref: c.ref,
            title: c.title,
            provider: "beeline",
            started_at: hours(c.at),
            rule: "follow ups",
            status: n === 3 ? "pending" : "done",
            steps: n === 3 ? { summary: "done", todo: "pending" } : { summary: "done", todo: "done" },
            tokens: 1210,
            cost_usd: 0.0004,
            problem: n === 3 ? "it waits for your agent: the step is written by your own agent" : null,
          },
        ]
      })
      const from = (page - 1) * limit
      return { runs: rows.slice(from, from + limit), hasMore: rows.length > from + limit }
    },
    async recordingsShow(ref) {
      await delay(300)
      const call = calls.find((c) => c.ref === ref)
      return {
        ref,
        title: call?.title ?? null,
        provider: "beeline",
        started_at: hours(call?.at ?? 1),
        rules: logOf(ref, decided, edits, retried),
      }
    },
    async recordingsRetry(ref) {
      await delay(700)
      if (failRetry) {
        throw new Error(
          `Rule "follow ups", beeline ${ref}: notion/team:Calls did not take the outputs\nWhy: notion is not installed, or not on PATH\nFix: install notion, then run the command under Next\nNext: then send it again: wcat recordings retry ${ref} notion/team:Calls; the other places got theirs`,
        )
      }
      retried.add(ref)
      return { ref }
    },
    async recordingsDecide(id, send, text) {
      await delay(500)
      if (send && text !== null) {
        if (failEdit) {
          throw new Error(
            'Rule "follow ups": folder:/home/me/Notes/Calls did not take the outputs\nWhy: the folder is not writable\nFix: choose a folder you can write to in the rule\nNext: the proposal waits; send it again once the folder is fixed',
          )
        }
        edits.set(id, text)
      }
      decided.set(id, send ? "done" : "rejected")
      return { id, status: send ? "done" : "rejected", edited: send && text !== null }
    },
    async recordingRules() {
      await delay(300)
      return [...rules].map(([name, r]) => summary(name, r.id, r.body, r.enabled))
    },
    async recordingRuleShow(name) {
      await delay(250)
      const r = ruleOf(name)
      return { ...summary(name, r.id, r.body, r.enabled), body: r.body }
    },
    async recordingRuleSave(original, name, body, enabled) {
      await delay(500)
      if (body.sources.length === 0) {
        throw new Error(
          `rule "${name}" was not saved: one problem\n- sources: name at least one source. Fix: add the tool and profile whose recordings the rule takes\nNothing changed. Once fixed, run: wcat recordings rules create "${name}" --file rule.json`,
        )
      }
      if (original === null && rules.has(name)) throw new Error(`a rule named "${name}" exists already`)
      const id = original ? ruleOf(original).id : nextId++
      if (original) rules.delete(original)
      rules.set(name, { id, body, enabled })
      return { id, name, enabled }
    },
    async recordingRuleEnable(name, enabled) {
      await delay(300)
      const r = ruleOf(name)
      r.enabled = enabled
      return { id: r.id, name, enabled }
    },
    async recordingRuleDelete(name) {
      await delay(300)
      rules.delete(name)
      return { name, deleted: true }
    },
    async recordingRuleTest(name, meeting, draft) {
      await delay(draft ? 1200 : 400)
      const r = ruleOf(name)
      if (!meeting) {
        return {
          rule: name,
          tokens: 0,
          recordings: CALLS.map((c) => ({ ref: c.ref, title: c.title, transcript: true, tokens: 1210 })),
        }
      }
      return {
        rule: name,
        ref: meeting,
        transcript: true,
        tokens: null,
        steps: r.body.steps.map((s) => ({
          step: s.id,
          model: s.model === "agent" ? "agent" : "gpt-5-mini",
          tokens: 1210,
          prompt: `${PROMPT_BODY.split("\n")[0]}\ncall “${CALLS.find((c) => c.ref === meeting)?.title ?? meeting}”, 7 min.\n\nTranscript:\nManager: Hello Dana, thanks for calling Acme Test support.\nDana Ortiz: We want to move to the yearly plan and need a quote by Friday.`,
          output: draft && s.model !== "agent" ? NOTE : null,
          problem: s.model === "agent" ? "it waits for your agent: no model is called for this step" : null,
        })),
      }
    },
    async recordingPrompts() {
      await delay(250)
      return [...prompts.keys()].map(
        (name) =>
          PROMPTS.find((p) => p.key === `prompt/${name}`) ?? {
            key: `prompt/${name}`,
            language: "en",
            about: null,
            source: "stored",
          },
      )
    },
    async recordingPromptShow(name) {
      await delay(250)
      return { key: `prompt/${name}`, language: "en", source: "default", body: prompts.get(name) ?? "" }
    },
    async recordingPromptSave(name, text) {
      await delay(400)
      if (text.includes("{{") && !text.includes("}}")) {
        throw new Error(
          `the prompt prompt/${name} was not saved — it does not render on a recording with a client and a deal: output "{{" not closed, line:1, col:1. The variables are transcript, recording, participants, client, deal, previous, steps. Fix - and run the command again`,
        )
      }
      prompts.set(name, text)
      return { key: `prompt/${name}` }
    },
  }
}
