import { Building2, Lock } from "lucide-react"
import { useId } from "react"
import { gapFromRead } from "@/domain/needs"
import { useMessages } from "@/i18n"
import { CompanyLink } from "@/shared/CompanyLink"
import { openCompany } from "@/shared/company-open"
import { Page, PageHeader } from "@/shared/Page"
import { PageError } from "@/shared/PageError"
import { ToolNeeded } from "@/shared/ToolNeeded"
import { Button } from "@/ui/Button"
import { SectionTitle } from "@/ui/SectionTitle"
import { Skeleton } from "@/ui/Skeleton"
import { AboutYou } from "./AboutYou"
import { AddCompany } from "./AddCompany"
import { Attachments } from "./Attachments"
import { type Ready, readOwnerAgain, useOwner } from "./api"
import { yourDataMessages } from "./messages"
import { card } from "./parts"
import { CompanyFields } from "./YourCompany"

/** Settings, "Your data": who the owner is and his company, for agents to read before they write for him (§4.4). */
export function YourDataPage() {
  const m = useMessages(yourDataMessages)
  const { data, error, isFetching } = useOwner()
  return (
    <Page>
      <PageHeader title={m.title} section="your-data" intro={m.intro} />
      <p className="flex max-w-[70ch] items-start gap-2 text-[0.9rem] text-ink-soft">
        <Lock className="mt-[0.2rem] size-4 shrink-0" aria-hidden />
        <span>
          {m.privacy} {m.visible}
        </span>
      </p>
      {error ? (
        <PageError raw={error.message} what="Reading your data" busy={isFetching} onRetry={() => void readOwnerAgain()}>
          {m.readFailed}
        </PageError>
      ) : !data ? (
        <Loading />
      ) : data.kind === "ready" ? (
        <Body read={data} />
      ) : (
        <Needed read={data} />
      )}
    </Page>
  )
}

function Needed({ read }: { read: { kind: "missing" } | { kind: "old"; version: string | null } }) {
  const gap = gapFromRead(read)
  return gap && <ToolNeeded gap={gap} />
}

function Loading() {
  const m = useMessages(yourDataMessages)
  return (
    <div className="flex flex-col gap-[1.5rem]">
      <Skeleton className="h-[22rem] w-full rounded-rack" label={m.loading} />
      <Skeleton className="h-[26rem] w-full rounded-rack" />
    </div>
  )
}

function Body({ read }: { read: Ready }) {
  const m = useMessages(yourDataMessages)
  const companyTitle = useId()
  const { profile, files, domainsRemovable } = read
  const [first, ...others] = profile.companies
  return (
    <>
      <AboutYou profile={profile}>
        <Attachments
          subject={profile.ref}
          files={profile.files}
          folders={profile.folders}
          folderLabel={m.folder}
          tool={files}
        />
      </AboutYou>
      <section aria-labelledby={companyTitle} className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionTitle id={companyTitle}>{first ? m.company : m.addCompany}</SectionTitle>
          {first && (
            <Button
              size="sm"
              icon={<Building2 className="size-4" aria-hidden />}
              onClick={() => openCompany(first.ref)}
            >
              {m.openCompany}
            </Button>
          )}
        </div>
        {first ? (
          <>
            <CompanyFields key={first.ref} company={first} domainsRemovable={domainsRemovable} />
            <Attachments
              subject={first.ref}
              files={first.files}
              folders={first.folders}
              folderLabel={m.companyFolder}
              tool={files}
            />
          </>
        ) : (
          <AddCompany onAdded={() => undefined} />
        )}
        {others.length > 0 && (
          <div className="flex flex-col gap-1.5 border-line border-t pt-3">
            <h3 className="font-medium text-[0.95rem] text-ink">{m.others}</h3>
            <ul className="flex flex-col gap-0.5 text-[0.92rem] text-ink">
              {others.map((c) => (
                <li key={c.ref}>
                  <CompanyLink name={c.name} reference={c.ref} />
                  {c.domains.length > 0 && (
                    <span className="ml-2 font-mono text-[0.85rem] text-ink-dim">{c.domains.join(", ")}</span>
                  )}
                </li>
              ))}
            </ul>
            <p className="text-[0.85rem] text-ink-dim">{m.othersHint}</p>
          </div>
        )}
      </section>
    </>
  )
}
