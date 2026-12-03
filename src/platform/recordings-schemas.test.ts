import * as v from "valibot"
import { describe, expect, it } from "vitest"
import {
  PromptsSchema,
  RecordingRunsSchema,
  RecordingShownSchema,
  RecordingsSchema,
  RuleShownSchema,
  RuleTestSchema,
  SpeechSchema,
} from "./recordings-schemas"

// What wcat 3.10.16 printed on synthetic acme-test.org data, trimmed; Rust passes `item` or `items` on as they came.
const at = { at: "2026-12-03T21:26:34.479Z", at_local: "2026-12-03T22:26:34.479+01:00" }
const none = {
  output: null,
  result: null,
  error: null,
  prompt_version: null,
  model: null,
  tokens: null,
  cost_usd: null,
}

describe("wcat's recordings answers", () => {
  it("reads the runner, the list and one recording's log", () => {
    expect(() =>
      v.parse(RecordingsSchema, {
        state: "ready",
        status: {
          on: false,
          every_minutes: 15,
          last_run_at: null,
          last_exit_code: null,
          rules: [{ rule: "follow ups", waiting: 0, tokens_today: 0, tokens_per_day: 1000000, problem: null }],
        },
      }),
    ).not.toThrow()
    const { runs, hasMore } = v.parse(RecordingRunsSchema, {
      hasMore: true,
      runs: [
        {
          ref: "meeting:1/1",
          title: "Call with Dana Ortiz (Acme Test)",
          provider: "beeline",
          started_at: "2026-12-03T16:26:06.000Z",
          started_at_local: "2026-12-03T17:26:06.000+01:00",
          rule: "follow ups",
          status: "done",
          steps: { summary: "done", todo: "done" },
          tokens: 0,
          cost_usd: 0,
          problem: null,
          updated_at: "2026-12-03T21:27:10.611Z",
          untrusted: ["title"],
        },
      ],
    })
    expect(runs[0]?.steps).toEqual({ summary: "done", todo: "done" })
    expect(hasMore).toBe(true)

    const shown = v.parse(RecordingShownSchema, {
      ref: "meeting:1/1",
      title: "Call with Dana Ortiz (Acme Test)",
      provider: "beeline",
      started_at: "2026-12-03T16:26:06.000Z",
      rules: [
        {
          rule: "follow ups",
          status: "done",
          log: [
            {
              id: 1,
              kind: "step",
              what: "summary",
              attempt: 1,
              status: "done",
              ...none,
              output: { shape: "note", overview: "Dana wants the yearly plan.", next_steps: ["Send the quote"] },
              prompt_version: "shipped",
              model: "claude-code",
              ...at,
            },
            {
              id: 23,
              kind: "delivery",
              what: "notion/team:Calls",
              attempt: 3,
              status: "failed",
              ...none,
              output: {
                to: "notion",
                profile: "team",
                place: ["--parent", "Calls"],
                title: "Call",
                text: "## summary",
              },
              error: {
                message: "notion/team:Calls did not take the outputs",
                why: "notion is not installed, or not on PATH",
                fix: "install notion, then run the command under Next",
              },
              ...at,
            },
            {
              id: 15,
              kind: "delivery",
              what: "folder:/home/me/Notes/Calls",
              attempt: 1,
              status: "done",
              ...none,
              result: "/home/me/Notes/Calls/2026-12-03 Call with Dana Ortiz (Acme Test).md",
              ...at,
            },
          ],
        },
        {
          rule: "sales calls 2",
          status: "waiting",
          log: [
            {
              id: 7,
              kind: "recording",
              what: "recording",
              attempt: 1,
              status: "pending",
              ...none,
              output: { redo_until: 0 },
              ...at,
            },
          ],
        },
      ],
      untrusted: ["title", "rules.log.output"],
    })
    expect(shown.rules[0]?.log[1]?.error?.why).toBe("notion is not installed, or not on PATH")
  })

  it("reads a rule with every kind of place, keeping the fields the editor does not show", () => {
    const rule = v.parse(RuleShownSchema, {
      id: 2,
      name: "follow ups",
      enabled: true,
      sources: ["beeline/work"],
      steps: ["summary", "todo"],
      deliver: ["wirecat", "crm", "notion", "folder"],
      limits: { recordings_per_run: 20, tokens_per_run: 60000, tokens_per_day: 1000000 },
      created_at: "2026-12-03T21:26:11.344Z",
      updated_at: "2026-12-03T21:26:11.344Z",
      updated_by: "wcat",
      body: {
        sources: [{ tool: "beeline", profile: "work" }],
        match: { kind: "call", min_seconds: 60 },
        trigger: { on: "new" },
        transcribe: { when_missing: true, wait_hours: 24 },
        steps: [
          { id: "summary", prompt: "call-summary", model: "agent", output: "note" },
          {
            id: "todo",
            prompt: "action-items",
            model: { provider: "openai", base_url: "http://localhost:11434/v1", model: "qwen3" },
            output: "tasks",
          },
        ],
        deliver: [
          { to: "wirecat" },
          { to: "crm", tool: "hubspot", profile: "work", on: "contact", comment: "summary", tasks: "todo" },
          { to: "notion", profile: "team", parent: "Calls" },
          { to: "folder", path: "/home/me/Notes/Calls", format: "obsidian" },
        ],
        limits: { recordings_per_run: 20, tokens_per_run: 60000, tokens_per_day: 1000000 },
        ask_first: true,
      },
    })
    expect(rule.body).toMatchObject({ match: { kind: "call", min_seconds: 60 }, transcribe: { wait_hours: 24 } })
  })

  it("reads a dry test of a week and of one recording", () => {
    expect(() =>
      v.parse(RuleTestSchema, {
        rule: "follow ups",
        recordings: [{ ref: "meeting:1/1", title: "Call with Dana Ortiz (Acme Test)", transcript: true, tokens: 0 }],
        tokens: 0,
        untrusted: ["recordings.title"],
      }),
    ).not.toThrow()
    const one = v.parse(RuleTestSchema, {
      rule: "follow ups",
      ref: "meeting:1/1",
      transcript: true,
      steps: [{ step: "summary", model: "agent", tokens: 1210, prompt: "Summarise…", output: null, problem: null }],
      untrusted: ["steps.prompt", "steps.output"],
    })
    expect(one.steps?.[0]?.tokens).toBe(1210)
  })

  it("reads the rules' prompts", () => {
    const prompts = v.parse(PromptsSchema, [
      {
        key: "prompt/call-summary",
        channel: "ai",
        language: "en",
        about: "what was said, and the next steps (output: note)",
        renders: true,
        source: "default",
        updated_at: null,
        updated_by: null,
      },
    ])
    expect(prompts[0]?.key).toBe("prompt/call-summary")
  })

  it("reads the transcription setting with an unknown key state", () => {
    const speech = v.parse(SpeechSchema, {
      state: "ready",
      setting: {
        engine: "openai",
        chosen: true,
        model: "gpt-transcribe",
        baseUrl: "https://ai.acme-test.org/v1",
        addressFrom: "ai-model",
        origin: "https://ai.acme-test.org",
        leavesComputer: true,
        key: { stored: null, source: null },
      },
    })
    expect(speech.state === "ready" && speech.setting.key.stored).toBeNull()
  })
})
