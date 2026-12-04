import { BellRing, Check } from "lucide-react"
import { useEffect, useId, useRef } from "react"
import { placeOf } from "@/domain/tool-notifications"
import { type Lang, useLang, useMessages } from "@/i18n"
import { agoOrDate } from "@/i18n/ago"
import type { ToolNotification } from "@/platform/tool-notifications-schemas"
import { goSettingsAt } from "@/shared/go-ai-model"
import { ToolIcon } from "@/shared/ToolIcon"
import { Button } from "@/ui/Button"
import { cx } from "@/ui/cx"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { LinkButton } from "@/ui/LinkButton"
import { focusInPlace } from "@/ui/motion"
import { usePopover } from "@/ui/popover"
import { Skeleton } from "@/ui/Skeleton"
import { toolNotificationMessages } from "./messages"
import { RULES_SECTION, toolNameOf, UNREAD_LIMIT, useToolNotifications } from "./store"

/** The tools' alerts in the top bar: drawn only once wcat answers and is new enough to have them. */
export function ToolBell() {
  const m = useMessages(toolNotificationMessages)
  const ready = useToolNotifications((s) => s.gate === "ready")
  const open = useToolNotifications((s) => s.open)
  const count = useToolNotifications((s) => s.unread.length)
  const more = useToolNotifications((s) => s.moreUnread)
  const error = useToolNotifications((s) => s.unread.some((n) => n.level === "error"))
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const mounted = usePopover(open, useToolNotifications.getState().close, root, trigger)
  if (!ready) return null

  const label = count > 0 ? m.bellUnread(count, more) : m.bell
  return (
    <div ref={root} className="relative flex h-full items-center">
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => useToolNotifications.getState().toggle()}
        className={cx(
          "relative grid size-[2.2rem] place-items-center rounded-button text-ink-soft hover:bg-app-3 hover:text-ink",
          open && "bg-app-3 text-ink",
        )}
      >
        <BellRing className="size-[1.2rem]" strokeWidth={1.8} aria-hidden />
        <span
          aria-hidden
          className={cx(
            "absolute top-[0.15rem] right-[0.05rem] min-w-[1.05rem] rounded-full px-[0.25rem] text-center font-semibold text-[0.68rem] text-on-status leading-[1.05rem] tabular-nums ring-2 ring-wall transition-[opacity,scale] duration-(--motion-normal)",
            error ? "bg-bad" : "bg-brand",
            count > 0 ? "scale-100 opacity-100" : "scale-50 opacity-0",
          )}
        >
          {more ? `${UNREAD_LIMIT}+` : count}
        </span>
      </button>
      {mounted && <Panel id={panelId} leaving={!open} />}
    </div>
  )
}

function Panel({ id, leaving }: { id: string; leaving: boolean }) {
  const m = useMessages(toolNotificationMessages)
  const lang = useLang()
  const items = useToolNotifications((s) => s.items)
  const next = useToolNotifications((s) => s.next)
  const paging = useToolNotifications((s) => s.paging)
  const listError = useToolNotifications((s) => s.listError)
  const unread = useToolNotifications((s) => s.unread.length)
  const allBusy = useToolNotifications((s) => s.busy.all !== undefined)
  const allFailed = useToolNotifications((s) => s.failed.all)
  const heading = useRef<HTMLHeadingElement>(null)
  const headingId = useId()

  useEffect(() => focusInPlace(heading.current), [])

  return (
    <section
      id={id}
      role="dialog"
      aria-labelledby={headingId}
      aria-hidden={leaving || undefined}
      inert={leaving || undefined}
      className={cx(
        "absolute top-[calc(100%-0.3rem)] right-0 z-30 flex max-h-[min(36rem,calc(100vh-5rem))] w-[28rem] flex-col overflow-hidden rounded-dialog border border-line bg-app shadow-panel",
        leaving
          ? "pointer-events-none animate-[dialog-out_var(--motion-exit)_var(--ease-out-quart)_forwards]"
          : "motion-safe:animate-[select-in_160ms_var(--ease-out-quart)]",
      )}
    >
      <div className="flex shrink-0 items-start gap-3 border-line border-b px-[1.1rem] py-[0.8rem]">
        <div className="min-w-0 flex-1">
          <h2 ref={heading} id={headingId} tabIndex={-1} className="step-heading font-semibold text-[1.05rem] text-ink">
            {m.title}
          </h2>
          <p className="mt-[0.15rem] text-[0.88rem] text-ink-soft">{m.intro}</p>
        </div>
        {unread > 0 && (
          <Button
            size="sm"
            variant="ghost"
            busy={allBusy}
            onClick={() => void useToolNotifications.getState().markAll()}
          >
            {m.markAll}
          </Button>
        )}
      </div>
      {allFailed && (
        <ErrorNotice raw={allFailed} inline className="px-[1.1rem] pt-2">
          {m.actionFailed}
        </ErrorNotice>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {items === null && !listError ? (
          <div className="flex flex-col gap-2 px-[1.1rem] py-[0.95rem]">
            <Skeleton className="h-[4.6rem] w-full" label={m.looking} />
            <Skeleton className="h-[4.6rem] w-full" />
          </div>
        ) : items && items.length > 0 ? (
          <ul>
            {items.map((n) => (
              <Item key={n.id} n={n} lang={lang} />
            ))}
          </ul>
        ) : (
          !listError && (
            <div className="px-[1.1rem] py-[1.6rem] text-center">
              <p className="font-medium text-ink">{m.empty}</p>
              <p className="mx-auto mt-[0.3rem] max-w-[22rem] text-[0.95rem] text-ink-soft leading-relaxed">
                {m.emptyText}
              </p>
            </div>
          )
        )}
        {listError && (
          <ErrorNotice
            raw={listError}
            inline
            className="px-[1.1rem] py-3"
            action={
              <Button size="sm" onClick={() => void useToolNotifications.getState().loadList()}>
                {m.readAgain}
              </Button>
            }
          >
            {m.readFailed}
          </ErrorNotice>
        )}
        {next && items && (
          <div className="px-[1.1rem] py-3">
            <Button size="sm" busy={paging} onClick={() => void useToolNotifications.getState().older()}>
              {m.older}
            </Button>
          </div>
        )}
      </div>
      <div className="shrink-0 border-line border-t px-[1.1rem] py-[0.6rem] text-[0.9rem]">
        <LinkButton
          onClick={() => {
            useToolNotifications.getState().close()
            goSettingsAt(RULES_SECTION)
          }}
        >
          {m.rulesLink}
        </LinkButton>
      </div>
    </section>
  )
}

/** cli-core writes the command that fixes it between backticks; it reads as code, not as marks. */
function Body({ text }: { text: string }) {
  return (
    <p className="selectable mt-[0.3rem] whitespace-pre-line text-[0.92rem] text-ink-soft leading-relaxed">
      {text.split("`").map((part, i) =>
        i % 2 === 1 ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed text never reorder
          <code key={i} className="rounded-pill bg-app-2 px-[0.25rem] font-mono text-[0.85rem] text-ink">
            {part}
          </code>
        ) : (
          part
        ),
      )}
    </p>
  )
}

function Item({ n, lang }: { n: ToolNotification; lang: Lang }) {
  const m = useMessages(toolNotificationMessages)
  const key = String(n.id)
  const busy = useToolNotifications((s) => s.busy[key])
  const failed = useToolNotifications((s) => s.failed[key])
  const retried = useToolNotifications((s) => s.done[key] === "retry")
  const place = placeOf(n)
  const tool = toolNameOf(n)
  const title = n.title ?? tool
  const undelivered = n.deliveries.filter((d) => d.status === "failed").map((d) => d.route)
  const open = place?.place === "accounts" ? m.openAccounts(tool) : place?.place === "sync" ? m.openSync(tool) : null
  return (
    <li
      className={cx(
        "group relative flex gap-[0.75rem] border-line border-b py-[0.95rem] pr-[0.7rem] pl-[1.1rem]",
        !n.read && "bg-brand-soft/45",
      )}
    >
      <span className="mt-[0.1rem] shrink-0">
        {place ? (
          <ToolIcon id={place.tool} className="size-[1.15rem]" />
        ) : (
          <BellRing className="size-[1.15rem] text-ink-soft" strokeWidth={1.8} aria-hidden />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-[0.45rem] text-[0.85rem]">
          <span
            className={cx(
              "font-medium",
              n.level === "error" ? "text-bad" : n.level === "warning" ? "text-warn-ink" : "text-ink-soft",
            )}
          >
            {m.levels[n.level] ?? n.level}
          </span>
          <span aria-hidden className="text-ink-soft">
            ·
          </span>
          <time dateTime={n.created_at} className="text-ink-soft">
            {agoOrDate(n.created_at, lang)}
          </time>
          {!n.read && (
            <span className="ml-[0.1rem] inline-flex items-center gap-[0.3rem] font-medium text-brand">
              <span aria-hidden className="size-[0.4rem] rounded-full bg-brand" />
              {m.unread}
            </span>
          )}
        </p>
        <h3 className="selectable mt-[0.25rem] font-semibold text-[1rem] text-ink leading-snug">{title}</h3>
        {n.body && <Body text={n.body} />}
        {undelivered.length > 0 && (
          <p className="mt-[0.4rem] flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.88rem] text-warn-ink">
            <span className="selectable">{retried ? m.retried : m.notDelivered(undelivered.join(", "))}</span>
            {!retried && (
              <Button
                size="sm"
                busy={busy === "retry"}
                onClick={() => void useToolNotifications.getState().retry(n.id)}
              >
                {m.retry}
              </Button>
            )}
          </p>
        )}
        {place && (
          <LinkButton
            className="mt-[0.55rem] text-[0.95rem]"
            onClick={() => useToolNotifications.getState().openItem(n)}
          >
            {open ?? m.openTool(tool)}
          </LinkButton>
        )}
        {failed && (
          <ErrorNotice raw={failed} inline className="mt-[0.4rem]">
            {m.actionFailed}
          </ErrorNotice>
        )}
      </div>
      {!n.read && (
        <button
          type="button"
          aria-label={m.markRead(title)}
          title={m.markRead(title)}
          aria-busy={busy === "read" || undefined}
          onClick={() => void useToolNotifications.getState().markRead(n.id)}
          className="grid size-[1.9rem] shrink-0 place-items-center self-start rounded-control text-ink-dim opacity-60 hover:bg-app-3 hover:text-ink hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100"
        >
          <Check className="size-[1rem]" strokeWidth={1.8} aria-hidden />
        </button>
      )}
    </li>
  )
}
