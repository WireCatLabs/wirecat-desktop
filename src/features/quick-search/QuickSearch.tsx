import {
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  CircleDot,
  ExternalLink,
  File,
  FileText,
  Handshake,
  type LucideIcon,
  Mail,
  MessageCircle,
  Receipt,
  Search,
  StickyNote,
  User,
  Video,
} from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import { findTool } from "@/domain/catalog"
import { type QuickGroup, type QuickHit, type QuickRow, queryState } from "@/domain/quick-search"
import { formatWhen } from "@/domain/runs"
import { useLang, useMessages } from "@/i18n"
import { errorText } from "@/shared/errors"
import { ToolIcon } from "@/shared/ToolIcon"
import { Button } from "@/ui/Button"
import { CopyRef } from "@/ui/CopyRef"
import { cx } from "@/ui/cx"
import { Dialog } from "@/ui/Dialog"
import { Disclosure } from "@/ui/Disclosure"
import { fieldFocus } from "@/ui/field"
import { Pill } from "@/ui/Pill"
import { quickSearchMessages } from "./messages"
import { openHit } from "./open"
import { useQuickSearch, viewOf } from "./store"

const ICONS: Record<string, LucideIcon> = {
  person: User,
  message: MessageCircle,
  mail: Mail,
  note: StickyNote,
  document: FileText,
  event: CalendarDays,
  meeting: Video,
  deal: Handshake,
  lead: Handshake,
  issue: CircleDot,
  project: CircleDot,
  issue_comment: CircleDot,
  invoice: Receipt,
  payment: Receipt,
  order: Receipt,
  contract: Receipt,
  subscription: Receipt,
}

const iconOf = (kind: string) => ICONS[kind] ?? File

/**
 * Spotlight-like search over everything wcat stores: one field, hits in groups by kind as the owner types, Enter opens
 * the source.
 */
export function QuickSearch() {
  const m = useMessages(quickSearchMessages)
  const s = useQuickSearch()
  const listId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [openError, setOpenError] = useState<string | null>(null)
  const { groups, rows } = viewOf(s)
  const activeIndex = rows.findIndex((r) => r.key === s.active)
  const activeRow = rows[activeIndex] ?? null
  const active = activeRow?.kind === "hit" ? activeRow.hit : null
  const state = queryState(s.query)
  const optionId = (i: number) => `${listId}-${i}`

  useEffect(() => {
    if (!s.open) return
    setOpenError(null)
    input.current?.select()
  }, [s.open])

  useEffect(() => {
    if (activeIndex >= 0) document.getElementById(`${listId}-${activeIndex}`)?.scrollIntoView?.({ block: "nearest" })
  }, [listId, activeIndex])

  const go = async (hit: QuickHit | null) => {
    if (!hit) return
    setOpenError(null)
    if (hit.way === "note") {
      void s.read(hit)
      return
    }
    try {
      if (await openHit(hit)) s.close()
    } catch (e) {
      setOpenError(errorText(e))
    }
  }

  const choose = (row: QuickRow | null) => {
    if (!row) s.searchNow()
    else if (row.kind === "more") s.expand(row.group)
    else void go(row.hit)
  }

  const peopleOnly = rows.length > 0 && rows.every((r) => r.kind === "hit" && r.hit.kind === "person")
  const allAsked = s.asked !== null && s.answer?.kind === "hits"
  const status =
    state === "empty"
      ? m.start
      : rows.length > 0
        ? null
        : state === "short"
          ? s.peopleAsked === null
            ? m.searching
            : m.short
          : s.error
            ? m.failed
            : s.answer?.kind === "old"
              ? m.old
              : s.answer?.kind === "failed"
                ? s.answer.message
                : allAsked && s.full && s.asked !== null
                  ? m.none(s.asked)
                  : m.searching
  const hint =
    state === "short" && peopleOnly
      ? m.short
      : state === "ready" && rows.length > 0 && !s.full && !s.error
        ? m.byMeaning
        : null

  return (
    <Dialog
      open={s.open}
      title={m.title}
      onClose={s.close}
      canClose={() => {
        if (!s.reading) return true
        s.stopReading()
        return false
      }}
      wide="xl"
    >
      <div className="flex flex-col gap-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-[0.9rem] size-[1.1rem] -translate-y-1/2 text-ink-dim"
            aria-hidden
          />
          <input
            ref={input}
            data-autofocus
            data-quick-search
            type="text"
            role="combobox"
            aria-label={m.field}
            aria-expanded={rows.length > 0}
            aria-controls={listId}
            aria-activedescendant={activeIndex >= 0 && !s.reading ? optionId(activeIndex) : undefined}
            aria-busy={s.loading}
            autoComplete="off"
            spellCheck={false}
            placeholder={m.placeholder}
            value={s.query}
            onChange={(e) => s.type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault()
                if (!s.reading) s.move(e.key === "ArrowDown" ? 1 : -1)
              } else if (e.key === "Escape") {
                e.preventDefault()
                if (s.reading) s.stopReading()
                else s.close()
              } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault()
                // From the store, not this render: keys pressed faster than a render still act on the row they reached.
                const now = useQuickSearch.getState()
                if (!now.reading) choose(viewOf(now).rows.find((r) => r.key === now.active) ?? null)
              }
            }}
            className={`selectable h-[3rem] w-full rounded-control border border-line-strong bg-app pr-4 pl-[2.6rem] text-[1.05rem] text-ink placeholder:text-ink-dim ${fieldFocus}`}
          />
        </div>

        {s.reading ? (
          <NoteReader />
        ) : (
          <div className="grid h-[min(26rem,55vh)] grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
            <div className="min-h-0 overflow-y-auto rounded-rack border border-line">
              {status ? (
                <p role="status" className="reveal px-4 py-3 text-[0.95rem] text-ink-soft">
                  {status}
                </p>
              ) : (
                <div
                  id={listId}
                  role="listbox"
                  aria-label={m.results}
                  onMouseDown={(e) => e.preventDefault()}
                  className={cx(s.loading && s.asked !== s.query.trim() && "opacity-70")}
                >
                  {groups.map((group) => (
                    <GroupRows
                      key={group.group}
                      group={group}
                      listId={listId}
                      first={rows.indexOf(group.rows[0] as QuickRow)}
                      active={s.active}
                      onHover={s.pick}
                      onChoose={choose}
                    />
                  ))}
                </div>
              )}
            </div>
            <Detail hit={status ? null : active} onOpen={() => void go(active)} />
          </div>
        )}

        <div className="flex min-h-[1.4rem] items-center justify-between gap-3 text-[0.85rem] text-ink-dim">
          <span className="truncate">{hint ?? m.keys}</span>
          {(openError || s.error) && (
            <span role="alert" className="reveal truncate text-bad" title={openError ?? s.error ?? undefined}>
              {openError ? m.openFailed : s.error}
            </span>
          )}
        </div>
      </div>
    </Dialog>
  )
}

function GroupRows(props: {
  group: QuickGroup
  listId: string
  first: number
  active: string | null
  onHover: (key: string) => void
  onChoose: (row: QuickRow) => void
}) {
  const { group, listId, first, active, onHover, onChoose } = props
  const m = useMessages(quickSearchMessages)
  const heading = `${listId}-g-${group.group}`
  return (
    // biome-ignore lint/a11y/useSemanticElements: options grouped inside a listbox; a fieldset holds form fields
    <div role="group" aria-labelledby={heading} className="border-line border-b last:border-b-0">
      <div
        id={heading}
        className="sticky top-0 z-[1] bg-app-2 px-3 py-[0.3rem] font-medium text-[0.78rem] text-ink-dim uppercase tracking-wide"
      >
        {m.groups[group.group]}
      </div>
      {group.rows.map((row, i) => {
        const id = `${listId}-${first + i}`
        const selected = row.key === active
        return row.kind === "more" ? (
          <div
            key={row.key}
            id={id}
            role="option"
            tabIndex={-1}
            aria-selected={selected}
            onMouseMove={() => onHover(row.key)}
            onMouseUp={() => onChoose(row)}
            className={cx(
              "flex cursor-pointer items-center gap-2 px-3 py-[0.45rem] text-[0.88rem] text-brand",
              selected ? "bg-app-3" : "hover:bg-app-2",
            )}
          >
            <ChevronDown className="size-4" aria-hidden />
            {m.more(row.count)}
          </div>
        ) : (
          <Row
            key={row.key}
            id={id}
            hit={row.hit}
            selected={selected}
            onHover={() => onHover(row.key)}
            onOpen={() => onChoose(row)}
          />
        )
      })}
    </div>
  )
}

function SourceBadge({ source }: { source: string }) {
  const m = useMessages(quickSearchMessages)
  const name = m.sources[source] ?? findTool(source)?.name ?? source
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-pill bg-app-3 px-[0.4rem] text-[0.75rem] text-ink-soft leading-[1.3rem]">
      <ToolIcon id={source} className="size-3" />
      {name}
    </span>
  )
}

/** A person's accounts, one badge per tool. */
const sourcesOf = (hit: QuickHit) =>
  hit.identities.length > 0 ? [...new Set(hit.identities.map((i) => i.source))] : hit.source ? [hit.source] : []

function Row(props: { id: string; hit: QuickHit; selected: boolean; onHover: () => void; onOpen: () => void }) {
  const { id, hit, selected, onHover, onOpen } = props
  const m = useMessages(quickSearchMessages)
  const lang = useLang()
  const Icon = iconOf(hit.kind)
  const who = hit.fromMe ? m.you : hit.who
  return (
    <div
      id={id}
      role="option"
      tabIndex={-1}
      aria-selected={selected}
      onMouseMove={onHover}
      onMouseUp={onOpen}
      className={cx(
        "flex cursor-pointer gap-3 border-line border-t px-3 py-[0.55rem] first-of-type:border-t-0",
        selected ? "bg-app-3" : "hover:bg-app-2",
      )}
    >
      <Icon
        className="mt-[0.15rem] size-[1.05rem] shrink-0 text-ink-soft"
        aria-label={m.kinds[hit.kind] ?? m.kinds.other}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="min-w-0 truncate font-medium text-ink">
            {hit.title ?? m.kinds[hit.kind] ?? m.kinds.other}
          </span>
          <span className="ml-auto flex shrink-0 items-center gap-1">
            {sourcesOf(hit)
              .slice(0, 3)
              .map((source) => (
                <SourceBadge key={source} source={source} />
              ))}
          </span>
          {hit.when && (
            <span className="shrink-0 font-mono text-[0.8rem] text-ink-dim tabular-nums">
              {formatWhen(hit.when, new Date(), lang)}
            </span>
          )}
        </div>
        <p className="truncate text-[0.88rem] text-ink-soft">
          {who && <span className="text-ink">{who}: </span>}
          {hit.text}
        </p>
      </div>
    </div>
  )
}

function Detail({ hit, onOpen }: { hit: QuickHit | null; onOpen: () => void }) {
  const m = useMessages(quickSearchMessages)
  const lang = useLang()
  if (!hit) return <div className="hidden rounded-rack border border-line border-dashed md:block" />
  const Icon = iconOf(hit.kind)
  const who = hit.fromMe ? m.you : hit.who
  return (
    <aside
      aria-live="polite"
      className="hidden min-h-0 flex-col gap-2 overflow-y-auto rounded-rack border border-line bg-app-2/60 p-4 md:flex"
    >
      <div className="flex items-center gap-2 text-[0.85rem] text-ink-dim">
        <Icon className="size-4" aria-hidden />
        <span>{m.kinds[hit.kind] ?? m.kinds.other}</span>
        {hit.when && <span className="ml-auto font-mono tabular-nums">{formatWhen(hit.when, new Date(), lang)}</span>}
      </div>
      {hit.title && <h3 className="selectable font-semibold text-ink">{hit.title}</h3>}
      {hit.source && hit.identities.length === 0 && (
        <div className="flex min-w-0 items-center gap-2 text-[0.85rem] text-ink-dim">
          <SourceBadge source={hit.source} />
          {hit.account && (
            <span className="selectable min-w-0 truncate" title={`${m.account}: ${hit.account}`}>
              {hit.account}
            </span>
          )}
        </div>
      )}
      {hit.identities.length > 0 && (
        <ul aria-label={m.accounts} className="flex flex-col gap-1">
          {hit.identities.map((i, n) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two accounts of one tool may have no handle at all
            <li key={n} className="flex min-w-0 items-center gap-2 text-[0.88rem]">
              <SourceBadge source={i.source} />
              <span className="selectable min-w-0 truncate text-ink-soft">
                {i.username ? `@${i.username}` : (i.name ?? "")}
              </span>
            </li>
          ))}
        </ul>
      )}
      {hit.tags.length > 0 && (
        <ul aria-label={m.tags} className="flex flex-wrap gap-1">
          {hit.tags.map((t) => (
            <li key={t}>
              <Pill size="sm">{t}</Pill>
            </li>
          ))}
        </ul>
      )}
      {who && <p className="selectable text-[0.9rem] text-ink">{who}</p>}
      {hit.text && hit.kind !== "person" && (
        <p className="selectable whitespace-pre-wrap break-words text-[0.9rem] text-ink-soft">{hit.text}</p>
      )}
      <div className="mt-auto flex flex-col gap-2 pt-2">
        {hit.way === "detail" ? (
          <p className="text-[0.85rem] text-ink-dim">{hit.kind === "person" ? m.noCard : m.noPage}</p>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            icon={hit.way === "link" ? <ExternalLink className="size-4" aria-hidden /> : undefined}
            onClick={onOpen}
          >
            {m.open[hit.way]}
          </Button>
        )}
        {hit.ref && (
          <Disclosure summary={m.details}>
            <div className="flex items-center gap-1 text-[0.8rem] text-ink-dim">
              <span>{m.ref}</span>
              <code className="selectable min-w-0 truncate font-mono">{hit.ref}</code>
              <CopyRef value={hit.ref} />
            </div>
          </Disclosure>
        )}
      </div>
    </aside>
  )
}

/** A note read in the window, read only: wcat's split moved notes to the Files tool, which has no page here yet. */
function NoteReader() {
  const m = useMessages(quickSearchMessages)
  const reading = useQuickSearch((s) => s.reading)
  const stop = useQuickSearch((s) => s.stopReading)
  const openFile = useQuickSearch((s) => s.openFile)
  const [fileError, setFileError] = useState<string | null>(null)
  if (!reading) return null
  const title = reading.state === "ready" ? (reading.note.title ?? reading.hit.title) : reading.hit.title
  return (
    <section
      aria-label={title ?? m.kinds.note}
      aria-busy={reading.state === "loading"}
      className="reveal flex h-[min(26rem,55vh)] min-h-0 flex-col gap-3 rounded-rack border border-line bg-app-2/60 p-4"
    >
      <div className="flex items-center gap-2">
        <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-4" aria-hidden />} onClick={stop}>
          {m.back}
        </Button>
        {reading.hit.source && <SourceBadge source={reading.hit.source} />}
        {reading.state === "ready" && reading.note.file && reading.hit.ref && (
          <Button
            size="sm"
            variant="secondary"
            className="ml-auto"
            icon={<ExternalLink className="size-4" aria-hidden />}
            onClick={() => {
              setFileError(null)
              openFile().catch((e) => setFileError(errorText(e)))
            }}
          >
            {m.openFile}
          </Button>
        )}
      </div>
      {title && <h3 className="selectable font-semibold text-ink">{title}</h3>}
      {reading.state === "loading" && (
        <p role="status" className="text-[0.9rem] text-ink-soft">
          {m.readingNote}
        </p>
      )}
      {reading.state === "failed" && (
        <p role="alert" className="text-[0.9rem] text-bad">
          {reading.message ? `${m.readFailed} ${reading.message}` : m.readFailed}
        </p>
      )}
      {reading.state === "ready" && (
        <p className="selectable min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words text-[0.92rem] text-ink">
          {reading.note.text}
        </p>
      )}
      {fileError && (
        <p role="alert" className="text-[0.85rem] text-bad">
          {fileError}
        </p>
      )}
    </section>
  )
}
