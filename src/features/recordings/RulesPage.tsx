import { FlaskConical, Pencil, Plus, Trash2 } from "lucide-react"
import { useEffect, useId, useState } from "react"
import { formatDate, formatNumber, useLang, useMessages } from "@/i18n"
import type { Rule } from "@/platform/recordings-schemas"
import { Page, PageHeader } from "@/shared/Page"
import { WcatError } from "@/shared/WcatError"
import { Button } from "@/ui/Button"
import { Dialog } from "@/ui/Dialog"
import { EmptyState } from "@/ui/EmptyState"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { Skeleton } from "@/ui/Skeleton"
import { Switch } from "@/ui/Switch"
import { DAILY_TOKENS } from "./draft"
import { Gate } from "./Gate"
import { recordingsMessages } from "./messages"
import { RuleEditor } from "./RuleEditor"
import { RuleTest } from "./RuleTest"
import { useRecordings, useRunner } from "./store"

/** Recordings, Rules: the background switch and the rules that pick recordings, process them and send the results. */
export function RulesPage() {
  const m = useMessages(recordingsMessages)
  const [editing, setEditing] = useState<{ rule: string | null } | null>(null)
  const [testing, setTesting] = useState<string | null>(null)
  return (
    <Page>
      <PageHeader
        title={m.title}
        section="recording-rules"
        intro={m.rulesIntro}
        actions={
          <Button
            size="sm"
            variant="primary"
            icon={<Plus className="size-4" aria-hidden />}
            onClick={() => setEditing({ rule: null })}
          >
            {m.newRule}
          </Button>
        }
      />
      <Gate
        skeleton={
          <>
            <Skeleton className="h-[6.45rem] w-full" label={m.looking} />
            <RulesSkeleton />
          </>
        }
      >
        <RunnerCard />
        <Rules onEdit={(rule) => setEditing({ rule })} onTest={setTesting} />
      </Gate>
      <RuleEditor
        open={editing !== null}
        rule={editing?.rule ?? null}
        onClose={() => setEditing(null)}
        onTest={(rule) => {
          setEditing(null)
          setTesting(rule)
        }}
      />
      <RuleTest rule={testing} onClose={() => setTesting(null)} />
    </Page>
  )
}

/** The switch that runs every enabled rule every 15 minutes, off until the owner turns it on (NEED-2982). */
function RunnerCard() {
  const m = useMessages(recordingsMessages)
  const lang = useLang()
  const runner = useRunner()
  const busy = useRecordings((s) => s.busy)
  const failed = useRecordings((s) => s.failed)
  const switchId = useId()
  const stateId = useId()
  if (!runner) return null
  const last = runner.last_run_at
    ? formatDate(runner.last_run_at, { dateStyle: "medium", timeStyle: "short" }, lang)
    : null
  return (
    <section aria-label={m.runner} className="flex flex-col gap-3 rounded-control border border-line px-4 py-3">
      <div className="flex items-center gap-3">
        <Switch
          id={switchId}
          checked={runner.on}
          disabled={busy !== null}
          onChange={(on) => void useRecordings.getState().switchRunner(on)}
          aria-describedby={stateId}
        />
        <span className="flex flex-col">
          <label htmlFor={switchId} className="cursor-pointer font-medium">
            {m.runner}
          </label>
          <span id={stateId} className="text-[0.88rem] text-ink-soft" aria-live="polite">
            {runner.on ? m.runnerOn(runner.every_minutes ?? 15) : m.runnerOff}
            {last && ` ${m.lastRun(last, runner.last_exit_code === 0 || runner.last_exit_code === null)}`}
          </span>
        </span>
      </div>
      {failed?.at === "switch" && <WcatError text={failed.text} />}
      {runner.rules.length > 0 && (
        <ul className="flex flex-col gap-1 text-[0.88rem]">
          {runner.rules.map((r) => (
            <li key={r.rule} className="flex flex-col">
              <span>
                <span className="font-medium">{r.rule}</span>
                <span className="text-ink-soft">
                  {" · "}
                  {m.waiting(r.waiting)} ·{" "}
                  {m.today(formatNumber(r.tokens_today, lang), formatNumber(r.tokens_per_day ?? DAILY_TOKENS, lang))}
                </span>
              </span>
              {r.problem && <span className="selectable whitespace-pre-line text-warn">{r.problem}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Cards at the height of a rule's card: its name line and four lines of what it does. */
function RulesSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-[9.7rem] w-full" />
      <Skeleton className="h-[9.7rem] w-full" />
    </div>
  )
}

function Rules({ onEdit, onTest }: { onEdit: (rule: string) => void; onTest: (rule: string) => void }) {
  const m = useMessages(recordingsMessages)
  const rules = useRecordings((s) => s.rules)
  const error = useRecordings((s) => s.rulesError)
  const [deleting, setDeleting] = useState<string | null>(null)

  useEffect(() => {
    void useRecordings.getState().loadRules()
  }, [])

  if (error)
    return (
      <ErrorNotice
        raw={error}
        inline
        action={
          <Button size="sm" onClick={() => void useRecordings.getState().loadRules()}>
            {m.readAgain}
          </Button>
        }
      >
        {m.rulesFailed}
      </ErrorNotice>
    )
  if (rules === null) return <RulesSkeleton />
  return (
    <section aria-label={m.rules} className="flex flex-col gap-2">
      {rules.length === 0 ? (
        <EmptyState title={m.noRules}>{m.noRulesHint}</EmptyState>
      ) : (
        <ul className="flex flex-col gap-2">
          {rules.map((r) => (
            <RuleCard key={r.id} rule={r} onEdit={onEdit} onTest={onTest} onDelete={setDeleting} />
          ))}
        </ul>
      )}
      <DeleteRule rule={deleting} onClose={() => setDeleting(null)} />
    </section>
  )
}

function RuleCard({
  rule,
  onEdit,
  onTest,
  onDelete,
}: {
  rule: Rule
  onEdit: (r: string) => void
  onTest: (r: string) => void
  onDelete: (r: string) => void
}) {
  const m = useMessages(recordingsMessages)
  const lang = useLang()
  const busy = useRecordings((s) => s.busy)
  const failed = useRecordings((s) => s.failed)
  const lines = [
    [m.sources, rule.sources.join(", ") || m.none],
    [m.stepsTitle, rule.steps.join(", ") || m.none],
    [m.sendTo, rule.deliver.map((d) => m.placeNames[d as keyof typeof m.placeNames] ?? d).join(", ") || m.none],
    [m.dailyLimit, formatNumber(rule.limits.tokens_per_day ?? DAILY_TOKENS, lang)],
  ] as const
  return (
    <li className="flex flex-col gap-2 rounded-control border border-line px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <Switch
          checked={rule.enabled}
          disabled={busy !== null}
          onChange={(on) => void useRecordings.getState().enable(rule.name, on)}
          aria-label={m.ruleSwitch(rule.name)}
        />
        <span className="min-w-0 flex-1 truncate font-medium">{rule.name}</span>
        <Button size="sm" icon={<FlaskConical className="size-4" aria-hidden />} onClick={() => onTest(rule.name)}>
          {m.testRule}
        </Button>
        <Button size="sm" icon={<Pencil className="size-4" aria-hidden />} onClick={() => onEdit(rule.name)}>
          {m.edit}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label={m.deleteRule(rule.name)}
          icon={<Trash2 className="size-4" aria-hidden />}
          onClick={() => onDelete(rule.name)}
        />
      </div>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-0.5 text-[0.88rem]">
        {lines.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-dim">{k}</dt>
            <dd className="selectable text-ink-soft">{v}</dd>
          </div>
        ))}
      </dl>
      {failed?.at === `enable:${rule.name}` && <WcatError text={failed.text} />}
    </li>
  )
}

function DeleteRule({ rule, onClose }: { rule: string | null; onClose: () => void }) {
  const m = useMessages(recordingsMessages)
  const busy = useRecordings((s) => s.busy)
  const failed = useRecordings((s) => s.failed)
  const remove = async () => {
    if (rule && (await useRecordings.getState().remove(rule))) onClose()
  }
  return (
    <Dialog
      open={rule !== null}
      title={m.deleteTitle(rule ?? "")}
      onClose={onClose}
      actions={
        <>
          <Button size="sm" onClick={onClose}>
            {m.cancel}
          </Button>
          <Button
            size="sm"
            variant="danger"
            busy={busy === `delete:${rule}`}
            disabled={busy !== null && busy !== `delete:${rule}`}
            onClick={() => void remove()}
          >
            {m.delete}
          </Button>
        </>
      }
    >
      <p className="text-[0.95rem]">{m.deleteBody}</p>
      {rule && failed?.at === `delete:${rule}` && <WcatError text={failed.text} />}
    </Dialog>
  )
}
