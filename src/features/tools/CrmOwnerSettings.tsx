import { X } from "lucide-react"
import { useId } from "react"
import type { CatalogTool } from "@/domain/catalog"
import { ownerName, ownerProblem } from "@/domain/crm-owner"
import { useMessages } from "@/i18n"
import { errorText } from "@/shared/errors"
import { Button } from "@/ui/Button"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { Skeleton } from "@/ui/Skeleton"
import { useCrmOwner } from "./api"
import { CrmOwnerPicker } from "./CrmOwnerPicker"
import { crmOwnerMessages } from "./messages-crm-owner"
import { SyncButton, useSyncControl } from "./Sync"

/** One account's owner, any time after its sign-in: who the profile names now, and the list to change it. */
export function CrmOwnerSettings(props: { tool: CatalogTool; profile: string; onClose: () => void }) {
  const { tool, profile, onClose } = props
  const m = useMessages(crmOwnerMessages)
  const heading = useId()
  const shown = useCrmOwner(tool.id, profile)
  const sync = useSyncControl(tool, profile)
  const answer = shown.data
  const current = answer?.result === "shown" ? answer.owner : null
  // A version too old to read the owner cannot list them either: the picker says so once, with Update.
  const unread = shown.error !== null || (answer?.result === "failed" && ownerProblem(answer) !== "tooOld")

  return (
    <section
      aria-labelledby={heading}
      className="reveal flex flex-col gap-3 rounded-inset border border-line bg-app-2/60 p-3"
    >
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h5 id={heading} className="text-[0.95rem] font-semibold text-ink">
            {m.settingsTitle(tool.name, profile)}
          </h5>
          <p className="text-[0.9rem] text-ink-soft">
            {answer === undefined && !shown.error ? (
              <Skeleton chars={28} label={m.loading} />
            ) : current ? (
              `${m.current}: ${ownerName(current)}`
            ) : answer?.result === "shown" ? (
              m.noneYet
            ) : null}
          </p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={onClose}
          aria-label={m.close}
          icon={<X className="size-4" aria-hidden />}
        />
      </div>
      {unread && (
        <ErrorNotice
          tone="warn"
          raw={shown.error ? errorText(shown.error) : answer?.result === "failed" ? answer.message : null}
        >
          {m.problem.failed(tool.name)}
        </ErrorNotice>
      )}
      <CrmOwnerPicker
        tool={tool}
        profile={profile}
        current={answer === undefined && !shown.error ? undefined : current}
        after={<SyncButton c={sync} />}
      />
    </section>
  )
}
