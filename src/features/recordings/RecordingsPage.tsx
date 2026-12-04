import { TriangleAlert } from "lucide-react"
import { useEffect, useState } from "react"
import { formatDate, formatNumber, useLang, useMessages } from "@/i18n"
import type { RecordingRun } from "@/platform/recordings-schemas"
import { Page, PageHeader } from "@/shared/Page"
import { Collapse } from "@/ui/Collapse"
import { EmptyState } from "@/ui/EmptyState"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { ExpandChevron } from "@/ui/ExpandChevron"
import { Pager } from "@/ui/Pager"
import { RefreshButton } from "@/ui/RefreshButton"
import { Skeleton } from "@/ui/Skeleton"
import { Gate } from "./Gate"
import { recordingsMessages } from "./messages"
import { StatusPill } from "./parts"
import { RecordingLog } from "./RecordingLog"
import { useRecordings, useRunner } from "./store"

/** Recordings: what the owner's rules made of each recorded call or meeting, and what waits for them. */
export function RecordingsPage() {
  const m = useMessages(recordingsMessages)
  const [reading, setReading] = useState(false)
  const refresh = async () => {
    setReading(true)
    const s = useRecordings.getState()
    await Promise.all([s.load(), s.loadRuns()])
    setReading(false)
  }
  return (
    <Page>
      <PageHeader
        title={m.title}
        section="recordings"
        intro={m.intro}
        actions={
          <RefreshButton busy={reading} onClick={() => void refresh()} label={m.readAgain} busyLabel={m.reading} />
        }
      />
      <Gate skeleton={<RunsSkeleton />}>
        <Problems />
        <Runs />
      </Gate>
    </Page>
  )
}

/** A rule the runner cannot go on with: wcat's own words, with the fix. */
function Problems() {
  const m = useMessages(recordingsMessages)
  const runner = useRunner()
  const stuck = runner?.rules.filter((r) => r.problem) ?? []
  if (stuck.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      {stuck.map((r) => (
        <ErrorNotice key={r.rule} inline tone="warn">
          <span className="font-medium">{m.ruleStopped(r.rule, r.waiting)}</span>{" "}
          <span className="selectable whitespace-pre-line">{r.problem}</span>
        </ErrorNotice>
      ))}
    </div>
  )
}

/** Rows at the height of a recording's row: title, details and steps. */
function RunsSkeleton() {
  const m = useMessages(recordingsMessages)
  return (
    <div className="flex flex-col gap-2">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-[5.4rem] w-full" label={i === 0 ? m.looking : undefined} />
      ))}
    </div>
  )
}

function Runs() {
  const m = useMessages(recordingsMessages)
  const runs = useRecordings((s) => s.runs)
  const error = useRecordings((s) => s.runsError)
  const page = useRecordings((s) => s.page)
  const hasMore = useRecordings((s) => s.hasMore)
  const reading = useRecordings((s) => s.runsReading)
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    void useRecordings.getState().loadRuns(1)
  }, [])

  const failure = error && (
    <ErrorNotice raw={error} inline>
      {m.listFailed}
    </ErrorNotice>
  )
  // A failed read again keeps the rows it had, and an edit open in one of them.
  if (runs === null) return failure || <RunsSkeleton />
  if (runs.length === 0 && page === 1 && !error) return <EmptyState title={m.noRuns}>{m.noRunsHint}</EmptyState>
  const key = (r: RecordingRun) => `${r.ref}|${r.rule}`
  return (
    <section aria-label={m.listLabel} className="flex flex-col gap-2">
      {failure}
      {runs.length === 0 && <p className="text-[0.9rem] text-ink-soft">{m.pageEmpty}</p>}
      <ul className="flex flex-col gap-2">
        {runs.map((r) => (
          <RunRow
            key={key(r)}
            run={r}
            open={open === key(r)}
            onToggle={() => setOpen(open === key(r) ? null : key(r))}
          />
        ))}
      </ul>
      {(hasMore || page > 1) && (
        <Pager
          page={page}
          hasMore={hasMore}
          busy={reading}
          label={m.listLabel}
          onPage={(p) => {
            setOpen(null)
            void useRecordings.getState().loadRuns(p)
          }}
        />
      )}
    </section>
  )
}

function RunRow({ run, open, onToggle }: { run: RecordingRun; open: boolean; onToggle: () => void }) {
  const m = useMessages(recordingsMessages)
  const lang = useLang()
  const panel = `run-${run.ref}-${run.rule}`.replace(/[^\w-]/g, "-")
  const steps = Object.entries(run.steps)
  return (
    <li className="rounded-control border border-line">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panel}
        onClick={onToggle}
        className="flex w-full items-start gap-3 px-3 py-[0.6rem] text-left hover:bg-app-2"
      >
        <ExpandChevron open={open} className="mt-[0.2rem]" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate font-medium">{run.title ?? run.ref}</span>
          <span className="text-[0.85rem] text-ink-soft">
            {[
              run.provider,
              run.started_at && formatDate(run.started_at, { dateStyle: "medium", timeStyle: "short" }, lang),
              m.byRule(run.rule),
              run.tokens ? m.tokens(formatNumber(run.tokens, lang)) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {steps.length > 0 && (
            <span className="text-[0.82rem] text-ink-dim">
              {steps.map(([id, s]) => `${id}: ${m.statuses[s as keyof typeof m.statuses] ?? s}`).join(" · ")}
            </span>
          )}
          {run.problem && (
            <span className="flex items-start gap-1 text-[0.85rem] text-ink-soft">
              <TriangleAlert className="mt-[0.15rem] size-3.5 shrink-0 text-warn" aria-hidden />
              <span className="selectable">{run.problem}</span>
            </span>
          )}
        </span>
        <StatusPill status={run.status} />
      </button>
      <Collapse open={open} id={panel}>
        {open && (
          <div className="border-line border-t px-3 py-3">
            <RecordingLog reference={run.ref} rule={run.rule} />
          </div>
        )}
      </Collapse>
    </li>
  )
}
