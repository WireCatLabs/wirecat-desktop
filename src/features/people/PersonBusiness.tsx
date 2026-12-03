import { useQuery } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { moneyOf } from "@/domain/clients"
import { DEAL_ROLES, ORGANIZATION_ROLES } from "@/domain/relationships"
import { useLang, useMessages } from "@/i18n"
import type { PersonBusiness as Business, Related } from "@/platform/bindings"
import { platform } from "@/platform/bridge"
import { tooOld } from "@/platform/command-error"
import { openCompany } from "@/shared/company-open"
import { errorText } from "@/shared/errors"
import { BUSINESS_KEY, RelatedList } from "@/shared/Relations"
import { WcatTooOld } from "@/shared/WcatTooOld"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { Pill } from "@/ui/Pill"
import { businessMessages } from "./messages-business"
import { usePeople } from "./store"

/**
 * Where the person works and in what role, whom they report to, and their deals and leads with their part in each and
 * its stage, each relationship with its standing and the owner's decisions on it. Nothing shows while they have none.
 */
export function PersonBusiness({ reference }: { reference: string }) {
  const m = useMessages(businessMessages)
  const read = useQuery({
    queryKey: [...BUSINESS_KEY, "person", reference] as const,
    queryFn: () => platform.personBusiness(reference),
    staleTime: 30_000,
  })
  // Most people have no company or deal, so a placeholder would only open a gap that closes again.
  if (read.isPending) return null
  if (read.isError)
    return tooOld(read.error) ? (
      <WcatTooOld onGo={() => usePeople.getState().reveal(null)} />
    ) : (
      <ErrorNotice inline raw={errorText(read.error)}>
        {m.failed}
      </ErrorNotice>
    )
  return <Shown business={read.data} />
}

function Shown({ business: b }: { business: Business }) {
  const m = useMessages(businessMessages)
  const person = (ref: string) => usePeople.getState().reveal(ref)
  const more = b.dealsTotal - b.deals.length
  const deals: Related[] = b.deals.map((d) => ({ ref: d.ref, name: d.card?.title ?? d.name, lines: d.lines }))
  return (
    <div className="flex min-w-0 flex-col gap-[1.4rem] empty:hidden">
      {b.organizations.length > 0 && (
        <Part title={m.companies} help={m.companiesHelp}>
          <RelatedList
            items={b.organizations}
            roles={ORGANIZATION_ROLES}
            open={openCompany}
            openLabel={m.openCompany}
          />
        </Part>
      )}
      {b.reportsTo.length > 0 && (
        <Part title={m.reportsTo}>
          <RelatedList items={b.reportsTo} roles={[]} open={person} openLabel={m.openPerson} />
        </Part>
      )}
      {b.directReports.length > 0 && (
        <Part title={m.directReports}>
          <RelatedList items={b.directReports} roles={[]} open={person} openLabel={m.openPerson} />
        </Part>
      )}
      {deals.length > 0 && (
        <Part title={m.deals} help={m.dealsHelp}>
          <RelatedList items={deals} roles={DEAL_ROLES} detail={(d) => <DealLine business={b} reference={d.ref} />} />
          {more > 0 && <p className="text-[0.9rem] text-ink-dim">{m.moreDeals(more)}</p>}
        </Part>
      )}
    </div>
  )
}

function DealLine({ business, reference }: { business: Business; reference: string }) {
  const m = useMessages(businessMessages)
  const lang = useLang()
  const card = business.deals.find((d) => d.ref === reference)?.card
  if (!card) return null
  const said = [
    reference.startsWith("lead:") ? m.lead : null,
    card.baseStage && card.baseStage.name !== card.stage ? `${card.baseStage.name} (${card.stage})` : card.stage,
    card.amount && card.currency ? moneyOf(card.amount, card.currency, lang) : null,
    card.organization,
  ].filter(Boolean)
  return (
    <span className="flex flex-wrap items-center gap-[0.5rem] text-[0.88rem] text-ink-soft">
      {said.join(" · ")}
      {m.status[card.status] && <Pill size="sm">{m.status[card.status]}</Pill>}
    </span>
  )
}

function Part({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-[0.5rem]">
      <div>
        <h3 className="font-medium">{title}</h3>
        {help && <p className="text-[0.9rem] text-ink-soft">{help}</p>}
      </div>
      {children}
    </section>
  )
}
