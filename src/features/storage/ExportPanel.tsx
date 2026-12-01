import { CircleCheck, FileUp, FolderOpen, ListChecks, LoaderCircle, Upload } from "lucide-react"
import { useEffect, useId } from "react"
import { useMessages } from "@/i18n"
import { RECORDS_TOO_OLD } from "@/platform/records-schemas"
import { ToolNeeded } from "@/shared/ToolNeeded"
import { useTools } from "@/shared/tools-store"
import { AutoHeight } from "@/ui/AutoHeight"
import { Button } from "@/ui/Button"
import { Collapse } from "@/ui/Collapse"
import { cx } from "@/ui/cx"
import { invalidBorder, useFieldError } from "@/ui/FieldError"
import { fieldClass } from "@/ui/field"
import { SectionTitle } from "@/ui/SectionTitle"
import { IMPORT_ACCOUNT, isTelegramExport, kindRead, suggestedName, useExport } from "./export-store"
import { exportMessages } from "./messages-export"
import { importMessages } from "./messages-import"
import { Counts, Lines } from "./ReceiptParts"

type M = typeof exportMessages.en

const REGION = /^[a-z]{2}$/i

export function ExportPanel() {
  const m = useMessages(exportMessages)
  const mi = useMessages(importMessages)
  const s = useExport()
  const { choose, pick, check, run } = useExport.getState()
  const accountId = useId()
  const accountHelpId = useId()
  const pathId = useId()
  const importId = useId()
  const meId = useId()
  const regionId = useId()
  const noAccount = useFieldError(accountId)
  const noPath = useFieldError(pathId)
  const noImport = useFieldError(importId)
  const badRegion = useFieldError(regionId)
  const clearImport = noImport.clear
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new check answers the old complaint
  useEffect(() => clearImport(), [s.checked, clearImport])

  const account = s.account.trim()
  const accountOk = IMPORT_ACCOUNT.test(account)
  const checked = s.checked?.kind === "receipt" ? s.checked.receipt : null
  const suggestion = suggestedName(s.path, kindRead(checked))
  const canImport = checked !== null && checked.created + checked.updated + checked.deleted > 0
  const region = s.options.region?.trim() ?? ""
  const telegram = isTelegramExport(s.path)
  const locked = s.busy !== null
  const askCheck = () => {
    if (!s.path || telegram) return noPath.fail(telegram ? m.telegramNoRun : m.pathNeeded)
    if (!accountOk) return noAccount.fail(account === "" ? m.accountNeeded : m.accountInvalid)
    if (region !== "" && !REGION.test(region)) return badRegion.fail(m.regionInvalid)
    check()
  }
  const askImport = () => {
    if (!canImport) return noImport.fail(s.checked ? mi.nothingToImport : m.checkFirst)
    run()
  }

  return (
    <section aria-labelledby="export-title" className="rounded-rack border border-line-strong bg-app">
      <div className="border-line border-b px-[1.3rem] py-[0.9rem]">
        <SectionTitle id="export-title">{m.title}</SectionTitle>
        <p className="mt-0.5 max-w-[80ch] text-[0.9rem] text-ink-dim">{m.intro}</p>
      </div>

      <div className="flex flex-col gap-3 px-[1.3rem] py-[0.9rem]">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            id={pathId}
            size="sm"
            aria-describedby={noPath.error ? `${pathId}-error` : undefined}
            onClick={() => {
              noPath.clear()
              pick(false)
            }}
            disabled={s.busy !== null}
            icon={<FileUp className="size-4" aria-hidden />}
          >
            {m.chooseFile}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              noPath.clear()
              pick(true)
            }}
            disabled={s.busy !== null}
            icon={<FolderOpen className="size-4" aria-hidden />}
          >
            {m.chooseFolder}
          </Button>
          <span className="selectable min-w-0 truncate font-mono text-[0.85rem] text-ink-soft">
            {s.path ?? m.noPath}
          </span>
        </div>
        {noPath.hint}
        <Collapse open={telegram}>
          <TelegramHint path={s.path ?? ""} m={m} />
        </Collapse>

        <div className="flex flex-col gap-1">
          <label htmlFor={accountId} className="text-[0.9rem] font-medium">
            {m.account}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id={accountId}
              value={s.account}
              onChange={(e) => {
                choose({ account: e.target.value })
                noAccount.clear()
              }}
              placeholder={m.accountExample}
              readOnly={locked}
              spellCheck={false}
              aria-describedby={noAccount.error ? `${accountId}-error ${accountHelpId}` : accountHelpId}
              aria-invalid={noAccount.error !== null || (account !== "" && !accountOk)}
              className={cx(fieldClass, invalidBorder, "max-w-[22rem] font-mono")}
            />
            {suggestion && account !== `import:${suggestion}` && (
              <Button
                size="sm"
                variant="ghost"
                disabled={locked}
                onClick={() => {
                  choose({ account: `import:${suggestion}` })
                  noAccount.clear()
                }}
              >
                {m.suggest(suggestion)}
              </Button>
            )}
          </div>
          {noAccount.hint}
          <p id={accountHelpId} className="max-w-[80ch] text-[0.85rem] text-ink-dim">
            {account !== "" && !accountOk ? m.accountInvalid : m.accountHelp}
          </p>
        </div>

        <Collapse open={s.asked.dateOrder}>
          <fieldset className="flex flex-col gap-1" disabled={locked}>
            <legend className="text-[0.9rem] font-medium">{m.dateOrder}</legend>
            <div className="flex flex-wrap gap-4 text-[0.9rem]">
              {(["dmy", "mdy"] as const).map((order) => (
                <label key={order} className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="export-date-order"
                    checked={s.options.dateOrder === order}
                    onChange={() => choose({ options: { dateOrder: order } })}
                  />
                  {order === "dmy" ? m.dayFirst : m.monthFirst}
                </label>
              ))}
            </div>
          </fieldset>
        </Collapse>
        <Collapse open={s.asked.me}>
          <div className="flex flex-col gap-1">
            <label htmlFor={meId} className="text-[0.9rem] font-medium">
              {m.me}
            </label>
            <input
              id={meId}
              value={s.options.me ?? ""}
              onChange={(e) => choose({ options: { me: e.target.value } })}
              readOnly={locked}
              spellCheck={false}
              aria-describedby={`${meId}-help`}
              className={cx(fieldClass, "max-w-[22rem]")}
            />
            <p id={`${meId}-help`} className="max-w-[80ch] text-[0.85rem] text-ink-dim">
              {m.meHelp}
            </p>
          </div>
        </Collapse>
        <Collapse open={s.asked.region}>
          <div className="flex flex-col gap-1">
            <label htmlFor={regionId} className="text-[0.9rem] font-medium">
              {m.region}
            </label>
            <input
              id={regionId}
              value={s.options.region ?? ""}
              onChange={(e) => {
                choose({ options: { region: e.target.value } })
                badRegion.clear()
              }}
              maxLength={2}
              readOnly={locked}
              spellCheck={false}
              aria-describedby={`${regionId}-help`}
              aria-invalid={badRegion.error !== null}
              className={cx(fieldClass, invalidBorder, "w-[5rem] font-mono")}
            />
            {badRegion.hint}
            <p id={`${regionId}-help`} className="max-w-[80ch] text-[0.85rem] text-ink-dim">
              {m.regionHelp}
            </p>
          </div>
        </Collapse>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            onClick={askCheck}
            disabled={s.busy !== null}
            icon={<ListChecks className="size-4" aria-hidden />}
          >
            {m.check}
          </Button>
          <Button
            id={importId}
            size="sm"
            variant="primary"
            aria-describedby={noImport.error ? `${importId}-error` : undefined}
            onClick={askImport}
            disabled={s.busy !== null}
            icon={<Upload className="size-4" aria-hidden />}
          >
            {m.import}
          </Button>
          {(s.busy === "check" || s.busy === "import") && (
            <span role="status" className="flex items-center gap-1.5 text-[0.9rem] text-ink-soft">
              <LoaderCircle className="size-4 animate-spin text-brand" aria-hidden />
              {s.busy === "check" ? m.checking : m.importing}
            </span>
          )}
        </div>
        {noImport.hint}
        <AutoHeight swap={s.checked ?? s.imported}>
          <Result m={m} />
        </AutoHeight>
      </div>
      {s.error && (
        <p role="alert" className="border-line border-t px-[1.3rem] py-[0.9rem] text-[0.95rem] text-bad">
          {s.error}
        </p>
      )}
    </section>
  )
}

/** The line is pasted into a shell: single quotes keep `$(`, backticks and `"` in a file name from running. */
const shellQuoted = (path: string) => `'${path.replaceAll("'", `'\\''`)}'`

function TelegramHint({ path, m }: { path: string; m: M }) {
  return (
    <div role="note" className="flex flex-col gap-1 rounded-inset border border-line bg-app-2 px-3 py-2 text-[0.9rem]">
      <p className="text-ink-soft">{m.telegram}</p>
      <code className="selectable font-mono text-ink">{`tg <profile> import ${shellQuoted(path)}`}</code>
    </div>
  )
}

function Result({ m }: { m: M }) {
  const mi = useMessages(importMessages)
  const { checked, imported, checkedWith } = useExport()
  const version = useTools((t) => t.installs.memo?.[0]?.version ?? null)
  const outcome = imported ?? checked
  if (!outcome) return <p className="text-[0.95rem] text-ink-soft">{m.checkFirst}</p>
  if (outcome.kind === "failed") {
    if (outcome.message === RECORDS_TOO_OLD)
      return <ToolNeeded inline gap={{ kind: "old", tool: "memo", version, need: null }} />
    if (outcome.param === "--date-order" && !checkedWith?.options.dateOrder)
      return (
        <p role="status" className="text-[0.95rem] text-ink-soft">
          {m.dateOrder}
        </p>
      )
    return (
      <p role="alert" className="text-[0.95rem] text-bad">
        {m.failed(outcome.message)}
      </p>
    )
  }
  const r = outcome.receipt
  const kind = kindRead(r)
  const notices = [
    ...(r.export ?? []),
    ...(r.vcard ?? []).map((n) => ({ file: m.card(n.card), line: undefined, message: n.message })),
  ]
  return (
    <div role="status" className="flex flex-col gap-2">
      {kind && <p className="text-[0.9rem] text-ink-soft">{m.readAs(m.kinds[kind])}</p>}
      <p className="flex items-center gap-1.5 text-[0.95rem]">
        {imported && <CircleCheck className="size-4 text-good" aria-hidden />}
        {imported ? mi.done : r.refused > 0 ? mi.checkedRefused(r.refused) : mi.checkedClean}
      </p>
      <Counts r={r} m={mi} lead={imported ? null : mi.wouldBe} />
      <Lines title={mi.problems} lines={r.errors} m={mi} bad />
      <Lines title={mi.waitingList} lines={r.waiting} m={mi} />
      {notices.length > 0 && (
        <div>
          <h3 className="text-[0.9rem] font-medium">{m.notices}</h3>
          <ul className="mt-1 flex flex-col gap-0.5 text-[0.9rem]">
            {notices.slice(0, 50).map((n, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: two notices of one line differ only by their place
              <li key={i} className="flex flex-wrap gap-x-2">
                <span className="font-mono text-ink-dim">{n.line ? `${n.file}:${n.line}` : n.file}</span>
                <span className="text-ink-soft">{n.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {r.time_zone && <p className="text-[0.85rem] text-ink-dim">{m.timeZone(r.time_zone)}</p>}
      {r.proposed.length > 0 && <p className="text-[0.9rem] text-ink-soft">{mi.proposed(r.proposed.length)}</p>}
      {r.truncated && <p className="text-[0.85rem] text-ink-dim">{mi.truncated}</p>}
    </div>
  )
}
