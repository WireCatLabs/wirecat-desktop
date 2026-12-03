import { useId } from "react"
import { findTool } from "@/domain/catalog"
import { CrmOwnerPicker, crmOwnerMessages } from "@/features/tools"
import { useMessages } from "@/i18n"
import { SyncNow } from "./ZoomApp"

/** Right after a CRM key that names no user is saved: the owner says who they are before the first sync. */
export function OwnerAfterSignIn({ tool, profile }: { tool: string; profile: string }) {
  const m = useMessages(crmOwnerMessages)
  const heading = useId()
  const entry = findTool(tool)
  if (!entry) return null
  return (
    <section aria-labelledby={heading} className="flex w-full flex-col gap-2 text-left">
      <h4 id={heading} className="text-[1.1rem] font-semibold text-ink">
        {m.title(entry.name)}
      </h4>
      <CrmOwnerPicker
        tool={entry}
        profile={profile}
        current={null}
        after={<SyncNow tool={tool} profile={profile} primary />}
      />
    </section>
  )
}
