import { Building2, Star } from "lucide-react"
import { useEffect, useState } from "react"
import { gapFromRead } from "@/domain/needs"
import { formatNumber, useLang, useMessages } from "@/i18n"
import type { CompanyRow } from "@/platform/bindings"
import { openCompany } from "@/shared/company-open"
import { Page, PageHeader } from "@/shared/Page"
import { PageError } from "@/shared/PageError"
import { ToolNeeded } from "@/shared/ToolNeeded"
import { type Column, DataTable } from "@/ui/DataTable"
import { EmptyState } from "@/ui/EmptyState"
import { FilterBar } from "@/ui/FilterBar"
import { Pager } from "@/ui/Pager"
import { Pill } from "@/ui/Pill"
import { Segmented } from "@/ui/Segmented"
import { Skeleton } from "@/ui/Skeleton"
import { useCompanies } from "./api"
import { CompanyDialog } from "./CompanyDialog"
import { type CompanyFilter, companyMessages } from "./messages"
import { useCompanyList } from "./store"

const FILTERS: readonly CompanyFilter[] = ["all", "client", "supplier", "partner", "employer", "own"]
const WAIT_MS = 300

/** Typing reads wcat once it pauses, not on every key. */
function useSettled(value: string) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), WAIT_MS)
    return () => clearTimeout(t)
  }, [value])
  return settled
}

/** Clients › Companies: every company wcat knows, its category and whether it is the owner's own (§4.3.1). */
export function CompaniesPage() {
  const m = useMessages(companyMessages)
  const { query, filter, page, setQuery, setFilter, setPage } = useCompanyList()
  const settled = useSettled(query.trim())
  const read = useCompanies(settled, filter, page)
  const data = read.data
  return (
    <Page>
      <PageHeader title={m.title} section="companies" intro={m.intro} />
      {read.error && !data ? (
        <PageError
          raw={read.error.message}
          what="Reading companies"
          busy={read.isFetching}
          onRetry={() => void read.refetch()}
        >
          {m.readFailed}
        </PageError>
      ) : data && data.kind !== "ready" ? (
        <Needed read={data} />
      ) : (
        <section aria-label={m.rows} className="flex flex-col gap-[0.8rem]">
          <FilterBar query={query} onQuery={setQuery} label={m.search} placeholder={m.searchHint} inline>
            <Segmented<CompanyFilter>
              size="sm"
              labelClass=""
              label={m.filterLabel}
              value={filter}
              onChange={setFilter}
              options={FILTERS.map((f) => ({ value: f, label: m.filters[f] }))}
            />
          </FilterBar>
          <p className="text-[0.9rem] text-ink-soft">{m.categoryHelp}</p>
          {!data ? (
            <Skeleton className="h-[21rem] w-full rounded-rack" label={m.loading} />
          ) : (
            <List
              rows={data.items}
              more={data.more}
              busy={read.isFetching}
              page={page}
              onPage={setPage}
              searched={!!settled || filter !== "all"}
            />
          )}
        </section>
      )}
      <CompanyDialog />
    </Page>
  )
}

function Needed({ read }: { read: { kind: "missing" } | { kind: "old"; version: string | null; need: string } }) {
  const gap = gapFromRead(read)
  return gap && <ToolNeeded gap={gap} />
}

function List(props: {
  rows: readonly CompanyRow[]
  more: boolean
  busy: boolean
  page: number
  onPage: (page: number) => void
  searched: boolean
}) {
  const m = useMessages(companyMessages)
  const columns = useColumns()
  if (props.rows.length === 0 && props.page === 1)
    return props.searched ? (
      <p className="text-[0.95rem] text-ink-soft">{m.noMatch}</p>
    ) : (
      <EmptyState title={m.title}>{m.empty}</EmptyState>
    )
  return (
    <>
      {props.rows.length === 0 && <p className="text-[0.95rem] text-ink-soft">{m.noMatch}</p>}
      <DataTable
        label={m.rows}
        busy={props.busy}
        rows={props.rows}
        rowKey={(c) => c.ref}
        columns={columns}
        density="compact"
        minWidth="44rem"
        onRowClick={(c) => openCompany(c.ref)}
      />
      {(props.more || props.page > 1) && (
        <Pager page={props.page} onPage={props.onPage} busy={props.busy} hasMore={props.more} />
      )}
    </>
  )
}

function Count({ n }: { n: number }) {
  const lang = useLang()
  return n === 0 ? (
    <span className="text-ink-dim">—</span>
  ) : (
    <span className="font-mono tabular-nums">{formatNumber(n, lang)}</span>
  )
}

function useColumns(): Column<CompanyRow>[] {
  const m = useMessages(companyMessages)
  return [
    {
      id: "name",
      head: m.columns.name,
      width: "minmax(16rem,1fr)",
      cell: (c) => (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={m.open(c.name)}
          onClick={(e) => {
            e.stopPropagation()
            openCompany(c.ref)
          }}
          className="flex w-full min-w-0 cursor-pointer items-center gap-[0.55rem] rounded-rack text-left focus-visible:outline-2 focus-visible:outline-brand"
        >
          <Building2 className="size-4 shrink-0 text-ink-dim" aria-hidden />
          <span className="selectable truncate font-medium group-hover:text-brand">{c.name}</span>
          {c.identifiers[0] && <span className="truncate text-[0.85rem] text-ink-dim">{c.identifiers[0]}</span>}
          {c.own && (
            <span title={c.ownBy === "crm" ? m.ownCrm : m.own} className="inline-flex shrink-0">
              <Pill size="sm" tone="brand">
                <Star className="mr-1 inline size-3" aria-hidden />
                {m.own}
              </Pill>
            </span>
          )}
        </button>
      ),
    },
    {
      id: "category",
      head: m.columns.category,
      width: "14rem",
      cell: (c) =>
        c.categories.length === 0 ? (
          <span className="text-ink-dim">—</span>
        ) : (
          <span className="flex flex-wrap gap-[0.3rem]">
            {c.categories.map((k) => (
              <Pill key={k} size="sm">
                {m.categories[k] ?? k}
              </Pill>
            ))}
          </span>
        ),
    },
    {
      id: "people",
      head: m.columns.people,
      width: "6rem",
      cell: (c) => <Count n={c.people} />,
    },
    {
      id: "openDeals",
      head: m.columns.openDeals,
      width: "8rem",
      cell: (c) => <Count n={c.openDeals} />,
    },
  ]
}
