import { useMutation } from "@tanstack/react-query"
import { Check, Pencil, X } from "lucide-react"
import { type ReactNode, useId, useState } from "react"
import { relationActions, roleLabel, standingOf } from "@/domain/relationships"
import { useLang, useMessages } from "@/i18n"
import type { Related, RelationLine } from "@/platform/bindings"
import { platform } from "@/platform/bridge"
import { Button } from "@/ui/Button"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { Select } from "@/ui/Select"
import { errorText } from "./errors"
import { relationMessages } from "./messages-relations"
import { roleWords } from "./messages-roles"
import { queryClient } from "./query"
import { sourceOf } from "./SourceIcon"
import { StandingPill } from "./StandingPill"

/** The company page and the person page read under this key, so a decision on either shows on both. */
export const BUSINESS_KEY = ["business"] as const

const NONE = "__none"

type Change = { op: "confirm" | "end" | "reject" } | { op: "role"; role: string | null }

/** Clients cards show a deal's people with their roles, so a decision here refreshes them too. */
const CLIENTS_KEY = ["clients"] as const

async function apply(reference: string, change: Change): Promise<unknown> {
  if (change.op === "role") {
    // A proposal is approved before its role is set, so a refused role still answers with the approval done.
    const edited = await platform.memoryRelationEdit(reference, change.role)
    if (edited.error) throw new Error(edited.error)
    return edited
  }
  if (change.op === "reject") return platform.memoryRelationRemove(reference)
  return platform.relationAct(reference, change.op)
}

/**
 * People or companies with each relationship to them: its role, the job title a source gave, how it stands and who
 * says so, and what the owner can do with it. `roles` are the roles the owner may pick, none for a kind without them.
 */
export function RelatedList({
  items,
  roles,
  open,
  openLabel,
  detail,
}: {
  items: readonly Related[]
  roles: readonly string[]
  open?: (ref: string) => void
  openLabel?: (name: string) => string
  /** A line under the name, such as a deal's stage and amount. */
  detail?: (item: Related) => ReactNode
}) {
  return (
    <ul className="flex flex-col rounded-inset border border-line">
      {items.map((item) => (
        <li
          key={item.ref}
          className="flex min-w-0 flex-col gap-[0.35rem] border-line px-[0.8rem] py-[0.6rem] not-first:border-t"
        >
          <Name item={item} {...(open ? { open } : {})} {...(openLabel ? { openLabel } : {})} />
          {detail?.(item)}
          {item.lines.map((line, at) => (
            <Line key={line.ref ?? `${line.kind}-${at}`} line={line} name={item.name ?? item.ref} roles={roles} />
          ))}
        </li>
      ))}
    </ul>
  )
}

function Name({
  item,
  open,
  openLabel,
}: {
  item: Related
  open?: (ref: string) => void
  openLabel?: (name: string) => string
}) {
  const name = item.name ?? item.ref
  if (!open) return <span className="selectable min-w-0 truncate font-medium">{name}</span>
  return (
    <button
      type="button"
      onClick={() => open(item.ref)}
      aria-label={openLabel?.(name)}
      className="min-w-0 cursor-pointer self-start truncate rounded-rack text-left font-medium hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
    >
      {name}
    </button>
  )
}

function Line({ line, name, roles }: { line: RelationLine; name: string; roles: readonly string[] }) {
  const m = useMessages(relationMessages)
  const words = useMessages(roleWords)
  const lang = useLang()
  const [editing, setEditing] = useState(false)
  const save = useMutation({
    mutationFn: (change: Change) => apply(line.ref ?? "", change),
    onSuccess: () => setEditing(false),
    onSettled: () => {
      void queryClient().invalidateQueries({ queryKey: BUSINESS_KEY })
      void queryClient().invalidateQueries({ queryKey: CLIENTS_KEY })
    },
  })
  const decide = (change: Change) => {
    if (!save.isPending) save.mutate(change)
  }
  const standing = standingOf(line.standing)
  const can = relationActions(line.standing, line.ref)
  const busy = save.isPending ? save.variables?.op : null
  const said = [
    line.role ? roleLabel(line.role, [], words, lang) : (m.kinds[line.kind] ?? line.kind),
    line.position,
    line.account ? m.from(sourceOf(line.account.split(":")[0] ?? line.account).name) : null,
    line.endsAt ? m.until(new Date(line.endsAt).toLocaleDateString(lang, { dateStyle: "medium" })) : null,
  ].filter(Boolean)
  return (
    <div className="flex min-w-0 flex-col gap-[0.4rem]">
      <div className="flex min-w-0 flex-wrap items-center gap-x-[0.6rem] gap-y-[0.3rem] text-[0.92rem]">
        <span className="min-w-0 text-ink-soft">{said.join(" · ")}</span>
        {standing && <StandingPill standing={standing} />}
        <span className="ml-auto flex flex-wrap items-center gap-[0.4rem]">
          {can.confirm && (
            <Button
              size="sm"
              icon={<Check className="size-4" aria-hidden />}
              busy={busy === "confirm"}
              onClick={() => decide({ op: "confirm" })}
            >
              {m.confirm}
            </Button>
          )}
          {can.reject && (
            <Button
              size="sm"
              icon={<X className="size-4" aria-hidden />}
              busy={busy === "reject"}
              onClick={() => decide({ op: "reject" })}
            >
              {m.reject}
            </Button>
          )}
          {can.role && roles.length > 0 && !editing && (
            <Button size="sm" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditing(true)}>
              {m.changeRole}
            </Button>
          )}
          {can.end && (
            <Button size="sm" busy={busy === "end"} title={m.endTitle} onClick={() => decide({ op: "end" })}>
              {m.end}
            </Button>
          )}
        </span>
      </div>
      {editing && (
        <RoleEdit
          name={name}
          current={line.role}
          roles={roles}
          busy={busy === "role"}
          onSave={(role) => decide({ op: "role", role })}
          onCancel={() => setEditing(false)}
        />
      )}
      {save.isError && (
        <ErrorNotice inline raw={errorText(save.error)}>
          {m.failed}
        </ErrorNotice>
      )}
    </div>
  )
}

function RoleEdit(props: {
  name: string
  current: string | null
  roles: readonly string[]
  busy: boolean
  onSave: (role: string | null) => void
  onCancel: () => void
}): ReactNode {
  const m = useMessages(relationMessages)
  const words = useMessages(roleWords)
  const lang = useLang()
  const id = useId()
  const [role, setRole] = useState(props.current ?? NONE)
  const known = props.current && !props.roles.includes(props.current) ? [props.current] : []
  const options = [
    { value: NONE, label: m.noRole },
    ...[...props.roles, ...known].map((r) => ({ value: r, label: roleLabel(r, [], words, lang) })),
  ]
  return (
    <form
      className="reveal flex flex-wrap items-center gap-[0.5rem]"
      onSubmit={(e) => {
        e.preventDefault()
        props.onSave(role === NONE ? null : role)
      }}
    >
      <Select
        id={id}
        size="sm"
        aria-label={m.roleLabel(props.name)}
        value={role}
        onChange={setRole}
        options={options}
      />
      <Button size="sm" type="submit" busy={props.busy}>
        {m.save}
      </Button>
      <Button size="sm" variant="ghost" onClick={props.onCancel}>
        {m.cancel}
      </Button>
    </form>
  )
}
