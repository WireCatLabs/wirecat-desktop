import { RotateCcw, Send, X } from "lucide-react"
import { useEffect } from "react"
import { formatNumber, useLang, useMessages } from "@/i18n"
import type { LogEntry } from "@/platform/recordings-schemas"
import { Button } from "@/ui/Button"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { Skeleton } from "@/ui/Skeleton"
import { recordingsMessages } from "./messages"
import { FailureLines, OutputText, StatusPill, WcatError } from "./parts"
import { useRecordings } from "./store"

/** wcat logs every attempt as its own row; the owner acts on where each step or place stands now. */
const latest = (entries: LogEntry[]) => {
  const last = new Map<string, LogEntry>()
  for (const e of entries) {
    const seen = last.get(e.what)
    if (!seen || e.attempt >= seen.attempt) last.set(e.what, e)
  }
  return [...last.values()]
}

/** One recording's run log for one rule: each step and each place, with what the owner can do about it. */
export function RecordingLog({ reference, rule }: { reference: string; rule: string }) {
  const m = useMessages(recordingsMessages)
  const log = useRecordings((s) => s.logs[reference])
  const failed = useRecordings((s) => s.failed)

  useEffect(() => {
    void useRecordings.getState().loadLog(reference)
  }, [reference])

  if (!log)
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-[2.2rem] w-full" label={m.loadingLog} />
        <Skeleton className="h-[2.2rem] w-full" />
      </div>
    )
  if ("error" in log)
    return (
      <ErrorNotice raw={log.error} inline>
        {m.logFailed}
      </ErrorNotice>
    )
  const entries = log.shown.rules.find((r) => r.rule === rule)?.log ?? []
  const steps = latest(entries.filter((e) => e.kind === "step"))
  const places = latest(entries.filter((e) => e.kind === "delivery"))
  const anyFailed = places.some((p) => p.status === "failed")
  const mine =
    failed && (failed.at.startsWith(`retry:${reference}:`) || entries.some((e) => failed.at === `decide:${e.id}`))
  return (
    <div className="flex flex-col gap-4">
      {mine && failed && <WcatError text={failed.text} />}
      <Part title={m.steps} entries={steps} reference={reference} />
      <Part title={m.places} entries={places} reference={reference} />
      {places.length === 0 && steps.length > 0 && <p className="text-[0.88rem] text-ink-soft">{m.noPlacesYet}</p>}
      {anyFailed && (
        <div>
          <RetryButton reference={reference} place={null} label={m.retryAll} />
        </div>
      )}
    </div>
  )
}

function Part({ title, entries, reference }: { title: string; entries: LogEntry[]; reference: string }) {
  if (entries.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-[0.85rem] font-medium text-ink-dim uppercase tracking-wide">{title}</h4>
      <ul className="flex flex-col gap-2">
        {entries.map((e) => (
          <Entry key={e.id} entry={e} reference={reference} />
        ))}
      </ul>
    </div>
  )
}

function Entry({ entry, reference }: { entry: LogEntry; reference: string }) {
  const m = useMessages(recordingsMessages)
  const lang = useLang()
  const delivery = entry.kind === "delivery"
  const detail = [
    entry.model && m.model(entry.model),
    entry.prompt_version && m.promptVersion(entry.prompt_version),
    entry.tokens ? m.tokens(formatNumber(entry.tokens, lang)) : null,
    entry.attempt > 1 ? m.attempt(entry.attempt) : null,
  ].filter(Boolean)
  const result = typeof entry.result === "string" ? entry.result : null
  return (
    <li className="flex flex-col gap-1.5 rounded-control border border-line px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="selectable min-w-0 flex-1 truncate font-mono text-[0.88rem]">{entry.what}</span>
        <StatusPill status={entry.status} />
      </div>
      {detail.length > 0 && <span className="text-[0.82rem] text-ink-dim">{detail.join(" · ")}</span>}
      {result && <span className="selectable break-all text-[0.85rem] text-ink-soft">{m.wroteTo(result)}</span>}
      {entry.error && <FailureLines failure={entry.error} />}
      {entry.status === "done" && !delivery && <OutputText output={entry.output} />}
      {entry.status === "proposed" && <Proposal entry={entry} reference={reference} />}
      {delivery && entry.status === "failed" && (
        <div>
          <RetryButton reference={reference} place={entry.what} label={m.retry} />
        </div>
      )}
      {delivery && entry.status === "outcome_unknown" && (
        <div className="flex flex-col gap-1.5">
          <p className="text-[0.88rem] text-warn">{m.lookFirst(entry.what)}</p>
          <div>
            <RetryButton reference={reference} place={entry.what} label={m.sendAgain} />
          </div>
        </div>
      )}
    </li>
  )
}

function Proposal({ entry, reference }: { entry: LogEntry; reference: string }) {
  const m = useMessages(recordingsMessages)
  const busy = useRecordings((s) => s.busy)
  const decide = (send: boolean) => void useRecordings.getState().decide(reference, entry.id, send)
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[0.88rem] text-ink-soft">{m.proposalNote}</p>
      <OutputText output={entry.output} />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="primary"
          icon={<Send className="size-4" aria-hidden />}
          busy={busy === `decide:${entry.id}`}
          disabled={busy !== null && busy !== `decide:${entry.id}`}
          onClick={() => decide(true)}
        >
          {m.confirm}
        </Button>
        <Button
          size="sm"
          icon={<X className="size-4" aria-hidden />}
          disabled={busy !== null}
          onClick={() => decide(false)}
        >
          {m.reject}
        </Button>
      </div>
    </div>
  )
}

function RetryButton({ reference, place, label }: { reference: string; place: string | null; label: string }) {
  const busy = useRecordings((s) => s.busy)
  const at = `retry:${reference}:${place ?? ""}`
  return (
    <Button
      size="sm"
      icon={<RotateCcw className="size-4" aria-hidden />}
      busy={busy === at}
      disabled={busy !== null && busy !== at}
      onClick={() => void useRecordings.getState().retry(reference, place)}
    >
      {label}
    </Button>
  )
}
