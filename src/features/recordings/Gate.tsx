import { type ReactNode, useEffect } from "react"
import { useMessages } from "@/i18n"
import { ToolNeeded } from "@/shared/ToolNeeded"
import { useTools } from "@/shared/tools-store"
import { Button } from "@/ui/Button"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { recordingsMessages } from "./messages"
import { useRecordings } from "./store"

/**
 * What both tabs need first: wcat 3.10.19 or newer, whose recordings commands page and take `--from-app`. Until wcat answers, the frame
 * tab's own skeleton holds its place, the same one the tab shows while its list loads, so nothing moves in between.
 */
export function Gate({ children, skeleton }: { children: ReactNode; skeleton: ReactNode }) {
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
      <ErrorNotice
        raw={error}
        inline
        action={
          <Button size="sm" onClick={() => void useRecordings.getState().load()}>
            {m.readAgain}
          </Button>
        }
      >
        {m.readFailed}
      </ErrorNotice>
    )
  if (state === null) return skeleton
  if (state.state === "old")
    return <ToolNeeded gap={{ kind: "old", tool: "memo", version: state.version, need: state.need }} />
  return <>{children}</>
}
