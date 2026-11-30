import { AtSign, Bot, Building2, Inbox, Mail, Megaphone, Phone, Users, UserX } from "lucide-react"
import { type ReactNode, useEffect, useId, useRef } from "react"
import {
  CONTACT_TABS,
  type ContactTab,
  isSenderBot,
  type ListKind,
  peopleFilters,
  tabCount,
  tabOf,
} from "@/domain/contact-tabs"
import { allBots, cleanName, contactOf, filterPeople, isFragment, looksLikeAccount } from "@/domain/people"
import { formatWhen } from "@/domain/runs"
import { formatNumber, type Lang, useLang, useMessages } from "@/i18n"
import { type Listed, PEOPLE_SORTS } from "@/platform/people-schemas"
import { SourceIcon, sourceOf } from "@/shared/SourceIcon"
import { Button } from "@/ui/Button"
import { Collapse } from "@/ui/Collapse"
import { type Column, DataTable } from "@/ui/DataTable"
import { EmptyState } from "@/ui/EmptyState"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { FilterBar, ToggleChip } from "@/ui/FilterBar"
import { PAGE_SIZES, Pager } from "@/ui/Pager"
import { Segmented } from "@/ui/Segmented"
import { Select } from "@/ui/Select"
import { Skeleton } from "@/ui/Skeleton"
import { LineTab, TabList, TabPanel, Tabs } from "@/ui/Tabs"
import { TipPanel, useTip } from "@/ui/Tooltip"
import { usePersonName } from "./labels"
import { peopleMessages } from "./messages"
import { tabMessages } from "./messages-tabs"
import { usePeople } from "./store"

const KIND_ICONS: Record<ListKind, ReactNode> = {
  person: <Users className="size-4" aria-hidden />,
  organization: <Building2 className="size-4" aria-hidden />,
  automated: <Megaphone className="size-4" aria-hidden />,
  stranger: <UserX className="size-4" aria-hidden />,
  unsorted: <Inbox className="size-4" aria-hidden />,
  bot: <Bot className="size-4" aria-hidden />,
}

export function PeopleTable() {
  const m = useMessages(peopleMessages)
  const t = useMessages(tabMessages)
  const people = usePeople((s) => s.people)
  const more = usePeople((s) => s.peopleMore)
  const query = usePeople((s) => s.query)
  const withTasks = usePeople((s) => s.withTasks)
  const named = usePeople((s) => s.named)
  const page = usePeople((s) => s.page)
  const size = usePeople((s) => s.pageSize)
  const kinded = usePeople((s) => s.kinded)
  const kind = usePeople((s) => s.kind)
  const kinds = usePeople((s) => s.kinds)
  const senderBots = usePeople((s) => s.senderBots)
  const reading = usePeople((s) => s.reading)
  const total = usePeople((s) => s.total)
  const sort = usePeople((s) => s.sort)
  const pageError = usePeople((s) => s.pageError)
  const { setQuery, setFilter, setPage, setPageSize, setKind, setTab, setSort, findAccount, reveal, want } =
    usePeople.getState()
  const columns = useColumns(kinded).filter((c) => kind !== "bot" || c.id !== "tasks")
  const account = looksLikeAccount(query)

  // memo cuts, sorts and searches the pages; only an older memo, which lists everyone at once, is cut here.
  const found = kinded ? people : filterPeople(people, { query, withTasks, named })
  const count = kinded ? (total?.value ?? people.length) : found.length
  const pages = Math.max(1, Math.ceil(count / size))
  const at = kinded ? page : Math.min(page, pages)
  const rows = kinded ? people : found.slice((at - 1) * size, at * size)
  // memo's row carries no source: a row with no phone, address or handle reads the person's accounts to show one, and
  // so does a row named by a fragment, whose accounts may have the full name. A possible bot reads them too: it is
  // marked only when every account is a bot, which the row cannot tell.
  const onScreen = (
    kinded
      ? rows.filter(
          (p) =>
            (!p.phone && !p.email && !p.username) ||
            isFragment(p.displayName ?? p.name) ||
            p.bot ||
            /bot$/i.test(p.username ?? ""),
        )
      : rows
  )
    .map((p) => p.ref)
    .join(" ")
  // biome-ignore lint/correctness/useExhaustiveDependencies: a read drops the details, and `people` is new after it
  useEffect(() => want(onScreen ? onScreen.split(" ") : []), [onScreen, people, want])

  const tab = tabOf(kind, senderBots)
  const tabs = kinded && (
    <div className="flex flex-col gap-[0.6rem]">
      {tab === "people" && <PeopleFilters kind={kind} kinds={kinds} senderBots={senderBots} onKind={setKind} />}
      <p className="text-[0.9rem] text-ink-soft">
        {kind === "bot"
          ? t.botHelp
          : kind === "stranger"
            ? t.strangerHelp
            : kind === "automated" && senderBots
              ? t.automatedPeopleHelp
              : m.kindHelp[kind]}
      </p>
    </div>
  )

  if (people.length === 0 && !kinded) return <EmptyState title={m.emptyTitle}>{m.emptyBody}</EmptyState>
  const body = (
    <>
      {tabs}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (account) void findAccount()
        }}
      >
        <FilterBar query={query} onQuery={setQuery} label={m.search} placeholder={m.searchHint}>
          {kind === "bot" ? null : kinded ? (
            <Select
              size="sm"
              aria-label={m.sortLabel}
              value={sort}
              onChange={setSort}
              options={PEOPLE_SORTS.map((value) => ({ value, label: m.sorts[value] }))}
            />
          ) : (
            <>
              <ToggleChip on={withTasks} onChange={(on) => setFilter({ withTasks: on })}>
                {m.withTasks}
              </ToggleChip>
              <ToggleChip on={named} onChange={(on) => setFilter({ named: on })}>
                {m.named}
              </ToggleChip>
            </>
          )}
          {account && (
            <Button size="sm" type="submit">
              {m.findAccount}
            </Button>
          )}
          {(!kinded || total) && (
            <span className="ml-auto font-mono text-[0.85rem] text-ink-dim tabular-nums">
              {kind === "bot" ? t.bots(count) : m.everyone(count)}
              {kinded && total?.more ? "+" : ""}
            </span>
          )}
        </FilterBar>
      </form>
      <AccountResult account={query.trim()} />
      <Collapse open={pageError !== null}>
        <p role="alert" title={pageError ?? undefined} className="truncate text-[0.9rem] text-bad">
          {pageError && t.pageFailed(pageError)}
        </p>
      </Collapse>
      {found.length === 0 && !reading ? (
        !pageError && <p className="text-[0.95rem] text-ink-soft">{query.trim() ? m.noMatch : m.emptyKind}</p>
      ) : (
        <DataTable
          key={kind}
          label={m.rows}
          busy={reading}
          rows={rows}
          rowKey={(p) => p.ref}
          columns={columns}
          density="compact"
          minWidth={kinded ? "52rem" : "34rem"}
          onRowClick={(p) => reveal(p.ref)}
        />
      )}
      {(kinded ? at > 1 || more || count > PAGE_SIZES[0] : count > PAGE_SIZES[0]) && (
        <Pager
          page={at}
          onPage={setPage}
          busy={reading}
          // In a group memo gives no total: the pager then only knows whether there is a next page.
          {...(kinded && !total
            ? { hasMore: more }
            : { total: count, totalMore: kinded ? (total?.more ?? false) : more })}
          size={size}
          sizes={PAGE_SIZES}
          onSize={setPageSize}
        />
      )}
      {more && !kinded && <p className="text-[0.9rem] text-ink-dim">{m.peopleMore}</p>}
    </>
  )
  return (
    <section aria-label={m.rows} className="flex flex-col gap-[0.8rem]">
      {kinded ? (
        <ContactTabs tab={tab} kinds={kinds} senderBots={senderBots} onTab={setTab}>
          {body}
        </ContactTabs>
      ) : (
        body
      )}
    </section>
  )
}

const countText = (count: { value: number; more: boolean } | null | undefined, lang: Lang) =>
  count ? `${formatNumber(count.value, lang)}${count.more ? "+" : ""}` : "—"

/** Contacts' three tabs, each with its count; each sender is on one of them. The table below is the selected tab's. */
function ContactTabs(props: {
  tab: ContactTab
  kinds: Partial<Record<ListKind, { value: number; more: boolean }>>
  senderBots: boolean
  onTab: (tab: ContactTab) => void
  children: ReactNode
}) {
  const t = useMessages(tabMessages)
  const lang = useLang()
  return (
    <Tabs
      selectedKey={props.tab}
      onSelectionChange={(key) => props.onTab(String(key) as ContactTab)}
      className="flex flex-col gap-[0.8rem]"
    >
      <TabList aria-label={t.tabsLabel} className="flex gap-[1.8rem] border-line border-b">
        {CONTACT_TABS.map((id) => (
          <LineTab
            key={id}
            id={id}
            size="lg"
            extra={
              <span className="ml-[0.5rem] font-mono font-normal text-[0.85rem] text-ink-dim tabular-nums">
                {" "}
                {countText(tabCount(id, props.kinds, props.senderBots), lang)}
              </span>
            }
          >
            {t.tabs[id]}
          </LineTab>
        ))}
      </TabList>
      <TabPanel key={props.tab} id={props.tab} className="tab-in flex flex-col gap-[0.8rem]">
        {props.children}
      </TabPanel>
    </Tabs>
  )
}

/** Inside People: whom the owner knows, whom not, and the rows memo could not name yet. */
function PeopleFilters(props: {
  kind: ListKind
  kinds: Partial<Record<ListKind, { value: number; more: boolean }>>
  senderBots: boolean
  onKind: (kind: ListKind) => void
}) {
  const m = useMessages(peopleMessages)
  const t = useMessages(tabMessages)
  const lang = useLang()
  return (
    <Segmented<ListKind>
      size="sm"
      labelClass=""
      label={m.kindsLabel}
      value={props.kind}
      onChange={props.onKind}
      options={peopleFilters(props.senderBots).map((k) => ({
        value: k,
        label: t.peopleFilter[k] ?? k,
        icon: KIND_ICONS[k],
        count: countText(props.kinds[k], lang),
      }))}
    />
  )
}

function useColumns(kinded: boolean): Column<Listed>[] {
  const m = useMessages(peopleMessages)
  const lang = useLang()
  const now = new Date()
  const t = m.columnsKind
  const tasks: Column<Listed> = {
    id: "tasks",
    head: t.tasks,
    width: "5rem",
    className: "text-right tabular-nums",
    cell: (p) => (p.tasks > 0 ? p.tasks : <span className="text-ink-dim">—</span>),
  }
  if (!kinded)
    return [
      { id: "name", head: t.name, width: "minmax(14rem,1fr)", cell: (p) => <Name person={p} /> },
      { id: "contact", head: t.contact, width: "16rem", cell: (p) => <ContactFromAccounts reference={p.ref} /> },
      { ...tasks, sortBy: (p) => p.tasks },
    ]
  return [
    {
      id: "name",
      head: t.name,
      width: "minmax(14rem,1fr)",
      cell: (p) => <Name person={p} />,
    },
    {
      id: "contact",
      head: t.contact,
      width: "15rem",
      cell: (p) => <Contact person={p} />,
    },
    {
      id: "messages",
      head: t.messages,
      width: "9rem",
      className: "text-right tabular-nums",
      cell: (p) => (p.messagesFrom ? formatNumber(p.messagesFrom, lang) : <span className="text-ink-dim">—</span>),
    },
    {
      id: "last",
      head: t.last,
      width: "9.5rem",
      className: "truncate font-mono text-[0.9rem] tabular-nums text-ink-soft",
      cell: (p) => (p.lastContact ? formatWhen(p.lastContact, now, lang) : "—"),
    },
    tasks,
  ]
}

function Name({ person: p }: { person: Listed }) {
  const name = usePersonName()
  const shown = name(p.ref, p.displayName ?? p.name)
  const raw = p.name?.trim()
  const detail = usePeople((s) => s.details[p.ref])
  const bot = p.kind === "bot" || (detail?.state === "ready" && allBots(detail.person.identities))
  return (
    <button
      type="button"
      data-opens={p.ref}
      aria-haspopup="dialog"
      title={raw && raw !== shown ? raw : undefined}
      onClick={(e) => {
        e.stopPropagation()
        usePeople.getState().reveal(p.ref)
      }}
      className="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-rack text-left focus-visible:outline-2 focus-visible:outline-brand"
    >
      <span
        className={
          cleanName(p.displayName ?? p.name) || p.owner
            ? "truncate font-medium group-hover:text-brand"
            : "truncate text-ink-soft group-hover:text-brand"
        }
      >
        {shown}
      </span>
      {bot && <BotMark />}
    </button>
  )
}

/** At the end of a bot's name: the word for screen readers, and on hover. */
function BotMark() {
  const m = useMessages(peopleMessages)
  const tip = useTip({ delay: 300 })
  const anchor = useRef<HTMLSpanElement>(null)
  const id = useId()
  return (
    <span ref={anchor} className="inline-flex shrink-0" {...tip.hover}>
      <Bot className="size-4 text-ink-dim" aria-hidden />
      <span className="sr-only">{m.botMark}</span>
      {tip.open && (
        <TipPanel id={id} anchor={anchor} open className="w-auto px-2 py-1">
          {m.botMark}
        </TipPanel>
      )}
    </span>
  )
}

/**
 * The phone and the email one under the other, else the messenger handle; with none of them, the person's first account
 * and its source. Every contact cell holds two lines, so rows keep one height whatever arrives.
 */
function Contact({ person: p }: { person: Listed }) {
  const m = useMessages(peopleMessages)
  const lines: { icon: ReactNode; value: string; label?: string }[] = [
    ...(p.phone ? [{ icon: <Phone className={ICON} aria-hidden />, value: p.phone }] : []),
    ...(p.email ? [{ icon: <Mail className={ICON} aria-hidden />, value: p.email }] : []),
  ]
  const handle = p.username
  // Which messenger the handle is on arrives with a newer memo; until then it is a bare @name.
  const source = p.usernameSource ? sourceOf(p.usernameSource) : null
  if (lines.length === 0 && handle)
    lines.push(
      source
        ? {
            icon: <SourceIcon provider={p.usernameSource ?? ""} className="text-ink-dim" labelled />,
            value: `@${handle}`,
          }
        : { icon: <AtSign className={ICON} aria-hidden />, value: `@${handle}`, label: m.handle(handle) },
    )
  if (lines.length === 0 && isSenderBot(p.ref))
    return (
      <span className={TWO_LINES}>
        <span className="selectable truncate font-mono text-[0.88rem]">{p.contact ?? "—"}</span>
      </span>
    )
  if (lines.length === 0) return <ContactFromAccounts reference={p.ref} />
  return (
    <span className={TWO_LINES}>
      {lines.map((l) => (
        <span key={l.value} className="flex min-w-0 items-center gap-[0.45rem]" title={l.label}>
          {l.icon}
          <span className="selectable truncate font-mono text-[0.88rem]">{l.value}</span>
        </span>
      ))}
    </span>
  )
}

const ICON = "size-4 shrink-0 text-ink-dim"
const TWO_LINES = "flex min-h-[2.6rem] min-w-0 flex-col justify-center gap-[0.15rem] text-[0.92rem] text-ink-soft"

/** For an older memo, which gives no contact: the person's phone, else email, else handle, with its source's icon. */
function ContactFromAccounts({ reference }: { reference: string }) {
  const m = useMessages(peopleMessages)
  const detail = usePeople((s) => s.details[reference])
  if (!detail || detail.state === "loading")
    return (
      <span className={TWO_LINES}>
        <Skeleton className="h-[0.9rem] w-[7rem]" />
      </span>
    )
  if (detail.state === "failed")
    return (
      <span className={TWO_LINES}>
        <span className="text-ink-dim">—</span>
      </span>
    )
  const found = contactOf(detail.person.identities)
  if (!found)
    return (
      <span className={TWO_LINES} title={m.noContact}>
        <span className="text-ink-dim" aria-hidden>
          —
        </span>
        <span className="sr-only">{m.noContact}</span>
      </span>
    )
  return (
    <span className={TWO_LINES}>
      <span className="flex min-w-0 items-center gap-[0.45rem]">
        <SourceIcon provider={found.provider} className="text-ink-dim" labelled={found.value !== null} />
        {found.value ? (
          <span className="selectable truncate font-mono text-[0.88rem]">{found.value}</span>
        ) : (
          <span className="truncate">{sourceOf(found.provider).name}</span>
        )}
      </span>
    </span>
  )
}

/** Who has the account the search named, as memo found it exactly; Open opens that person. */
function AccountResult({ account }: { account: string }) {
  const m = useMessages(peopleMessages)
  const name = usePersonName()
  const found = usePeople((s) => s.found)
  if (!found) return null
  return (
    <div role="status" className="text-[0.95rem]">
      {found.state === "looking" ? (
        <span className="text-ink-soft">{m.lookingAccount}</span>
      ) : found.state === "none" ? (
        <span className="text-ink-soft">{m.noAccount(account)}</span>
      ) : found.state === "failed" ? (
        <ErrorNotice raw={found.error} inline>
          {m.readFailed}
        </ErrorNotice>
      ) : (
        <span className="flex flex-wrap items-center gap-x-3">
          {m.accountOf(account, name(found.ref))}
          <Button size="sm" onClick={() => usePeople.getState().reveal(found.ref)}>
            {m.openPerson(name(found.ref))}
          </Button>
        </span>
      )}
    </div>
  )
}
