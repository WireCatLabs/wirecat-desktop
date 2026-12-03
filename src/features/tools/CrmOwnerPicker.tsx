import { CheckCircle2 } from "lucide-react"
import { type ReactNode, useId, useState } from "react"
import type { CatalogTool } from "@/domain/catalog"
import { type Owner, type OwnerProblem, ownerName, ownerProblem } from "@/domain/crm-owner"
import { useMessages } from "@/i18n"
import { errorText } from "@/shared/errors"
import { useTools } from "@/shared/tools-store"
import { Button } from "@/ui/Button"
import { Radio } from "@/ui/Checkbox"
import { Collapse } from "@/ui/Collapse"
import { cx } from "@/ui/cx"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { useFieldError } from "@/ui/FieldError"
import { Pill } from "@/ui/Pill"
import { Skeleton } from "@/ui/Skeleton"
import { useCrmOwnerSet, useCrmOwners } from "./api"
import { crmOwnerMessages } from "./messages-crm-owner"

type Failure = { problem: OwnerProblem; raw: string | null }

const failureOf = (f: { message: string; code: string | null; reason: string | null }): Failure => {
  const problem = ownerProblem(f)
  return { problem, raw: problem === "failed" ? f.message : null }
}

/**
 * The CRM account's owners, for the person to say which one is them (NEED-2966 A). Nothing is chosen for them: the
 * list starts with no choice unless the profile already names one, and Save without a choice asks for one.
 */
export function CrmOwnerPicker(props: {
  tool: CatalogTool
  profile: string
  /** The owner the profile names now; null while none is, undefined while it is read. */
  current: Owner | null | undefined
  /** The next step once saved, such as Sync now. */
  after?: ReactNode
  /** Read the list again on mount and wait for it: right after a sign-in, a cached list may be another key's. */
  fresh?: boolean
}) {
  const { tool, profile, current, after, fresh = false } = props
  const m = useMessages(crmOwnerMessages)
  const group = useId()
  const listed = useCrmOwners(tool.id, profile, fresh)
  const save = useCrmOwnerSet(tool.id, profile)
  const [picked, setChosen] = useState<string | null | undefined>(undefined)
  const need = useFieldError(group)

  const ready = !fresh || listed.isFetchedAfterMount
  const answer = ready ? listed.data : undefined
  const listedIds = answer?.result === "listed" ? answer.owners.map((o) => o.id) : []
  // Until the person picks, the choice is the profile's own owner, and only while the list still has it: an owner
  // made inactive is still named by the profile, and Save would send it again.
  const own = current && listedIds.includes(current.id) ? current.id : null
  const chosen = picked === undefined ? own : picked
  const listFailure: Failure | null = !ready
    ? null
    : listed.error
      ? { problem: "failed", raw: errorText(listed.error) }
      : answer?.result === "failed"
        ? failureOf(answer)
        : null
  const owners = answer?.result === "listed" && current !== undefined ? answer.owners : null
  const partial = answer?.result === "listed" && answer.partial
  const result = save.data
  const saved = result?.result === "saved" ? result.owner : null
  const setFailure: Failure | null = save.error
    ? { problem: "failed", raw: errorText(save.error) }
    : result?.result === "failed"
      ? failureOf(result)
      : null

  const submit = () => {
    if (chosen === null) return need.fail(m.pick)
    save.mutate(chosen, {
      onSuccess: (r) => {
        if (r.result === "failed" && ownerProblem(r) === "unknown") setChosen(null)
      },
    })
  }

  return (
    <div className="flex w-full flex-col gap-3 text-left">
      <p className="max-w-[65ch] text-[0.95rem] leading-snug text-ink-soft">{m.lead(tool.name)}</p>
      {listFailure ? (
        <Problem failure={listFailure} tool={tool} onRetry={() => void listed.refetch()} />
      ) : owners === null ? (
        <ul className="flex flex-col gap-1.5" aria-busy>
          {[0, 1, 2].map((i) => (
            <li key={i} className="rounded-control border border-line px-3 py-2">
              <Skeleton chars={24} label={i === 0 ? m.loading : undefined} />
            </li>
          ))}
        </ul>
      ) : owners.length === 0 ? (
        <ErrorNotice
          tone="warn"
          action={
            <Button size="sm" variant="secondary" onClick={() => void listed.refetch()}>
              {m.readAgain}
            </Button>
          }
        >
          {m.empty(tool.name)}
        </ErrorNotice>
      ) : (
        <div>
          {partial && (
            <ErrorNotice tone="warn" className="mb-2">
              {m.partial(tool.name, owners.length)}
            </ErrorNotice>
          )}
          <div
            id={group}
            role="radiogroup"
            aria-label={m.listLabel(tool.name)}
            {...need.field}
            className="flex max-h-[18rem] flex-col gap-1.5 overflow-y-auto p-0.5"
          >
            {owners.map((o) => (
              <OwnerOption
                key={o.id}
                owner={o}
                name={group}
                checked={chosen === o.id}
                current={current?.id === o.id}
                onChoose={() => {
                  setChosen(o.id)
                  need.clear()
                }}
              />
            ))}
          </div>
          {need.hint}
        </div>
      )}
      <Collapse open={setFailure !== null}>{setFailure && <Problem failure={setFailure} tool={tool} />}</Collapse>
      <Collapse open={saved !== null && !save.isPending}>
        {saved && (
          <div className="flex flex-col gap-2">
            <p role="status" className="flex items-start gap-2 text-[0.95rem] font-medium text-ink">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
              <span>{m.saved(ownerName(saved))}</span>
            </p>
            {after}
          </div>
        )}
      </Collapse>
      {owners && owners.length > 0 && (
        <Button size="sm" className="self-start" onClick={submit} busy={save.isPending}>
          {save.isPending ? m.saving : m.save}
        </Button>
      )}
    </div>
  )
}

function OwnerOption(props: { owner: Owner; name: string; checked: boolean; current: boolean; onChoose: () => void }) {
  const { owner, name, checked, current, onChoose } = props
  const m = useMessages(crmOwnerMessages)
  const id = useId()
  return (
    <label
      htmlFor={id}
      className={cx(
        "flex cursor-pointer items-center gap-3 rounded-control border px-3 py-2 transition-colors duration-(--motion-fast)",
        checked ? "border-brand bg-brand-soft" : "border-line hover:bg-app-3",
      )}
    >
      <Radio id={id} name={name} value={owner.id} checked={checked} onChange={onChoose} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[0.95rem] font-medium text-ink">{ownerName(owner)}</span>
        {owner.name && owner.email && <span className="truncate text-[0.85rem] text-ink-soft">{owner.email}</span>}
      </span>
      {current && (
        <Pill size="sm" tone="brand">
          {m.current}
        </Pill>
      )}
    </label>
  )
}

function Problem({ failure, tool, onRetry }: { failure: Failure; tool: CatalogTool; onRetry?: () => void }) {
  const m = useMessages(crmOwnerMessages)
  const install = (word: (tool: string) => string) => (
    <Button size="sm" variant="secondary" onClick={() => useTools.getState().install(tool.id, { check: true })}>
      {word(tool.name)}
    </Button>
  )
  const action =
    failure.problem === "tooOld" ? (
      install(m.update)
    ) : failure.problem === "missing" ? (
      install(m.install)
    ) : onRetry && failure.problem !== "signedOut" ? (
      <Button size="sm" variant="secondary" onClick={onRetry}>
        {m.readAgain}
      </Button>
    ) : undefined
  return (
    <ErrorNotice raw={failure.raw} action={action ?? null}>
      {m.problem[failure.problem](tool.name)}
    </ErrorNotice>
  )
}
