import { Plus } from "lucide-react"
import { useEffect, useId, useState } from "react"
import { useLang, useMessages } from "@/i18n"
import type { OwnCompany } from "@/platform/bindings"
import { platform } from "@/platform/bridge"
import { Button } from "@/ui/Button"
import { cx } from "@/ui/cx"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { invalidBorder, useFieldError } from "@/ui/FieldError"
import { fieldClass } from "@/ui/field"
import { Pill } from "@/ui/Pill"
import { Select } from "@/ui/Select"
import { refusalText, useOwnerWrite } from "./api"
import { ROLES, type Role, yourDataMessages } from "./messages"
import { AboutField, Saved } from "./parts"

const NONE = ""
const isRole = (r: string | null): r is Role => (ROLES as readonly (string | null)[]).includes(r)
const DOMAIN = /^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+\.?$/u

/** The first own company: name, domains, the owner's role and position, and the text about it. */
export function CompanyFields({ company }: { company: OwnCompany }) {
  const m = useMessages(yourDataMessages)
  const lang = useLang()
  const nameId = useId()
  const positionId = useId()
  const roleId = useId()
  const fromCrm = company.ownBy === "crm"
  const savedRole = isRole(company.role) ? company.role : NONE
  const saved = {
    name: company.name,
    role: savedRole,
    position: company.position ?? "",
    text: company.about?.text ?? "",
  }
  const [draft, setDraft] = useState(saved)
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new read replaces the drafts only when wcat's values changed
  useEffect(() => setDraft(saved), [saved.name, saved.role, saved.position, saved.text, company.about?.revision])
  const truncated = company.about?.truncated ?? false
  const nameChanged = !fromCrm && draft.name.trim() !== saved.name
  const roleChanged = draft.role !== saved.role && draft.role !== NONE
  const positionChanged = draft.position.trim() !== saved.position && draft.position.trim() !== ""
  const textChanged = !truncated && draft.text !== saved.text
  const changed = nameChanged || roleChanged || positionChanged || textChanged
  const need = useFieldError(nameId, { live: { problem: draft.name.trim() === "" ? m.companyNameEmpty : null } })

  const save = useOwnerWrite(async () => {
    if (nameChanged) await platform.ownerCompanyRename(company.ref, draft.name.trim())
    if (roleChanged || positionChanged || textChanged)
      await platform.ownerCompanyUpdate(company.ref, {
        role: roleChanged ? draft.role : null,
        position: positionChanged ? draft.position.trim() : null,
        text: textChanged ? draft.text : null,
        revision: textChanged ? (company.about?.revision ?? null) : null,
      })
  })
  const onSave = () => {
    if (draft.name.trim() === "") return need.fail()
    if (!changed) return need.fail(m.unchanged)
    save.mutate(undefined)
  }

  return (
    <>
      <label htmlFor={nameId} className="flex max-w-[28rem] flex-col gap-1 text-[0.9rem] text-ink-soft">
        {m.companyName}
        <input
          id={nameId}
          {...need.field}
          value={draft.name}
          readOnly={fromCrm}
          aria-describedby={cx(need.field["aria-describedby"], fromCrm && `${nameId}-crm`) || undefined}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          className={cx(fieldClass, invalidBorder, fromCrm && "text-ink-soft")}
        />
        {fromCrm && (
          <span id={`${nameId}-crm`} className="text-[0.85rem] text-ink-dim">
            {m.fromCrm}
          </span>
        )}
      </label>
      {need.hint}
      <Domains company={company} />
      <div className="flex flex-wrap gap-3">
        <div className="flex min-w-[10rem] flex-col gap-1 text-[0.9rem] text-ink-soft">
          <span id={roleId}>{m.role}</span>
          <Select<string>
            aria-labelledby={roleId}
            size="sm"
            value={draft.role}
            onChange={(role) => setDraft({ ...draft, role })}
            options={[
              ...(savedRole === NONE ? [{ value: NONE, label: m.roleNone }] : []),
              ...ROLES.map((r) => ({ value: r, label: m.roles[r] })),
            ]}
          />
        </div>
        <label htmlFor={positionId} className="flex min-w-[12rem] flex-1 flex-col gap-1 text-[0.9rem] text-ink-soft">
          {m.position}
          <input
            id={positionId}
            value={draft.position}
            placeholder={m.positionPlaceholder}
            onChange={(e) => setDraft({ ...draft, position: e.target.value })}
            className={cx(fieldClass, "max-w-[20rem]")}
          />
        </label>
      </div>
      <AboutField
        label={m.aboutCompany}
        hint={m.aboutCompanyHint}
        value={draft.text}
        onChange={(text) => setDraft({ ...draft, text })}
        truncated={truncated}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="primary" busy={save.isPending} onClick={onSave}>
          {save.isPending ? m.saving : m.save}
        </Button>
        <Saved shown={save.isSuccess && !changed} />
      </div>
      {save.error && <ErrorNotice inline>{m.failed(refusalText(lang, save.error))}</ErrorNotice>}
    </>
  )
}

/** wcat adds domains and has no command to take one away yet, so a chip has no remove button. */
function Domains({ company }: { company: OwnCompany }) {
  const m = useMessages(yourDataMessages)
  const lang = useLang()
  const id = useId()
  const labelId = useId()
  const [typed, setTyped] = useState("")
  const add = useOwnerWrite((domain: string) =>
    platform.ownerCompanyUpdate(company.ref, {
      domains: [domain],
      role: null,
      position: null,
      text: null,
      revision: null,
    }),
  )
  const problem = typed.trim() === "" ? m.domainEmpty : DOMAIN.test(typed.trim()) ? null : m.domainBad
  const need = useFieldError(id, { live: { problem } })
  const submit = () => {
    if (add.isPending) return
    if (problem) return need.fail()
    add.mutate(typed.trim(), { onSuccess: () => setTyped("") })
  }
  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className="text-[0.9rem] text-ink-soft">
        {m.domains}
      </span>
      {company.domains.length === 0 ? (
        <p className="text-[0.85rem] text-ink-dim">{m.noDomains}</p>
      ) : (
        <ul aria-labelledby={labelId} className="flex flex-wrap gap-1.5">
          {company.domains.map((d) => (
            <li key={d}>
              <Pill>
                <span className="selectable font-mono">{d}</span>
              </Pill>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex max-w-[28rem] items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <input
          id={id}
          {...need.field}
          aria-labelledby={labelId}
          value={typed}
          placeholder={m.domainPlaceholder}
          spellCheck={false}
          onChange={(e) => setTyped(e.target.value)}
          className={cx(fieldClass, invalidBorder, "font-mono")}
        />
        <Button type="submit" size="sm" busy={add.isPending} icon={<Plus className="size-4" aria-hidden />}>
          {m.addDomain}
        </Button>
      </form>
      {need.hint}
      {add.error && <ErrorNotice inline>{refusalText(lang, add.error)}</ErrorNotice>}
    </div>
  )
}
