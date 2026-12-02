import { FILES_MISSING, reasonOf } from "@/domain/memory-add"
import { useMessages } from "@/i18n"
import { ReportThis } from "@/shared/ReportThis"
import { ToolNeeded } from "@/shared/ToolNeeded"
import { useTools } from "@/shared/tools-store"
import { Collapse } from "@/ui/Collapse"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { GoAiModel } from "./AddImageLine"
import { useAddSource } from "./add-store"
import { addMessages } from "./messages-add"

const AI_MODEL_REASONS: string[] = ["reader.no-key", "reader.ai-not-set"]

/**
 * The step's last refusal: the files CLI's reasons in the owner's words, anything else in its own. A files CLI that
 * does not know the command is too old, and a missing one is offered, as every page does.
 */
export function Refusal() {
  const m = useMessages(addMessages)
  const error = useAddSource((s) => s.error)
  const tooOld = useAddSource((s) => s.old)
  const version = useTools((s) => s.installs.files?.[0]?.version ?? null)
  const reason = error ? reasonOf(error) : null
  const old = error !== null && !reason && tooOld
  return (
    <Collapse open={error !== null}>
      {error === FILES_MISSING ? (
        <ToolNeeded inline gap={{ kind: "missing", tool: "files", others: [] }} />
      ) : old ? (
        <ToolNeeded inline gap={{ kind: "old", tool: "files", version, need: null }} />
      ) : (
        error && (
          <ErrorNotice
            raw={reason ? null : error}
            inline
            action={
              !reason ? (
                <ReportThis what="Adding to memory" error={error} />
              ) : AI_MODEL_REASONS.includes(reason) ? (
                <GoAiModel />
              ) : undefined
            }
          >
            {reason ? m.reasons[reason] : m.failed}
          </ErrorNotice>
        )
      )}
    </Collapse>
  )
}
