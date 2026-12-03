import { useMessages } from "@/i18n"
import { TextButton } from "@/ui/TextButton"
import { openCompany } from "./company-open"
import { companyLinkMessages } from "./messages-company-link"

/** A company's name that opens its page; the text stays selectable, and a click never reaches the row under it. */
export function CompanyLink({ name, reference }: { name: string; reference: string }) {
  const m = useMessages(companyLinkMessages)
  return (
    <TextButton
      aria-label={m.open(name)}
      title={m.open(name)}
      onClick={(e) => {
        e.stopPropagation()
        openCompany(reference)
      }}
      className="min-w-0 cursor-pointer truncate rounded-rack underline decoration-line-strong underline-offset-2 hover:text-brand hover:decoration-brand focus-visible:outline-2 focus-visible:outline-brand"
    >
      {name}
    </TextButton>
  )
}
