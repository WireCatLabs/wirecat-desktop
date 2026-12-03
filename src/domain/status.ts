import { type Preflight, preflightWarns } from "./compat"
import type { NpmProgress } from "./install-progress"

export type InstallStep = "preflight" | "queued" | "check" | "install" | "remove" | "verify"

export type Operation = "install" | "uninstall"

export type FailReason =
  | "requirements"
  | "permission"
  | "network"
  | "timeout"
  | "cancelled"
  | "verify"
  | "unconfirmed"
  | "disk"
  | "proxy"
  | "longPath"
  | "ownToolBun"
  | "listExpired"
  | "syncing"
  | "signingIn"
  | "busy"
  | "failed"

/** What `fix_terminal_path` and a finished install or Node.js setup changed on the user's PATH. */
export type PathFix = {
  added: string[]
  unreachable: string[]
  file: string | null
  manual: string | null
  restart: boolean
}

export type InstallRecord = { path: string; version: string | null; manager: string; problem: string | null }

/** The copies of the tool's agent instructions that an update rewrote, because an older version had written them. */
export type SkillRefresh = { refreshed: string[]; failed: string | null }

export type InstallOutcome =
  | {
      event: "done"
      version: string
      path: string
      shadowedBy: string | null
      skills?: SkillRefresh | undefined
      /** Folders put on the user's PATH so terminals and AI apps find the tool, or what is left to do by hand. */
      pathFix?: PathFix | null | undefined
    }
  | { event: "removed" }
  | { event: "failed"; reason: FailReason; message: string; hint: string | null }

/** Deleting the tool's own folders after an uninstall the owner asked for; `bytes` is what the dialog showed. */
export type DataDeletion =
  | { state: "waiting" | "deleting" | "deleted"; bytes: number }
  | { state: "failed"; bytes: number; message: string }

export type InstallSession = {
  operation: Operation
  step: InstallStep
  log: string[]
  outcome: InstallOutcome | null
  /** Only on an uninstall whose dialog had "Also delete … data" checked. */
  data?: DataDeletion
  /** Rows of the package whose panel the owner already closed; the package's other rows keep theirs. */
  closed?: string[]
  /** Started by Install all with its panel shut; a store warning or a failure opens it. */
  shut?: boolean
  /** npm's own progress, read from the lines kept out of `log`. */
  progress?: NpmProgress
  /** When each step began, in ms since the epoch. */
  began?: Partial<Record<InstallStep, number>>
  /** When the outcome arrived, in ms since the epoch. */
  ended?: number
  /** Ask `store_preflight` when the tool's turn in the queue comes; cleared once asked. */
  check?: boolean
  /** `store_preflight`'s answer; while `step` is "preflight" and this is set, the owner is asked before anything runs. */
  preflight?: Preflight
  /** Queued by another tool's store check: its panel starts shut and opens only if the update fails. */
  alongside?: boolean
  /** What the verify step does now (`install.rs`): put the tool on the PATH, run it once, refresh its skills. */
  verifying?: VerifyCheck
}

export type VerifyCheck = "path" | "start" | "skills"

/** Held by the store check's warning: nothing runs until the owner answers, so it is neither installing nor queued. */
export const asksOwner = (s: InstallSession) => s.step === "preflight" && preflightWarns(s.preflight)

export type ToolStatus =
  | { kind: "checking" }
  | { kind: "missing" }
  | { kind: "working"; operation: Operation; step: InstallStep }
  | { kind: "broken"; problem: string }
  /** `switchFrom`: the program this tool replaced is still here, so the update installs this tool and removes that one. */
  | { kind: "outdated"; version: string; latest: string; switchFrom?: string }
  /** `checkingUpdates` while npm has not answered yet: the tool may still turn out to be outdated. */
  | { kind: "ready"; version: string; checkingUpdates: boolean }

export function toolStatus(
  installs: readonly InstallRecord[] | undefined,
  latest: string | null | undefined,
  session?: InstallSession,
  switchFrom?: string | null,
): ToolStatus {
  if (session && !session.outcome) return { kind: "working", operation: session.operation, step: session.step }
  if (!installs) return { kind: "checking" }
  const active = installs[0]
  if (switchFrom) return { kind: "outdated", version: active?.version ?? "", latest: latest ?? "", switchFrom }
  if (!active) return { kind: "missing" }
  if (!active.version) return { kind: "broken", problem: active.problem ?? "does not start" }
  if (latest && isNewer(latest, active.version)) return { kind: "outdated", version: active.version, latest }
  return { kind: "ready", version: active.version, checkingUpdates: latest === undefined }
}

const parts = (v: string) =>
  v
    .split("-")[0]
    ?.split(".")
    .map((n) => Number.parseInt(n, 10) || 0) ?? []

/**
 * Whether `version` meets `min` as Rust's semver gates read it (src-tauri/src/tools.rs `older`), so a gate the window
 * draws agrees with the commands behind it: a pre-release such as 0.12.0-dev comes before 0.12.0, and a version that
 * cannot be read does not meet any minimum.
 */
export function meetsMin(version: string | null | undefined, min: string): boolean {
  const read = (v: string) => /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(v.trim())
  const want = read(min)
  if (!want) return true
  const have = version ? read(version) : null
  if (!have) return false
  for (let i = 1; i <= 3; i++) {
    const x = Number(have[i])
    const y = Number(want[i])
    if (x !== y) return x > y
  }
  const [a, b] = [have[4], want[4]]
  if (!a || !b) return !a
  return a.localeCompare(b, "en", { numeric: true }) >= 0
}

export function isNewer(candidate: string, current: string): boolean {
  const a = parts(candidate)
  const b = parts(current)
  for (let i = 0; i < 3; i++) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    if (x !== y) return x > y
  }
  return false
}

// Labels for each step are in src/features/tools/messages.tsx, keyed by step.
export const STEPS: Record<Operation, readonly { step: InstallStep | "done" }[]> = {
  install: [{ step: "check" }, { step: "install" }, { step: "verify" }, { step: "done" }],
  uninstall: [{ step: "check" }, { step: "remove" }, { step: "verify" }, { step: "done" }],
}
