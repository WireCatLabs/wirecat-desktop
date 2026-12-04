import { Plus, X } from "lucide-react"
import { type ReactNode, useEffect, useId, useRef, useState } from "react"
import { findTool } from "@/domain/catalog"
import { dailyCap, formatUsd, type runOutcome } from "@/domain/mail-agent"
import { useLang, useMessages } from "@/i18n"
import type { BackgroundAgents } from "@/platform/background-agent-schemas"
import type { DigestItem, DigestSpec } from "@/platform/bindings"
import { costed, useAgentsLoaded } from "@/shared/BackgroundAgentChoice"
import { goSettingsAt } from "@/shared/go-ai-model"
import { RoutePicker } from "@/shared/RoutePicker"
import { ToolIcon } from "@/shared/ToolIcon"
import { ToolNeeded } from "@/shared/ToolNeeded"
import { useTools } from "@/shared/tools-store"
import { Button } from "@/ui/Button"
import { Checkbox, Radio } from "@/ui/Checkbox"
import { cx } from "@/ui/cx"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { useFieldError } from "@/ui/FieldError"
import { ToggleChip } from "@/ui/FilterBar"
import { FilterMenu, type FilterOption } from "@/ui/FilterMenu"
import type { LampTone } from "@/ui/Lamp"
import { LinkButton } from "@/ui/LinkButton"
import { NumberField } from "@/ui/NumberField"
import { SectionTitle } from "@/ui/SectionTitle"
import { AgentFields, draftAgent, needsConsent, refusalOf } from "./DigestAgent"
import { area, card } from "./editor-state"
import { bookMessages, SOURCES, type Source, WEEKDAYS } from "./messages-book"
import { scheduleMessages } from "./messages-schedule"
import { specOf, useDigestBook } from "./schedule-store"

const input =
  "h-8 rounded-pill border border-line-strong bg-app px-2 text-[0.9rem] text-ink aria-[invalid=true]:border-bad"
const MAX_TIMES = 6

export const TONE: Record<ReturnType<typeof runOutcome>, LampTone> = { ok: "ok", skipped: "warn", failed: "bad" }

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/

export type Problem = "title" | "time" | "day" | "consent"

/** After a click found a problem: moves the focus to the field that holds it, once the error is painted. */
export const focusProblem = (form: HTMLElement | null) =>
  requestAnimationFrame(() => form?.querySelector<HTMLElement>("[aria-invalid='true'], [data-problem]")?.focus())

/**
 * Why a draft cannot be saved yet, or null. A draft with no agent is written by the agent for background jobs; one
 * memo runs only with the owner's consent waits for his tick.
 */
export function problemOf(spec: DigestSpec, onDays: boolean, agents: BackgroundAgents | null): Problem | null {
  if (!spec.title.trim()) return "title"
  if (spec.times.length === 0 || spec.times.some((t) => !CLOCK.test(t))) return "time"
  if (onDays && spec.weekdays.length === 0) return "day"
  if (needsConsent(spec, agents)) return "consent"
  return null
}

/**
 * What the installed memo can be asked: digests by name (else one digest kept as a schedule), the agent's model,
 * Drive, Calendar and a CRM as sources, and an agent it runs only with the owner's consent.
 */
export type Can = { named: boolean; agent: boolean; moreSources: boolean; agentConsent: boolean }

/** An older memo keeps one digest at one time a day: what the update brings, and the update itself. */
export function OlderMemo() {
  const m = useMessages(bookMessages).form
  const version = useTools((s) => s.installs.memo?.[0]?.version ?? null)
  const need = findTool("memo")?.digests?.minVersion
  if (!need) return <p className="text-[0.88rem] text-ink-dim">{m.olderMemo}</p>
  return (
    <ToolNeeded inline gap={{ kind: "old", tool: "memo", version, need }}>
      <p className="text-[0.88rem] text-ink-dim">{m.olderMemo}</p>
    </ToolNeeded>
  )
}

/**
 * The settings of one digest as fields: title, times, days, sources, routes, instructions and caps. The caller holds
 * the draft and saves it; what an older memo cannot do is shown off, with the update it needs.
 */
export function DigestFields({
  spec,
  onChange,
  onDays,
  setOnDays,
  can,
  creating,
  shown = null,
  savedModel = false,
}: {
  spec: DigestSpec
  onChange: (spec: DigestSpec) => void
  /** "On days" is chosen; with no day picked the draft cannot be saved. */
  onDays: boolean
  setOnDays: (on: boolean) => void
  can: Can
  /** The brief and the schedule switch; an open digest has its own card and button for them. */
  creating: boolean
  /** The problem a click on Save or Create found; it is said at its field until the draft is fixed. */
  shown?: Problem | null
  /** memo holds a model for this digest now. */
  savedModel?: boolean
}) {
  const m = useMessages(bookMessages).form
  const b = useMessages(bookMessages)
  const s = useMessages(scheduleMessages)
  const lang = useLang()
  const agents = useAgentsLoaded()
  const ids = {
    title: useId(),
    times: useId(),
    brief: useId(),
    run: useId(),
    day: useId(),
    days: useId(),
    every: useId(),
    some: useId(),
  }
  const title = useFieldError(ids.title, {
    live: { problem: shown === "title" ? (l) => bookMessages[l].form.needTitle : null, early: true },
  })
  const time = useFieldError(ids.times, {
    live: { problem: shown === "time" ? (l) => bookMessages[l].form.needTime : null, early: true },
  })
  const installed = useTools((st) => st.installs)
  const set = (part: Partial<DigestSpec>) => onChange({ ...spec, ...part })
  const short = (day: string) =>
    new Intl.DateTimeFormat(lang, { weekday: "short" }).format(new Date(2026, 10, 9 + WEEKDAYS.indexOf(day as never)))

  return (
    <div className="flex flex-col gap-[1.1rem] text-[0.92rem]">
      {!can.named && <OlderMemo />}
      <Field label={m.title} htmlFor={ids.title}>
        <input
          id={ids.title}
          value={spec.title}
          disabled={!can.named}
          maxLength={80}
          {...title.field}
          onChange={(e) => set({ title: e.target.value })}
          className={cx(input, "h-9 w-full max-w-[28rem] text-[0.95rem]")}
        />
        {title.hint}
      </Field>

      <Field label={m.times} hint={m.timesHint} id={ids.times}>
        <ul aria-labelledby={ids.times} className="flex flex-wrap items-center gap-2">
          {spec.times.map((t, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two rows may hold the same time while it is typed
            <li key={i} className="flex items-center gap-1">
              <input
                type="time"
                aria-label={`${m.times} ${i + 1}`}
                value={t}
                aria-invalid={(time.error !== null && !CLOCK.test(t)) || undefined}
                aria-describedby={time.field["aria-describedby"]}
                onChange={(e) => set({ times: spec.times.map((x, j) => (j === i ? e.target.value : x)) })}
                className={input}
              />
              {spec.times.length > 1 && (
                <button
                  type="button"
                  aria-label={m.removeTime(t)}
                  onClick={() => set({ times: spec.times.filter((_, j) => j !== i) })}
                  className="cursor-pointer rounded p-1 text-ink-dim hover:bg-app-3 hover:text-ink"
                >
                  <X className="size-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
          <li>
            <Button
              size="sm"
              variant="ghost"
              disabled={!can.named || spec.times.length >= MAX_TIMES}
              onClick={() => set({ times: [...spec.times, spec.times.at(-1) === "18:00" ? "12:00" : "18:00"] })}
              icon={<Plus className="size-4" aria-hidden />}
            >
              {m.addTime}
            </Button>
          </li>
        </ul>
        {time.hint}
      </Field>

      <Field label={m.days} id={ids.days}>
        <div className="flex flex-col gap-2">
          <div role="radiogroup" aria-labelledby={ids.days} className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="flex items-center gap-2">
              <Radio
                id={ids.every}
                name={ids.days}
                checked={!onDays}
                onChange={() => {
                  setOnDays(false)
                  set({ weekdays: [] })
                }}
              />
              <label htmlFor={ids.every}>{m.everyDay}</label>
            </span>
            <span className="flex items-center gap-2">
              <Radio
                id={ids.some}
                name={ids.days}
                checked={onDays}
                disabled={!can.named}
                onChange={() => setOnDays(true)}
              />
              <label htmlFor={ids.some} className={cx(!can.named && "text-ink-dim")}>
                {m.onDays}
              </label>
            </span>
          </div>
          {onDays && (
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((d) => (
                <ToggleChip
                  key={d}
                  on={spec.weekdays.includes(d)}
                  onChange={(on) =>
                    set({ weekdays: on ? [...spec.weekdays, d] : spec.weekdays.filter((x) => x !== d) })
                  }
                >
                  <span className="first-letter:uppercase">{short(d)}</span>
                </ToggleChip>
              ))}
            </div>
          )}
          {onDays && spec.weekdays.length === 0 && (
            <p
              id={ids.day}
              role={shown === "day" ? "alert" : undefined}
              data-problem={shown === "day" || undefined}
              tabIndex={shown === "day" ? -1 : undefined}
              className={cx("text-[0.85rem]", shown === "day" ? "text-bad" : "text-warn-ink")}
            >
              {m.pickDay}
            </p>
          )}
        </div>
      </Field>

      <Field label={m.sources} hint={m.sourcesHint}>
        {can.named ? (
          <div className="flex">
            <FilterMenu
              label={m.sourceList}
              empty={m.allConnected}
              search
              options={sourceOptions(installed, spec.sources, b.sources, can.moreSources)}
              selected={spec.sources}
              onChange={(sources) => set({ sources })}
            />
          </div>
        ) : (
          <p className="text-ink-dim">{m.allConnected}</p>
        )}
      </Field>

      <RoutePicker routes={spec.routes} onChange={(routes) => set({ routes })} label={s.routes} hint={s.routesHint} />

      {creating && (
        <Field label={m.brief} hint={m.briefHint} htmlFor={ids.brief}>
          <textarea
            id={ids.brief}
            rows={5}
            value={spec.brief ?? ""}
            placeholder={m.briefPlaceholder}
            onChange={(e) => set({ brief: e.target.value || null })}
            className={area}
          />
        </Field>
      )}

      {can.agent && (
        <AgentFields
          spec={spec}
          set={set}
          creating={creating}
          consent={can.agentConsent}
          problem={shown === "consent"}
          saved={savedModel}
          field={({ children, ...props }) => <Field {...props}>{children}</Field>}
        />
      )}

      {costed(agents, draftAgent(spec, agents)) ? (
        <Field label={m.caps} hint={m.perDayHint}>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Usd
              label={m.perRun}
              value={spec.maxCostUsd ?? 0}
              min={0.01}
              onChange={(maxCostUsd) => set({ maxCostUsd })}
            />
            <Usd
              label={m.perDay}
              value={spec.maxCostPerDayUsd ?? 0}
              min={0}
              onChange={(maxCostPerDayUsd) => set({ maxCostPerDayUsd })}
            />
          </div>
        </Field>
      ) : (
        <Field label={m.caps}>
          <p className="max-w-[36rem] text-[0.88rem] text-ink-dim">{m.capsUnknown}</p>
        </Field>
      )}

      {creating && (
        <div className="flex items-center gap-2">
          <Checkbox id={ids.run} checked={spec.scheduled} onChange={(scheduled) => set({ scheduled })} />
          <label htmlFor={ids.run} className="font-medium text-ink">
            {m.schedule}
          </label>
        </div>
      )}
    </div>
  )
}

function Field(props: { label: string; hint?: string; htmlFor?: string; id?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      {props.htmlFor ? (
        <label htmlFor={props.htmlFor} className="font-medium text-ink">
          {props.label}
        </label>
      ) : (
        <p id={props.id} className="font-medium text-ink">
          {props.label}
        </p>
      )}
      {props.hint && <p className="text-[0.85rem] text-ink-dim">{props.hint}</p>}
      {props.children}
    </div>
  )
}

function Usd(props: { label: string; value: number; min: number; onChange: (v: number) => void }) {
  const id = useId()
  return (
    <span className="flex items-center gap-2">
      <label htmlFor={id} className="text-ink-soft">
        {props.label}
      </label>
      <NumberField
        id={id}
        prefix="$"
        min={props.min}
        max={50}
        step={0.1}
        value={props.value}
        onChange={props.onChange}
        className="w-[7.5rem]"
      />
    </span>
  )
}

/** The tools that feed each source memo's digest reads (cli-memo `DIGEST_SOURCES`). */
const FEEDS: Record<Source, readonly string[]> = {
  telegram: ["tg"],
  max: ["max"],
  whatsapp: ["wa"],
  mail: ["email"],
  meetings: ["zm"],
  tasks: ["memo"],
  drive: ["drive"],
  calendar: ["gcal"],
  crm: ["bitrix"],
}

/** Read from `digests.moreSources.minVersion` on. */
const MORE_SOURCES: ReadonlySet<Source> = new Set(["drive", "calendar", "crm"])

/**
 * The sources whose tools are installed and this memo reads, and any already picked, so a saved choice never vanishes
 * from the list.
 */
export function sourceOptions(
  installs: Readonly<Record<string, readonly unknown[] | undefined>>,
  picked: readonly string[],
  names: Readonly<Record<Source, string>>,
  more: boolean,
): FilterOption[] {
  const offered = (src: Source) => src === "tasks" || FEEDS[src].some((t) => (installs[t]?.length ?? 0) > 0)
  return SOURCES.filter((src) => picked.includes(src) || ((more || !MORE_SOURCES.has(src)) && offered(src))).map(
    (src) => {
      const tools = FEEDS[src].map((t) => findTool(t)?.name ?? t)
      return {
        value: src,
        label: names[src],
        terms: tools.join(" "),
        icon: <ToolIcon id={FEEDS[src][0] ?? "memo"} className="size-4 text-ink-soft" />,
      }
    },
  )
}

/** Digests are written by Claude Code; without it nothing can run, and Agents installs it. */
export function NoHarness() {
  const m = useMessages(bookMessages).form
  return (
    <p className="text-[0.92rem] text-warn-ink">
      {m.noHarness} <LinkButton onClick={() => goSettingsAt("background-agent")}>{m.toAgents}</LinkButton>
    </p>
  )
}

/** One digest's settings, saved with `digest edit` (or the schedule an older memo keeps). */
export function ScheduleCard({
  item,
  title,
  can,
  harness,
}: {
  item: DigestItem
  title: string
  can: Can
  harness: boolean
}) {
  const m = useMessages(bookMessages)
  const lang = useLang()
  const titleId = useId()
  const { busy, failed, remembered, save } = useDigestBook()
  const agents = useAgentsLoaded()
  const start = specOf(item, title, remembered, agents)
  const [draft, setDraft] = useState(start)
  const [savedOnce, setSavedOnce] = useState(false)
  const key = JSON.stringify(start)
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new answer from memo resets the draft, nothing else
  useEffect(() => setDraft(start), [key])
  const [onDays, setOnDays] = useState(start.weekdays.length > 0)
  // biome-ignore lint/correctness/useExhaustiveDependencies: as the draft, from memo's answer only
  useEffect(() => setOnDays(start.weekdays.length > 0), [key])
  const problem = problemOf(draft, onDays, agents)
  const [tried, setTried] = useState(false)
  const form = useRef<HTMLDivElement>(null)
  const dirty = JSON.stringify(draft) !== key
  const saveId = useId()
  const unchanged = useFieldError(saveId, {
    live: { problem: dirty ? null : (l) => bookMessages[l].form.nothingToSave },
  })
  const working = busy[item.name] === "save"
  const cap = dailyCap(item.maxCostPerDayUsd)
  const paid = costed(agents, item.agent ?? "claude")

  return (
    <section aria-labelledby={titleId} className={card}>
      <SectionTitle id={titleId}>{m.one.settings}</SectionTitle>
      {item.spentTodayUsd !== null && paid && (
        <p className="text-[0.88rem] text-ink-soft tabular-nums">
          {m.one.spentToday(formatUsd(item.spentTodayUsd, lang), cap === null ? null : formatUsd(cap, lang))}
        </p>
      )}
      {!harness && <NoHarness />}
      <div ref={form}>
        <DigestFields
          key={item.name}
          spec={draft}
          onChange={setDraft}
          onDays={onDays}
          setOnDays={setOnDays}
          can={can}
          creating={false}
          shown={tried ? problem : null}
          savedModel={start.model !== null}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 border-line border-t pt-3">
        {savedOnce && !dirty && !working && (
          <span className="text-[0.88rem] text-ink-dim" aria-live="polite">
            {m.form.saved}
          </span>
        )}
        <span className="flex-1" />
        <Button
          variant="ghost"
          size="sm"
          disabled={!dirty || working}
          onClick={() => {
            setDraft(start)
            setOnDays(start.weekdays.length > 0)
          }}
        >
          {m.form.cancel}
        </Button>
        <Button
          id={saveId}
          variant="primary"
          size="sm"
          disabled={working || !harness}
          onClick={async () => {
            if (!dirty) return unchanged.fail()
            if (problem) {
              setTried(true)
              focusProblem(form.current)
              return
            }
            setSavedOnce(await save(draft, false))
          }}
        >
          {working ? m.form.saving : m.form.save}
        </Button>
      </div>
      {unchanged.hint}
      {failed?.name === item.name && failed.what === "save" && (
        <ErrorNotice raw={refusalOf(failed.message, m.form) ? null : failed.message} inline>
          {refusalOf(failed.message, m.form) ?? m.form.failedSave}
        </ErrorNotice>
      )}
    </section>
  )
}
