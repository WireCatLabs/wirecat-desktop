import { ArrowRight, Building2, CircleCheck } from "lucide-react"
import { useId, useState } from "react"
import { useMessages } from "@/i18n"
import { useNav } from "@/shared/nav"
import { safeStorage } from "@/shared/safe-storage"
import { Button } from "@/ui/Button"
import { Collapse } from "@/ui/Collapse"
import { SectionTitle } from "@/ui/SectionTitle"
import { AddCompany } from "./AddCompany"
import { useOwner } from "./api"
import { yourDataMessages } from "./messages"
import { card } from "./parts"

const HIDDEN_UNTIL = "wirecat.which-company.hidden-until"
const MONTH = 30 * 86_400_000

const hidden = () => Number(safeStorage.getItem(HIDDEN_UNTIL) ?? 0) > Date.now()

/**
 * The Clients card for an owner with no own company: which one is his, so clients and suppliers can be told apart.
 * A card above the board, never a dialog; "Not now" hides it on this computer for 30 days. Once he names one it says
 * so and stays until he closes it. `shown` holds it back until the page under it has its first answer, so it never
 * pushes that page down.
 */
export function WhichCompany({ shown = true }: { shown?: boolean }) {
  const m = useMessages(yourDataMessages)
  const { data } = useOwner()
  const titleId = useId()
  const [dismissed, setDismissed] = useState(hidden)
  const [added, setAdded] = useState<string | null>(null)
  const go = useNav((s) => s.go)
  const wanted = added !== null || (data?.kind === "ready" && data.profile.companies.length === 0)
  if (!shown) return null

  const close = () => setDismissed(true)
  // Not now and Close fold the card away, so the board slides up instead of jumping.
  return (
    <Collapse open={wanted && !dismissed}>
      <section aria-labelledby={titleId} className={card}>
        <div className="flex items-start gap-3">
          {added === null ? (
            <Building2 className="mt-[0.2rem] size-5 shrink-0 text-brand" aria-hidden />
          ) : (
            <CircleCheck className="mt-[0.2rem] size-5 shrink-0 text-good" aria-hidden />
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <SectionTitle id={titleId}>{added === null ? m.which : m.done(added)}</SectionTitle>
            <p className="max-w-[70ch] text-[0.92rem] text-ink-soft">{added === null ? m.whichBody : m.doneNext}</p>
          </div>
        </div>
        {added === null && <AddCompany onAdded={setAdded} />}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={added === null ? "ghost" : "primary"}
            icon={<ArrowRight className="size-4" aria-hidden />}
            onClick={() => go("your-data")}
          >
            {m.tellMore}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              if (added === null) safeStorage.setItem(HIDDEN_UNTIL, String(Date.now() + MONTH))
              close()
            }}
          >
            {added === null ? m.notNow : m.close}
          </Button>
        </div>
      </section>
    </Collapse>
  )
}
