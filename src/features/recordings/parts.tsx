import { useMessages } from "@/i18n"
import type { Failure } from "@/platform/recordings-schemas"
import { cx } from "@/ui/cx"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { Pill } from "@/ui/Pill"
import { recordingsMessages } from "./messages"

const TONES: Record<string, "neutral" | "brand" | "warn" | "bad"> = {
  done: "brand",
  failed: "bad",
  outcome_unknown: "bad",
  proposed: "warn",
  pending: "warn",
  waiting: "neutral",
  skipped: "neutral",
  rejected: "neutral",
}

/** A ledger state in the owner's words; a state a newer wcat adds shows as it came. */
export function StatusPill({ status }: { status: string }) {
  const m = useMessages(recordingsMessages)
  const label = Object.hasOwn(m.statuses, status) ? m.statuses[status as keyof typeof m.statuses] : status
  return (
    <Pill size="sm" tone={TONES[status] ?? "neutral"}>
      {label}
    </Pill>
  )
}

/** wcat's own message as it printed it: what happened, then its Why, Fix and Next lines. */
function WcatText({ text, className }: { text: string; className?: string }) {
  return <span className={cx("selectable whitespace-pre-line break-words", className)}>{text}</span>
}

/** A refusal wcat printed, in a notice. */
export function WcatError({ text, tone = "bad" }: { text: string; tone?: "bad" | "warn" }) {
  return (
    <ErrorNotice inline tone={tone}>
      <WcatText text={text} />
    </ErrorNotice>
  )
}

/** A ledger row's failure record: what happened, why, the fix and what happens next, each on its line. */
export function FailureLines({ failure }: { failure: Failure }) {
  const m = useMessages(recordingsMessages)
  const lines = [
    failure.message,
    failure.why && `${m.why} ${failure.why}`,
    failure.fix && `${m.fix} ${failure.fix}`,
    failure.next && `${m.next} ${failure.next}`,
  ].filter(Boolean)
  return <WcatText text={lines.join("\n")} className="text-[0.88rem] text-ink-soft" />
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : [])

/**
 * A step's output or a proposal's text, always as plain text: the transcript, names and outputs are other people's
 * words (wcat marks them untrusted), never markup.
 */
export function OutputText({ output }: { output: unknown }) {
  const m = useMessages(recordingsMessages)
  if (output === null || output === undefined) return null
  const box = "selectable whitespace-pre-wrap break-words rounded-control bg-app-2 px-3 py-2 text-[0.88rem]"
  if (typeof output === "string") return <div className={box}>{output}</div>
  if (!isRecord(output)) return <div className={box}>{JSON.stringify(output, null, 2)}</div>
  if (typeof output.text === "string") return <div className={box}>{output.text}</div>
  if (typeof output.overview === "string") {
    const steps = strings(output.next_steps)
    return (
      <div className={box}>
        {output.overview}
        {steps.length > 0 && `\n\n${m.nextSteps}\n${steps.map((s) => `• ${s}`).join("\n")}`}
      </div>
    )
  }
  if (Array.isArray(output.tasks)) {
    const tasks = output.tasks.filter(isRecord).map((t) => {
      const extra = [t.due, t.assignee].filter((x): x is string => typeof x === "string" && x !== "")
      return `• ${String(t.title ?? "")}${extra.length ? ` · ${extra.join(" · ")}` : ""}`
    })
    return <div className={box}>{tasks.length ? tasks.join("\n") : m.noTasks}</div>
  }
  if (typeof output.prompt === "string") return <div className={box}>{output.prompt}</div>
  return <div className={box}>{JSON.stringify(output, null, 2)}</div>
}
