import {
  CalendarDays,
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
  Video,
} from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import { type QuickHit, queryState } from "@/domain/quick-search"
import { formatWhen } from "@/domain/runs"
import { useLang, useMessages } from "@/i18n"
import { errorText } from "@/shared/errors"
import { Button } from "@/ui/Button"
import { CopyRef } from "@/ui/CopyRef"
import { cx } from "@/ui/cx"
import { Dialog } from "@/ui/Dialog"
import { fieldFocus } from "@/ui/field"
import { quickSearchMessages } from "./messages"
import { openHit } from "./open"
import { useQuickSearch } from "./store"

const ICONS: Record<string, LucideIcon> = {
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

/** Spotlight-like search over everything wcat stores: one field, hits as the owner types, Enter opens the source. */
export function QuickSearch() {
  const m = useMessages(quickSearchMessages)
  const s = useQuickSearch()
  const listId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [openError, setOpenError] = useState<string | null>(null)
  const hits = s.answer?.kind === "hits" ? s.answer.hits : []
  const active = hits[s.active] ?? null
  const state = queryState(s.query)

  useEffect(() => {
    if (!s.open) return
    setOpenError(null)
    input.current?.select()
  }, [s.open])

  useEffect(() => {
    document.getElementById(`${listId}-${s.active}`)?.scrollIntoView?.({ block: "nearest" })
  }, [listId, s.active])

  const go = async (hit: QuickHit | null) => {
    if (!hit) return
    setOpenError(null)
    try {
      if (await openHit(hit)) s.close()
    } catch (e) {
      setOpenError(errorText(e))
    }
  }

  const status =
    state === "empty"
      ? m.start
      : state === "short"
        ? m.short
        : s.error
          ? m.failed
          : s.answer?.kind === "old"
            ? m.old
            : s.answer?.kind === "failed"
              ? s.answer.message
              : s.answer?.kind === "hits" && hits.length === 0 && s.asked !== null
                ? m.none(s.asked)
                : s.answer === null
                  ? m.searching
                  : null

  return (
    <Dialog open={s.open} title={m.title} onClose={s.close} wide="xl">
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
            aria-expanded={hits.length > 0}
            aria-controls={listId}
            aria-activedescendant={active ? `${listId}-${s.active}` : undefined}
            aria-busy={s.loading}
            autoComplete="off"
            spellCheck={false}
            placeholder={m.placeholder}
            value={s.query}
            onChange={(e) => s.type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault()
                s.move(e.key === "ArrowDown" ? 1 : -1)
              } else if (e.key === "Escape") {
                e.preventDefault()
                s.close()
              } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void go(active)
              }
            }}
            className={`selectable h-[3rem] w-full rounded-control border border-line-strong bg-app pr-4 pl-[2.6rem] text-[1.05rem] text-ink placeholder:text-ink-dim ${fieldFocus}`}
          />
        </div>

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
                className={cx(s.loading && "opacity-70")}
              >
                {hits.map((hit, i) => (
                  <Row
                    key={hit.key}
                    id={`${listId}-${i}`}
                    hit={hit}
                    selected={i === s.active}
                    onHover={() => s.pick(i)}
                    onOpen={() => void go(hit)}
                  />
                ))}
              </div>
            )}
          </div>
          <Detail hit={status ? null : active} onOpen={() => void go(active)} />
        </div>

        <div className="flex min-h-[1.4rem] items-center justify-between gap-3 text-[0.85rem] text-ink-dim">
          <span>{m.keys}</span>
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
        "flex cursor-pointer gap-3 border-line border-b px-3 py-[0.6rem] last:border-b-0",
        selected ? "bg-app-3" : "hover:bg-app-2",
      )}
    >
      <Icon
        className="mt-[0.15rem] size-[1.05rem] shrink-0 text-ink-soft"
        aria-label={m.kinds[hit.kind] ?? m.kinds.other}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="min-w-0 truncate font-medium text-ink">
            {hit.title ?? m.kinds[hit.kind] ?? m.kinds.other}
          </span>
          <span className="ml-auto shrink-0 font-mono text-[0.8rem] text-ink-dim tabular-nums">
            {hit.when ? formatWhen(hit.when, new Date(), lang) : ""}
          </span>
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
      {who && <p className="selectable text-[0.9rem] text-ink">{who}</p>}
      {hit.text && <p className="selectable whitespace-pre-wrap break-words text-[0.9rem] text-ink-soft">{hit.text}</p>}
      <div className="mt-auto flex flex-col gap-2 pt-2">
        {hit.way === "detail" ? (
          <p className="text-[0.85rem] text-ink-dim">{m.noPage}</p>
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
          <div className="flex items-center gap-1 text-[0.8rem] text-ink-dim">
            <span>{m.ref}</span>
            <code className="selectable min-w-0 truncate font-mono">{hit.ref}</code>
            <CopyRef value={hit.ref} />
          </div>
        )}
      </div>
    </aside>
  )
}
