import { type ReactNode, useEffect } from "react"
import { useMessages } from "@/i18n"
import { ToolNeeded } from "@/shared/ToolNeeded"
import { useTools } from "@/shared/tools-store"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { Skeleton } from "@/ui/Skeleton"
import { recordingsMessages } from "./messages"
import { useRecordings } from "./store"

/**
 * What both tabs need first: wcat installed and new enough to list `recordings rules`. Until wcat answers, the frame
 * of the page holds its place.
 */
export function Gate({ children }: { children: ReactNode }) {
  const m = useMessages(recordingsMessages)
  const memo = useTools((s) => (s.installs.memo?.length ?? 0) > 0)
  const known = useTools((s) => s.installs.memo !== undefined)
  const state = useRecordings((s) => s.state)
  const error = useRecordings((s) => s.error)

  useEffect(() => {
    if (memo) void useRecordings.getState().load()
  }, [memo])

  if (known && !memo) return <ToolNeeded gap={{ kind: "missing", tool: "memo", others: [] }} />
  if (error)
    return (
      <ErrorNotice raw={error} inline>
        {m.readFailed}
      </ErrorNotice>
    )
  if (state === null)
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-[3.2rem] w-full" label={m.looking} />
        <Skeleton className="h-[3.2rem] w-full" />
        <Skeleton className="h-[3.2rem] w-full" />
      </div>
    )
  if (state.state === "old")
    return <ToolNeeded gap={{ kind: "old", tool: "memo", version: state.version, need: state.need }} />
  return <>{children}</>
}
