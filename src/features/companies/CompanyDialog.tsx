import { Star } from "lucide-react"
import { ORGANIZATION_ROLES } from "@/domain/relationships"
import { openPerson } from "@/features/people"
import { useMessages } from "@/i18n"
import type { CompanyPage } from "@/platform/bindings"
import { tooOld } from "@/platform/command-error"
import { closeCompany, openCompany, useCompanyOpen } from "@/shared/company-open"
import { errorText } from "@/shared/errors"
import { RelatedList } from "@/shared/Relations"
import { WcatTooOld } from "@/shared/WcatTooOld"
import { CopyRef } from "@/ui/CopyRef"
import { Dialog } from "@/ui/Dialog"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { Pill } from "@/ui/Pill"
import { Skeleton } from "@/ui/Skeleton"
import { useCompanyPage } from "./api"
import { Coverage, Deals, Files, History, Money, Section } from "./CompanySections"
import { Merged } from "./Merged"
import { companyMessages } from "./messages"

/** One company's page over the Companies tab, from wherever a company shows: its list, a deal, Your data. */
export function CompanyDialog() {
  const ref = useCompanyOpen((s) => s.ref)
  const m = useMessages(companyMessages).page
  const name = useCompanyPage(ref).data?.name ?? m.untitled
  return (
    <Dialog
      open={ref !== null}
      title={name}
      titleAside={<CopyRef value={ref} />}
      onClose={closeCompany}
      wide="xl"
      scroll
      tall
    >
      {ref && <Body key={ref} reference={ref} />}
    </Dialog>
  )
}

function Body({ reference }: { reference: string }) {
  const m = useMessages(companyMessages).page
  const read = useCompanyPage(reference)
  if (read.isPending) return <Skeleton className="mb-[1.2rem] h-[16rem] w-full rounded-control" label={m.loading} />
  if (read.isError)
    return (
      <div className="pb-[1.2rem]">
        {tooOld(read.error) ? (
          <WcatTooOld onGo={closeCompany} />
        ) : (
          <ErrorNotice inline raw={errorText(read.error)}>
            {m.failed}
          </ErrorNotice>
        )}
      </div>
    )
  return <Shown page={read.data} />
}

function Shown({ page }: { page: CompanyPage }) {
  const c = useMessages(companyMessages)
  const m = c.page
  const more = page.peopleTotal - page.people.length
  const companies: [string, CompanyPage["customers"]][] = [
    [m.customers, page.customers],
    [m.suppliers, page.suppliers],
    [m.partners, page.partners],
  ]
  return (
    <div className="reveal grid gap-[1.6rem] pb-[1.2rem]">
      {(page.own || page.categories.length > 0) && (
        <p className="flex flex-wrap items-center gap-[0.4rem]">
          {page.own && (
            <Pill tone="brand">
              <Star className="mr-1 inline size-3" aria-hidden />
              {page.ownBy === "crm" ? c.ownCrm : c.own}
            </Pill>
          )}
          {page.categories.map((k) => (
            <Pill key={k}>{c.categories[k] ?? k}</Pill>
          ))}
        </p>
      )}
      <Merged page={page} />
      <Section title={m.people} help={m.peopleHelp}>
        {page.people.length === 0 ? (
          <p className="text-[0.9rem] text-ink-soft">{m.noPeople}</p>
        ) : (
          <RelatedList items={page.people} roles={ORGANIZATION_ROLES} open={openPerson} openLabel={m.openPerson} />
        )}
        {more > 0 && <p className="text-[0.9rem] text-ink-dim">{m.morePeople(more)}</p>}
      </Section>
      {companies
        .filter(([, list]) => list.length > 0)
        .map(([title, list]) => (
          <Section key={title} title={title}>
            <RelatedList items={list} roles={[]} open={openCompany} openLabel={m.openCompany} />
          </Section>
        ))}
      <Deals page={page} />
      <Money money={page.money} />
      <History page={page} />
      <Files files={page.files} />
      <Coverage coverage={page.coverage} />
    </div>
  )
}
