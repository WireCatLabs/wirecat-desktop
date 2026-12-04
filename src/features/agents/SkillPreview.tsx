import { useEffect, useState } from "react"
import { create } from "zustand"
import { commandOf, findTool } from "@/domain/catalog"
import { SKILL_TARGETS, TARGET_FOLDER } from "@/domain/skills"
import { useMessages } from "@/i18n"
import { platform } from "@/platform/bridge"
import { useAgents } from "@/shared/agents-store"
import { errorText } from "@/shared/errors"
import { ReportThis } from "@/shared/ReportThis"
import { useTools } from "@/shared/tools-store"
import { Dialog } from "@/ui/Dialog"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { Skeleton } from "@/ui/Skeleton"
import { agentsMessages } from "./messages"

export const useSkillPreview = create<{ tool: string | null; open(tool: string): void; close(): void }>((set) => ({
  tool: null,
  open: (tool) => set({ tool }),
  close: () => set({ tool: null }),
}))

type Text = { state: "loading" } | { state: "ready"; content: string } | { state: "error"; error: string }

/** The skill as the installed tool ships it, beside the versions of the copies agents read. */
export function SkillPreview() {
  const id = useSkillPreview((s) => s.tool)
  const close = useSkillPreview((s) => s.close)
  const tool = id ? findTool(id) : undefined
  const version = useTools((s) => (id ? (s.installs[id]?.[0]?.version ?? null) : null))
  const report = useAgents((s) => (id ? s.skills[id]?.report : null))
  const [text, setText] = useState<Text>({ state: "loading" })
  const m = useMessages(agentsMessages)

  useEffect(() => {
    if (!id) return
    let current = true
    setText({ state: "loading" })
    platform.skillShow(id).then(
      (t) => current && setText({ state: "ready", content: t.content }),
      (e) => current && setText({ state: "error", error: errorText(e) }),
    )
    return () => {
      current = false
    }
  }, [id])

  const copies = SKILL_TARGETS.map((target) => ({
    target,
    installed: report?.targets.find((t) => t.target === target)?.installed ?? null,
  }))
  const differs = copies.some((c) => c.installed && version && c.installed !== version)

  return (
    <Dialog open={id !== null} wide scroll title={tool ? m.skillTitle(tool.name) : ""} onClose={close}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[0.9rem]">
        <dt className="text-ink-dim">{m.comesWith(tool ? commandOf(tool) : "")}</dt>
        <dd className="selectable font-mono text-ink tabular-nums">{version ?? "—"}</dd>
        {copies.map((c) => (
          <div key={c.target} className="contents">
            <dt className="text-ink-dim">
              {m.inFolder(<span className="font-mono text-[0.85rem]">{TARGET_FOLDER[c.target]}</span>)}
            </dt>
            <dd className="selectable font-mono text-ink tabular-nums">{c.installed ?? m.notInstalled}</dd>
          </div>
        ))}
      </dl>
      {differs && <p className="mt-3 text-[0.9rem] text-ink-soft">{m.differs}</p>}
      <div className="mt-4 mb-2 rounded-inset border border-line bg-app-2">
        {text.state === "loading" && (
          <div className="flex flex-col gap-2 p-4">
            <Skeleton className="h-4 w-1/2" label={m.readingSkill} />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        )}
        {text.state === "error" && (
          <ErrorNotice
            inline
            className="p-4"
            action={
              <ReportThis what={`Showing the ${tool?.name ?? ""} skill`} tool={id} error={text.error} onOpen={close} />
            }
          >
            {text.error}
          </ErrorNotice>
        )}
        {text.state === "ready" && (
          <pre className="selectable max-h-[50vh] overflow-auto p-4 font-mono text-[0.85rem] leading-relaxed whitespace-pre-wrap text-ink">
            {text.content}
          </pre>
        )}
      </div>
    </Dialog>
  )
}
