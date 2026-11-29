import { useState } from "react"
import { create } from "zustand"
import { findTool, ownerId } from "@/domain/catalog"
import { missingBase } from "@/domain/onboarding-flow"
import { useMessages } from "@/i18n"
import { useOnboarding } from "@/shared/onboarding-store"
import { ToolIcon } from "@/shared/ToolIcon"
import { useTools } from "@/shared/tools-store"
import { Button } from "@/ui/Button"
import { Checkbox } from "@/ui/Checkbox"
import { Collapse } from "@/ui/Collapse"
import { baseMessages } from "./messages-base"
import { useToolName } from "./tool-text"

/** Not persisted: a "Not now", or a first-run setup that already offered the base set, holds for this session only. */
export const useBasePrompt = create(() => ({ closed: false }))

export const closeBasePrompt = () => useBasePrompt.setState({ closed: true })

/** Once per session, for a set-up computer that lacks wcat or Files: both checked, installed only on the owner's click. */
export function BaseTools() {
  const closed = useBasePrompt((s) => s.closed)
  const done = useOnboarding((s) => s.status !== "new" && !s.open)
  const checked = useTools((s) => s.checked)
  const installs = useTools((s) => s.installs)
  const switchFrom = useTools((s) => s.switchFrom)
  const sessions = useTools((s) => s.sessions)
  const missing = missingBase(installs, switchFrom).filter((id) => !sessions[ownerId(id)])
  const open = !closed && done && checked && missing.length > 0
  return <Collapse open={open}>{open && <Prompt missing={missing} switchFrom={switchFrom} />}</Collapse>
}

function Prompt({ missing, switchFrom }: { missing: string[]; switchFrom: Record<string, string> }) {
  const m = useMessages(baseMessages)
  const named = useToolName()
  const [ticked, setTicked] = useState(missing)
  const replaced = missing.map((id) => switchFrom[id]).find(Boolean)
  const toggle = (id: string) => setTicked((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]))
  const install = () => {
    closeBasePrompt()
    // Files goes first, so a switch from memo finds it in place and does not install it a second time (`install.rs`).
    const order = [...ticked].sort((a, b) => Number(a !== "files") - Number(b !== "files"))
    for (const id of order) useTools.getState().install(id, { check: true })
  }
  return (
    <section
      aria-label={replaced ? m.switchTitle(replaced) : m.title}
      className="flex flex-col gap-[0.6rem] border-line border-b bg-brand-soft/40 px-[1.3rem] py-[0.8rem]"
    >
      <h2 className="text-[1rem] font-semibold">{replaced ? m.switchTitle(replaced) : m.title}</h2>
      <p className="max-w-[75ch] text-[0.95rem] leading-relaxed text-ink-soft">
        {replaced ? m.switchText(replaced) : m.text}
      </p>
      <fieldset className="flex flex-wrap gap-x-[1.4rem] gap-y-[0.4rem]">
        <legend className="sr-only">{m.list}</legend>
        {missing.flatMap((id) => {
          const tool = findTool(id)
          if (!tool) return []
          return (
            <label key={id} className="flex items-center gap-[0.5rem] text-[0.95rem]">
              <Checkbox checked={ticked.includes(id)} onChange={() => toggle(id)} />
              <ToolIcon id={id} className="size-[1.1rem] shrink-0 text-ink" />
              <span className="font-medium">{named(tool)}</span>
              {switchFrom[id] && <span className="text-ink-soft">{m.replace(switchFrom[id])}</span>}
            </label>
          )
        })}
      </fieldset>
      <div className="flex flex-wrap gap-[0.6rem]">
        <Button size="sm" variant="primary" disabled={ticked.length === 0} onClick={install}>
          {m.install(ticked.length)}
        </Button>
        <Button size="sm" variant="ghost" onClick={closeBasePrompt}>
          {m.notNow}
        </Button>
      </div>
    </section>
  )
}
