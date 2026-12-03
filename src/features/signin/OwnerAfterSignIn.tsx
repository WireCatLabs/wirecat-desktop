import { useId } from "react"
import { findTool } from "@/domain/catalog"
import { CrmOwnerPicker, crmOwnerMessages, useCrmOwner } from "@/features/tools"
import { useMessages } from "@/i18n"
import { SyncNow } from "./ZoomApp"

/**
 * Right after a CRM key that names no user is saved: the owner says who they are before the first sync. A sign-in
 * again keeps the owner chosen before for the same account, so that one is shown as chosen; none is chosen otherwise.
 */
export function OwnerAfterSignIn({ tool, profile }: { tool: string; profile: string }) {
  const m = useMessages(crmOwnerMessages)
  const heading = useId()
  // A cached answer may come from the key this sign-in replaced.
  const shown = useCrmOwner(tool, profile, true)
  const entry = findTool(tool)
  if (!entry) return null
  const current = shown.data?.result === "shown" ? shown.data.owner : null
  return (
    <section aria-labelledby={heading} className="flex w-full flex-col gap-2 text-left">
      <h4 id={heading} className="text-[1.1rem] font-semibold text-ink">
        {m.title(entry.name)}
      </h4>
      <CrmOwnerPicker
        tool={entry}
        profile={profile}
        current={shown.isFetchedAfterMount ? current : undefined}
        fresh
        after={<SyncNow tool={tool} profile={profile} primary />}
      />
    </section>
  )
}
