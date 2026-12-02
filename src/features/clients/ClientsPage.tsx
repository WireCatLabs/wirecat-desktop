import { CheckCheck, Columns3, Handshake, ListChecks, Lock, Rows3, UserRoundPlus } from "lucide-react"
import { useEffect } from "react"
import { crmsOf, unconfirmedOf } from "@/domain/base-stages"
import { crmToolOf, findTool } from "@/domain/catalog"
import { inScope, KINDS, type Kind, matches } from "@/domain/clients"
import { gapFromRead } from "@/domain/needs"
import { useOwner, WhichCompany } from "@/features/your-data"
import { useMessages } from "@/i18n"
import { crmNeed, useNeed } from "@/shared/needs"
import { Page, PageHeader } from "@/shared/Page"
import { PageError } from "@/shared/PageError"
import { ToolIcon } from "@/shared/ToolIcon"
import { ToolNeeded } from "@/shared/ToolNeeded"
import { Button } from "@/ui/Button"
import { cx } from "@/ui/cx"
import { EmptyState } from "@/ui/EmptyState"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { type Notice, NoticeChips } from "@/ui/NoticeChips"
import { Pill } from "@/ui/Pill"
import { RefreshButton } from "@/ui/RefreshButton"
import { Segmented } from "@/ui/Segmented"
import { Skeleton } from "@/ui/Skeleton"
import { type Based, readAgain, useBoard, useConfirm, useConfirming } from "./api"
import { BaseBoard } from "./BaseBoard"
import { MovePickers } from "./base-move"
import { CardDialog } from "./CardDialog"
import { ClientsTable, ClientsTableLoading } from "./ClientsTable"
import { BaseFilters } from "./Filters"
import { ImportButton } from "./ImportButton"
import { clientMessages } from "./messages"
import { stageMessages } from "./messages-stages"
import { tableMessages } from "./messages-table"
import { StageMapDialog } from "./StageMapDialog"
import { useClients, type View } from "./store"

const ICONS: Record<Kind, typeof Handshake> = { deal: Handshake, lead: UserRoundPlus }
const VIEWS: Record<View, typeof Handshake> = { table: Rows3, board: Columns3 }

export function ClientsPage() {
  const m = useMessages(clientMessages)
  const kind = useClients((s) => s.kind)
  const pipeline = useClients((s) => s.pipeline[kind] ?? null)
  const board = useBoard(kind, pipeline)
  const view = useClients((s) => s.view)
  const sm = useMessages(stageMessages)
  const waiting = board.data?.kind === "base" ? board.data.unsorted.stages : 0
  const t = useMessages(tableMessages)
  const based = board.data?.kind === "base"
  // The board, its chips and "Which company is yours?" land in one frame, so none pushes another down.
  const owner = useOwner()
  const settled = board.data !== undefined && !owner.isPending
  return (
    <Page fill={view === "board"}>
      <PageHeader
        title={m.title}
        section="clients"
        intro={m.intro}
        compact
        actions={
          <>
            {based && <ImportButton />}
            {based && (
              <Button
                variant="ghost"
                size="sm"
                aria-label={waiting > 0 ? sm.mapWaiting(waiting) : undefined}
                onClick={() => useClients.getState().openMap("")}
                icon={<Columns3 className="size-4" aria-hidden />}
              >
                {sm.mapStages}
                {waiting > 0 && <Pill tone="warn">{waiting}</Pill>}
              </Button>
            )}
            {based && (
              <Segmented<View>
                size="md"
                label={t.view}
                value={view}
                onChange={(v) => useClients.getState().setView(v)}
                options={(["table", "board"] as const).map((v) => {
                  const Icon = VIEWS[v]
                  return { value: v, label: t[v], icon: <Icon className="size-4" aria-hidden /> }
                })}
              />
            )}
            <Segmented<Kind>
              label={m.kind}
              value={kind}
              onChange={(k) => useClients.getState().setKind(k)}
              labelClass=""
              options={KINDS.map((k) => {
                const Icon = ICONS[k]
                return { value: k, label: m.kinds[k], icon: <Icon className="size-4" aria-hidden /> }
              })}
            />
            <RefreshButton
              busy={board.isFetching}
              onClick={() => void readAgain()}
              label={m.readAgain}
              busyLabel={m.reading}
              className={cx((!based || board.error) && "invisible")}
            />
          </>
        }
      />
      {settled && board.data?.kind === "base" && (
        <Notices key={kind} read={board.data} kind={kind} settled={!board.isPlaceholderData} />
      )}
      <WhichCompany shown={settled} />
      <Body />
      <CardDialog />
      <StageMapDialog />
    </Page>
  )
}

/**
 * What stands between the owner and the board, one chip each so the board keeps its height: a CRM tool to install, CRM
 * stages to confirm, a pipeline the app cannot move.
 */
function Notices({ read, kind, settled }: { read: Based; kind: Kind; settled: boolean }) {
  const m = useMessages(clientMessages)
  const s = useMessages(stageMessages)
  const gap = useNeed(crmNeed())
  const waiting = useStagePrompt(read, kind, settled)
  const readOnly = useReadOnly(read)
  const confirm = useConfirm(kind)
  const confirming = useConfirming()
  // While another kind's board is still on screen its pipelines are not this kind's to confirm.
  const pending = settled
    ? unconfirmedOf(
        read.mapping,
        read.pipelines.filter((p) => p.account),
      )
    : []
  const suggestions = pending.reduce((n, p) => n + p.count, 0)
  const notices: Notice[] = []
  if (gap) {
    const tool = findTool(gap.tool)?.name ?? gap.tool
    notices.push({
      id: "crm",
      tone: "neutral",
      icon: <ToolIcon id={gap.tool} className="size-4 shrink-0" />,
      label: m.crmChip[gap.kind](tool),
      body: (
        <ToolNeeded gap={gap} inline>
          {m.crmWhy}
        </ToolNeeded>
      ),
    })
  }
  if (waiting > 0)
    notices.push({
      id: "stages",
      tone: "warn",
      icon: <ListChecks className="size-4 shrink-0" aria-hidden />,
      label: s.toConfirmChip(waiting),
      body: (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex max-w-[70ch] flex-col gap-1">
            <p className="font-medium text-ink">{s.toConfirm(waiting)}</p>
            <p className="text-ink-soft">{s.toConfirmBody}</p>
            {confirm.isSuccess && suggestions === 0 && <p className="text-ink-soft">{s.allConfirmed}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {suggestions > 0 && (
              <Button
                size="sm"
                variant="primary"
                busy={confirming}
                icon={<CheckCheck className="size-4" aria-hidden />}
                onClick={() => confirming || confirm.mutate(pending.map((p) => p.pipeline))}
              >
                {s.acceptEvery(suggestions)}
              </Button>
            )}
            <Button
              size="sm"
              variant={suggestions > 0 ? "ghost" : "primary"}
              icon={<ListChecks className="size-4" aria-hidden />}
              onClick={() => useClients.getState().openMap("")}
            >
              {s.confirmStages}
            </Button>
          </div>
          {confirm.error && suggestions > 0 && (
            <div className="basis-full">
              <ErrorNotice inline>{s.failed(confirm.error.message)}</ErrorNotice>
            </div>
          )}
        </div>
      ),
    })
  if (readOnly)
    notices.push({
      id: "read-only",
      tone: "neutral",
      icon: <Lock className="size-4 shrink-0" aria-hidden />,
      label: m.readOnlyChip,
      body: <p className="max-w-[80ch] text-ink-soft">{readOnly}</p>,
    })
  return <NoticeChips label={m.notices} notices={notices} />
}

/**
 * A CRM's stages are memo's guesses until the owner confirms them, and its cards wait in Unsorted until then. The first
 * read that brings such stages opens the dialog by itself, once per CRM and kind (every new CRM at once, one dialog);
 * the chip stays until none is left. Gives how many wait.
 */
function useStagePrompt(read: Based, kind: Kind, settled: boolean) {
  const crms = crmsOf(settled ? read.pipelines : [], read.mapping)
  const prompted = useClients((st) => st.prompted)
  const mapOn = useClients((st) => st.mapOn)
  // A card a link opened stays in front; the dialog waits for a visit with no card open.
  const card = useClients((st) => st.open)
  const fresh = [...crms]
    .filter(([key, c]) => c.waiting > 0 && !prompted.includes(`${kind}:${key}`))
    .map(([key]) => `${kind}:${key}`)
    .join("\n")
  useEffect(() => {
    if (fresh && mapOn === null && card === null) useClients.getState().prompt(fresh.split("\n"))
  }, [fresh, mapOn, card])
  return [...crms.values()].reduce((n, c) => n + c.waiting, 0)
}

/**
 * Why a CRM's cards stay put, in words: its CLI is missing, too old or only reads, or memo names none the app can run.
 * Read from every card, not the filtered ones, so the chip does not come and go above the search box while the owner
 * types.
 */
function useReadOnly(read: Based): string | null {
  const m = useMessages(clientMessages)
  const pipeline = read.pipelines.find((p) => p.movable.kind === "no" && read.cards.some((c) => c.pipeline === p.ref))
  if (pipeline?.movable.kind !== "no") return null
  const why = pipeline.movable.why
  const tool = pipeline.account ? crmToolOf(pipeline.account.provider)?.name : undefined
  return tool && why === "crmCliMissing"
    ? m.readOnlyInstall(tool)
    : tool && why === "crmCliOld"
      ? m.readOnlyUpdate(tool)
      : tool && why === "crmNoMoves"
        ? m.readOnlyNoMoves(tool)
        : m.readOnly
}

function Body() {
  const m = useMessages(clientMessages)
  const kind = useClients((s) => s.kind)
  const pipeline = useClients((s) => s.pipeline[kind] ?? null)
  const { data, error, isPending, isFetching } = useBoard(kind, pipeline)
  const owner = useOwner()

  if (error) {
    return (
      <PageError raw={error.message} what="Reading clients" busy={isFetching} onRetry={() => void readAgain()}>
        {m.readFailed}
      </PageError>
    )
  }
  if (isPending || !data || owner.isPending) return <Loading />
  if (data.kind === "missing" || data.kind === "old") {
    const gap = gapFromRead(data)
    return gap && <ToolNeeded gap={gap} />
  }
  if (data.kind === "base" && data.cards.length === 0) {
    return <Empty kind={kind} synced={data.pipelines.some((p) => p.account !== null)} />
  }
  if (data.pipelines.length === 0) {
    return <EmptyState title={m.none[kind]}>{m.noneBody[kind]}</EmptyState>
  }
  return <BaseLoaded read={data} kind={kind} />
}

function BaseLoaded({ read, kind }: { read: Based; kind: Kind }) {
  const m = useMessages(clientMessages)
  const view = useClients((s) => s.view)
  const query = useClients((s) => s.query)
  const pipelines = useClients((s) => s.pipelines)
  const accounts = useClients((s) => s.accounts)
  const shown = read.cards.filter((c) => inScope(c, pipelines, accounts) && matches(c, query))
  const filtered = query.trim() !== "" || pipelines.length > 0 || accounts.length > 0
  return (
    <>
      <BaseFilters read={read} shown={shown} />
      {read.more && <p className="-mt-[0.6rem] text-[0.9rem] text-ink-soft">{m.more(read.cards.length)}</p>}
      {filtered && shown.length === 0 && (
        <p className="-mt-[0.6rem] text-[0.9rem] text-ink-soft">
          {m.noMatch}{" "}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => useClients.setState({ query: "", pipelines: [], accounts: [] })}
          >
            {m.clear}
          </Button>
        </p>
      )}
      {view === "table" ? (
        <ClientsTable read={read} kind={kind} cards={shown} />
      ) : (
        <BaseBoard read={read} kind={kind} cards={shown} filtered={filtered} />
      )}
      <MovePickers read={read} kind={kind} cards={read.cards} />
    </>
  )
}

/** No card of this kind yet: the three reasons that is so without anything being broken, each with its way out. */
function Empty({ kind, synced }: { kind: Kind; synced: boolean }) {
  const m = useMessages(clientMessages)
  const t = useMessages(tableMessages)
  const other = KINDS.find((k) => k !== kind) ?? kind
  return (
    <EmptyState title={m.none[kind]}>
      <div className="mt-[0.7rem] flex flex-wrap items-center gap-3">
        <p>{t.notImported}</p>
        <ImportButton />
      </div>
      {synced && <p className="mt-[0.7rem]">{t.emptyScope}</p>}
      <div className="mt-[0.7rem] flex flex-wrap items-center gap-3">
        <p>{t.elsewhere[kind]}</p>
        <Button size="sm" variant="secondary" onClick={() => useClients.getState().setKind(other)}>
          {t.showOther[kind]}
        </Button>
      </div>
    </EmptyState>
  )
}

/** The filters and the columns at their final size, so nothing below moves when memo answers. */
function Loading() {
  const m = useMessages(clientMessages)
  const kind = useClients((s) => s.kind)
  const table = useClients((s) => s.view === "table")
  return table ? (
    <>
      <div className="flex flex-col gap-[0.7rem]">
        <Skeleton className="h-[2.8rem] w-full" />
        <Skeleton className="h-[1.9rem] w-[22rem]" />
      </div>
      <ClientsTableLoading kind={kind} label={m.reading} />
    </>
  ) : (
    <>
      <div className="flex flex-col gap-[0.7rem]">
        <Skeleton className="h-[2.8rem] w-full" label={m.reading} />
        <Skeleton className="h-[1.9rem] w-[22rem]" />
      </div>
      <div className="grid min-h-[22rem] flex-1 grid-cols-[repeat(5,minmax(12rem,1fr))] gap-[0.75rem] overflow-hidden xl:gap-[1rem]">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex min-h-[22rem] flex-col rounded-rack border border-line-strong bg-app">
            <div className="flex min-h-[3rem] items-center border-line border-b px-[0.9rem]">
              <Skeleton className="h-[1rem] w-[60%]" />
            </div>
            <div className="flex flex-col gap-[0.8rem] p-[0.9rem]">
              <Skeleton className="h-[3.4rem] w-full" />
              <Skeleton className="h-[3.4rem] w-full" />
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
