import { useQuery } from "@tanstack/react-query"
import { Building2, Check } from "lucide-react"
import { useEffect, useId, useState } from "react"
import { useLang, useMessages } from "@/i18n"
import type { FoundOrganization } from "@/platform/bindings"
import { platform } from "@/platform/bridge"
import { Button } from "@/ui/Button"
import { cx } from "@/ui/cx"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { invalidBorder, useFieldError } from "@/ui/FieldError"
import { fieldClass } from "@/ui/field"
import { refusalText, useOwnerWrite } from "./api"
import { yourDataMessages } from "./messages"

const WAIT_MS = 250

function useDebounced(value: string) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), WAIT_MS)
    return () => clearTimeout(t)
  }, [value])
  return settled
}

/**
 * The owner's company by name, picked among those WireCat knows or added as new, with its domain if it has one. wcat
 * looks for an existing one by domain and exact name before it makes another, so a typed name never doubles a CRM's.
 */
export function AddCompany({ onAdded }: { onAdded: (name: string) => void }) {
  const m = useMessages(yourDataMessages)
  const lang = useLang()
  const nameId = useId()
  const domainId = useId()
  const listId = useId()
  const [name, setName] = useState("")
  const [domain, setDomain] = useState("")
  const [picked, setPicked] = useState<FoundOrganization | null>(null)
  const typed = useDebounced(name.trim())
  const found = useQuery({
    queryKey: ["owner", "find", typed],
    queryFn: () => platform.ownerOrganizationsFind(typed),
    enabled: typed.length > 1 && picked === null,
    staleTime: 30_000,
  })
  const add = useOwnerWrite(({ company, domain }: { company: string; domain?: string }) =>
    platform.ownerCompanyAdd(company, domain),
  )
  const need = useFieldError(nameId, { live: { problem: name.trim() === "" ? m.companyNameEmpty : null } })
  const domainProblem = domain.trim() !== "" && !/^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+\.?$/u.test(domain.trim())
  const domainNeed = useFieldError(domainId, { live: { problem: domainProblem ? m.domainBad : null } })
  const items = picked ? [] : (found.data?.items ?? [])

  const submit = () => {
    if (name.trim() === "") return need.fail()
    if (domainProblem) return domainNeed.fail()
    const shown = picked?.name ?? name.trim()
    add.mutate(
      { company: picked?.ref ?? name.trim(), ...(domain.trim() ? { domain: domain.trim() } : {}) },
      { onSuccess: () => onAdded(shown) },
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-[14rem] flex-1 flex-col gap-1">
          <label htmlFor={nameId} className="text-[0.9rem] text-ink-soft">
            {m.companyName}
          </label>
          <input
            id={nameId}
            {...need.field}
            value={name}
            autoComplete="organization"
            aria-controls={listId}
            onChange={(e) => {
              setName(e.target.value)
              setPicked(null)
            }}
            className={cx(fieldClass, invalidBorder)}
          />
          {need.hint}
        </div>
        <div className="flex min-w-[12rem] flex-1 flex-col gap-1">
          <label htmlFor={domainId} className="text-[0.9rem] text-ink-soft">
            {m.domainOptional}
          </label>
          <input
            id={domainId}
            {...domainNeed.field}
            value={domain}
            placeholder={m.domainPlaceholder}
            spellCheck={false}
            onChange={(e) => setDomain(e.target.value)}
            className={cx(fieldClass, invalidBorder, "font-mono")}
          />
          {domainNeed.hint}
        </div>
      </div>
      <div id={listId} aria-live="polite" className="flex flex-col gap-1.5">
        {picked ? (
          <p className="flex items-center gap-1.5 text-[0.88rem] text-ink-soft">
            <Check className="size-4 text-good" aria-hidden />
            {m.picked}: <span className="font-medium text-ink">{picked.name}</span>
          </p>
        ) : items.length > 0 ? (
          <>
            <p className="text-[0.85rem] text-ink-dim">{m.found}</p>
            <ul className="flex flex-wrap gap-1.5">
              {items.map((o) => (
                <li key={o.ref}>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Building2 className="size-4" aria-hidden />}
                    onClick={() => {
                      setPicked(o)
                      setName(o.name)
                    }}
                  >
                    {o.name}
                  </Button>
                </li>
              ))}
            </ul>
            {found.data?.more && <p className="text-[0.85rem] text-ink-dim">{m.typeMore}</p>}
          </>
        ) : (
          <p className="text-[0.85rem] text-ink-dim">
            {found.isSuccess && typed.length > 1 ? m.nothingFound : m.searchHint}
          </p>
        )}
      </div>
      <div>
        <Button size="sm" variant="primary" busy={add.isPending} onClick={submit}>
          {m.thisIsMine}
        </Button>
      </div>
      {add.error && <ErrorNotice inline>{m.failed(refusalText(lang, add.error))}</ErrorNotice>}
    </div>
  )
}
