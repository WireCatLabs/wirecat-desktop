import { useEffect, useState } from "react"
import { type CatalogTool, syncSchedules } from "@/domain/catalog"
import { type AdviceKind, advice } from "@/domain/sync"
import { useLang, useMessages } from "@/i18n"
import { ago } from "@/i18n/ago"
import type { ScheduleRun } from "@/platform/bindings"
import { errorText } from "@/shared/errors"
import { useMachineSetup } from "@/shared/machine-setup-store"
import { scheduleEditorMessages } from "@/shared/messages-schedule-editor"
import { ScheduleEditor } from "@/shared/ScheduleEditor"
import { signedInSince, useSignIn } from "@/shared/signin-store"
import { Button } from "@/ui/Button"
import { Lamp } from "@/ui/Lamp"
import { Skeleton } from "@/ui/Skeleton"
import { useBox } from "./box-store"
import { syncMessages } from "./messages-sync"
import { type SyncScheduleText, syncScheduleMessages } from "./messages-sync-schedule"
import { SignInLost } from "./SignInLost"
import { syncKey, useSync } from "./sync-store"

/** The schedule is read again this often while the row shows, so a later timed run clears an old failure. */
const SCHEDULE_READ_EVERY_MS = 2 * 60_000

/**
 * The run's failure as the sync's own words. cli-core keeps it as `<code> (<reason id>)`, an older tool as the code
 * alone; neither is for reading.
 */
function scheduleFailure(reason: string | null): AdviceKind {
  const [, code = reason, id = reason] = /^([a-z_]+) \(([a-z0-9.-]+)\)$/.exec(reason ?? "") ?? []
  return advice({ message: "", code, reason: id, run: null }).kind
}

function lastWords(last: ScheduleRun | null, kind: AdviceKind | null, m: SyncScheduleText, why: string | null): string {
  if (!last) return m.noRunYet
  if (last.exitCode === 0 || !kind) return m.lastOk(ago(last.at))
  return m.lastFailed(ago(last.at), why)
}

const timing = (
  on: { when: string; every: string | null; daily: string | null },
  m: SyncScheduleText,
  duration: (every: string) => string,
) => (on.every ? m.on(duration(on.every)) : on.daily ? m.daily(on.daily) : m.onWhen(on.when))

// min-h: the line keeps a button's height when the read failed and only words are left.
const SCHEDULE_LINE = "flex min-h-8 flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.875rem] text-ink-dim"

/** The schedule line while it is read: as tall as the line with its button. */
export function ScheduleLoading() {
  return (
    <div className="flex flex-col gap-1">
      <p className={SCHEDULE_LINE}>
        <Skeleton className="h-8 w-44" />
      </p>
    </div>
  )
}

/**
 * An account's sync on a timer: the tool's own `schedule command`, which writes the timer. One line says whether it
 * runs and how its latest run went; Change opens the interval and Turn off under it, without leaving the row.
 */
export function SyncSchedule({ tool, profile }: { tool: CatalogTool; profile: string }) {
  const m = useMessages(syncScheduleMessages)
  const why = useMessages(syncMessages).sync.advice
  const duration = useMessages(scheduleEditorMessages).duration
  const lang = useLang()
  const key = syncKey(tool.id, profile)
  const schedule = useSync((s) => s.schedules[key])
  const run = useSync((s) => s.runs[key])
  const signedInAt = useSignIn((s) => s.signedInAt)
  const box = useBox((s) => s.host)
  // While the box's keyring is locked its tools cannot read a sign-in, so a failed timed run says nothing about one.
  const boxLocked = useBox((s) => s.host !== null && s.status?.keyring === "locked")
  const [open, setOpen] = useState(false)
  const [every, setEvery] = useState(tool.sync?.schedule?.every ?? "")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const read = () => void useSync.getState().loadSchedule(tool.id, profile)
    read()
    const timer = setInterval(read, SCHEDULE_READ_EVERY_MS)
    return () => clearInterval(timer)
  }, [tool.id, profile])

  if (!syncSchedules(tool)) return null
  if (schedule === undefined) return <ScheduleLoading />
  const choices = tool.sync?.schedule?.choices ?? []
  const on = schedule?.state === "on" ? schedule : null
  const last = on?.last ?? null
  const failing = last && last.exitCode !== 0 ? last : null
  const kind = failing ? (boxLocked ? "keyring" : scheduleFailure(failing.reason)) : null
  const because = kind === null || kind === "failed" ? null : box && kind === "keyring" ? m.lockedOnBox : why[kind]
  const lost =
    failing &&
    kind === "signedOut" &&
    !signedInSince({ signedInAt }, tool.id, profile, Date.parse(failing.at)) &&
    !(run?.phase === "failed" && run.failure && advice(run.failure).kind === "signedOut")

  const change = (next: string | null) => {
    setSaving(true)
    setError(null)
    useSync
      .getState()
      .setSchedule(tool.id, profile, next)
      .then(
        () => {
          // The first-run choices are this computer's; a schedule on the box is not one of them.
          if (!box) useMachineSetup.getState().byHand(tool.id, profile, next !== null)
          setSaving(false)
          setOpen(false)
        },
        (e) => {
          setSaving(false)
          setError(errorText(e))
        },
      )
  }
  const openPanel = () => {
    setEvery(on?.every ?? tool.sync?.schedule?.every ?? choices[0] ?? "")
    setError(null)
    setOpen(true)
  }

  return (
    <section aria-label={m.region(`${tool.name} ${profile}`)} className="flex flex-col gap-1">
      <p className={SCHEDULE_LINE}>
        {schedule === null ? (
          <span>{m.readFailed}</span>
        ) : on ? (
          <span className="flex min-w-0 items-center gap-2">
            <Lamp tone={failing ? "bad" : last ? "ok" : "idle"} size="sm" />
            <span>
              {timing(on, m, duration)} · {lastWords(last, kind, m, because)}
            </span>
          </span>
        ) : null}
        {!open && schedule !== null && (
          <Button size="sm" variant="secondary" onClick={openPanel}>
            {on ? m.change : m.setUp}
          </Button>
        )}
      </p>
      {lost && <SignInLost tool={tool} profile={profile} inline />}
      {failing?.failingSince && (
        <p className="text-[0.875rem] text-bad">
          {m.failingSince(
            new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(
              Date.parse(failing.failingSince),
            ),
            failing.failures,
          )}
        </p>
      )}
      <ScheduleEditor
        open={open}
        on={on !== null}
        choices={choices}
        every={every}
        onEvery={setEvery}
        saving={saving}
        error={error}
        onSave={() => change(every)}
        onOff={() => change(null)}
        onCancel={() => setOpen(false)}
        hint={box ? m.hintBox(tool.name, box) : m.hint(tool.name)}
      />
    </section>
  )
}
