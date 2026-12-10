import { describe, expect, it } from "vitest"
import fixture from "@/features/guides/commands.fixture.json"
import raw from "../../catalog/tools.json"
import { isNewer } from "./status"

// The fixture is each tool's own `commands --json` at the version it names; `node scripts/guide-commands.mjs` refreshes it.
type Program = { version: string; global: string[]; commands: string[] }
const programs: Record<string, Program> = fixture

// Options a tool hides from `commands --json` on purpose that the catalog still runs. Only these pass; each must stay
// hidden and still be run, so the list cannot grow stale.
const HIDDEN = [
  {
    bin: "wcat-wirecat",
    command: "models local-only set",
    flag: "--from-app",
    why: "hidden from agents, still parsed for the app: https://github.com/WireCatLabs/wirecat/pull/1029",
  },
  {
    bin: "wcat-wirecat",
    command: "models picture-reading set",
    flag: "--from-app",
    why: "hidden from agents, still parsed for the app: https://github.com/WireCatLabs/wirecat/pull/1029",
  },
]
const isHidden = (bin: string, command: string | undefined, flag: string) =>
  HIDDEN.some((h) => h.bin === bin && h.command === command && h.flag === flag)

// The notes setup's model words run on the program `modelsBy` names (Rust `notes_setup::models_tool`).
const MODEL_WORDS = ["models", "download", "use"]

type Use = { where: string; bin: string; gate: string | null | undefined; words: string[] }

const isArgv = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.every((w) => typeof w === "string") &&
  (v[0] === "{profile}" || v.some((w) => w.startsWith("--")))

function usesOf(v: unknown, where: string, bin: string, gate: Use["gate"]): Use[] {
  if (isArgv(v)) return [{ where, bin, gate, words: v }]
  if (!v || typeof v !== "object") return []
  const own = Object.hasOwn(v, "minVersion") ? (v as { minVersion: string | null }).minVersion : gate
  const words = (v as { words?: unknown }).words
  const modelsBy = (v as { modelsBy?: string }).modelsBy
  const runner = raw.tools.find((t) => t.id === modelsBy)?.bin
  const template = (v as { args?: unknown }).args
  return Object.entries(v).flatMap(([k, x]) =>
    // A sign-in method's flags (`oauth: ["--method", "oauth"]`) go after its words, from `<key>MinVersion` on.
    isArgv(words) && Array.isArray(x) && String(x[0]).startsWith("--")
      ? usesOf([...words, ...x], `${where}.${k}`, bin, (v as Record<string, string>)[`${k}MinVersion`] ?? own)
      : // The quick search's typing flags stand where `args` has `{typing}`.
        isArgv(template) && template.includes(`{${k}}`) && isArgv(x)
        ? usesOf(
            template.flatMap((w) => (w === `{${k}}` ? x : [w])),
            `${where}.${k}`,
            bin,
            own,
          )
        : usesOf(x, `${where}.${k}`, runner && MODEL_WORDS.includes(k) ? runner : bin, own),
  )
}

// A helper (WireCat's Tailscale connection) has no `commands --json`, and the catalog runs none of its commands.
const tools = raw.tools.filter((t) => !("helper" in t && t.helper))
const uses = tools.flatMap((t) => (programs[t.bin] ? usesOf(t, t.id, t.bin, undefined) : []))

const parsed = (line: string) => {
  const words = line.split(" ")
  const flags = words.findIndex((w) => w.startsWith("--"))
  return { path: flags < 0 ? words : words.slice(0, flags), options: flags < 0 ? [] : words.slice(flags) }
}

/** The command a catalog line runs (the longest matching path) and the options of it the tool does not know. */
function check(use: Use) {
  const program = programs[use.bin] as Program
  const words = use.words.slice(use.words[0] === "{profile}" ? 1 : 0)
  const end = words.indexOf("--")
  const args = end < 0 ? words : words.slice(0, end)
  const positional = args.filter((w) => !w.startsWith("--") && !w.startsWith("{"))
  const command = program.commands
    .map(parsed)
    .filter((c) => c.path.every((p, i) => positional[i] === p))
    .sort((a, b) => b.path.length - a.path.length)[0]
  const unknown = args
    .map((w) => w.split("=")[0] ?? w)
    .filter((w) => w.startsWith("--") && w !== "--help")
    .filter((w) => !command?.options.includes(w) && !program.global.includes(w))
    .filter((w) => !isHidden(use.bin, command?.path.join(" "), w))
  const first = args.findIndex((w) => w.startsWith("--"))
  const lead = (first < 0 ? args : args.slice(0, first)).filter((w) => !w.startsWith("{"))
  return { command: command?.path.join(" "), whole: command?.path.length === lead.length, unknown }
}

const released = (use: Use) => !use.gate || !isNewer(use.gate, programs[use.bin]?.version ?? "0")

describe("catalog commands against the tools' own command lists", () => {
  it("has the command list of every tool in the catalog", () => {
    expect(tools.map((t) => t.bin).filter((bin) => !programs[bin])).toEqual([])
  })

  it("reads enough of the catalog to mean something", () => {
    expect(uses.length).toBeGreaterThan(200)
  })

  it("runs only commands and options the tool has at the version it is enabled from", () => {
    const wrong = uses
      .filter((u) => u.gate !== null && released(u))
      .map((u) => ({ where: u.where, ...check(u) }))
      .filter((r) => !r.command || r.unknown.length > 0)
    expect(wrong).toEqual([])
  })

  it("accepts a hidden option only while the tool hides it and the catalog runs it", () => {
    const stale = HIDDEN.filter(
      (h) =>
        programs[h.bin]?.global.includes(h.flag) ||
        programs[h.bin]?.commands
          .map(parsed)
          .some((c) => c.path.join(" ") === h.command && c.options.includes(h.flag)) ||
        !uses.some(
          (u) =>
            u.bin === h.bin &&
            u.gate !== null &&
            released(u) &&
            u.words.includes(h.flag) &&
            check(u).command === h.command,
        ),
    )
    expect(stale).toEqual([])
  })

  it("enables a command once the tool has released it", () => {
    const waiting = uses
      .filter((u) => u.gate === null)
      .map((u) => ({ where: u.where, ...check(u) }))
      .filter((r) => r.whole && r.unknown.length === 0)
      .map((r) => r.where)
    expect(waiting).toEqual([])
  })
})
