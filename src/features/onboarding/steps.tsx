import { Bot, HardDrive, Terminal } from "lucide-react"
import type { ReactNode } from "react"
import { commandOf, findTool, isCommunity, isOwn, maker, ownerId, samePackage, tools } from "@/domain/catalog"
import { BASE_TOOLS, computerLine, doneRow } from "@/domain/onboarding-flow"
import { MachineChoicesList, MachineSetting, machineMessages, RemoteSetting } from "@/features/settings"
import { NodeNotice } from "@/features/system"
import { InstallLine, toolsMessages, toolText, useToolName } from "@/features/tools"
import { useMessages } from "@/i18n"
import { openSection } from "@/shared/go-tool"
import { useOnboarding } from "@/shared/onboarding-store"
import { useSystem } from "@/shared/system-store"
import { ToolIcon } from "@/shared/ToolIcon"
import { offered, useTools } from "@/shared/tools-store"
import { Button } from "@/ui/Button"
import { Checkbox } from "@/ui/Checkbox"
import { Collapse } from "@/ui/Collapse"
import { cx } from "@/ui/cx"
import { Lamp, type LampTone } from "@/ui/Lamp"
import { Pill } from "@/ui/Pill"
import { RefreshButton } from "@/ui/RefreshButton"
import { Segmented } from "@/ui/Segmented"
import { onboardingMessages } from "./messages"
import { useSetupTools } from "./setup-tools"
import { rack, row } from "./step-styles"
import { ToolNext } from "./ToolNext"

function Fact({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className={cx(row, "items-start py-[1.1rem]")}>
      <span className="mt-[0.1rem] text-brand">{icon}</span>
      <div className="min-w-0">
        <h3 className="text-[1.08rem] font-semibold leading-tight">{title}</h3>
        <p className="mt-1 text-body leading-relaxed text-ink-soft">{children}</p>
      </div>
    </li>
  )
}

export function Welcome() {
  const m = useMessages(onboardingMessages).welcome
  const mm = useMessages(machineMessages)
  const where = useOnboarding((s) => s.where)
  const icon = "size-[1.5rem]"
  return (
    <>
      <ul aria-label={m.list} className={rack}>
        <Fact icon={<HardDrive className={icon} strokeWidth={1.6} aria-hidden />} title={m.localTitle}>
          {m.local}
        </Fact>
        <Fact icon={<Terminal className={icon} strokeWidth={1.6} aria-hidden />} title={m.openTitle}>
          {m.open}
        </Fact>
        <Fact icon={<Bot className={icon} strokeWidth={1.6} aria-hidden />} title={m.agentTitle}>
          {m.agent}
        </Fact>
      </ul>
      <WhereItRuns />
      {/* What WireCat does by itself on this computer; a box keeps its own timers, set on its Tools page. */}
      <Collapse open={where === "here"}>
        <section aria-label={mm.title} className="flex flex-col gap-2">
          <p className="max-w-[60ch] text-body text-ink-soft">{mm.welcome}</p>
          <MachineChoicesList applied={false} />
        </section>
      </Collapse>
      <p className="text-body text-ink-soft">{m.time}</p>
    </>
  )
}

/** The owner's answer, not a guess: this computer stays the default, and the box is the same form Settings has. */
function WhereItRuns() {
  const m = useMessages(onboardingMessages).welcome.where
  const where = useOnboarding((s) => s.where)
  const { runsOn, boxAnswered } = useOnboarding.getState()
  return (
    <section aria-label={m.label} className="flex flex-col gap-3">
      <h2 className="text-[1.08rem] font-semibold leading-tight">{m.label}</h2>
      <Segmented
        size="md"
        label={m.label}
        value={where}
        options={[
          { value: "here", label: m.here },
          { value: "box", label: m.box },
        ]}
        onChange={runsOn}
      />
      <Collapse open={where === "box"}>
        <div className="flex flex-col gap-3">
          <p className="max-w-[60ch] text-body text-ink-soft">{m.boxLead}</p>
          <RemoteSetting bare onLooked={boxAnswered} />
        </div>
      </Collapse>
    </section>
  )
}

export function Computer() {
  const r = useSystem((s) => s.readiness)
  const refreshing = useTools((s) => s.refreshing)
  const m = useMessages(onboardingMessages).computer
  const program = (
    key: "node" | "npm",
    label: string,
  ): { key: string; label: string; value: string; tone: LampTone; note: string | null } => {
    const line = computerLine(key, r?.[key])
    return {
      key,
      label,
      value: line ? (line.version ?? m.notFound) : "…",
      tone: line?.tone ?? "idle",
      note: line?.note ?? null,
    }
  }
  const items: { key: string; label: string; value: string; tone: LampTone; note?: string | null | undefined }[] = [
    { key: "system", label: m.system, value: r ? r.os : "…", tone: r ? "ok" : "idle" },
    program("node", "Node.js"),
    program("npm", "npm"),
  ]
  const ready = r?.node.ok && r.npm.ok && r.npmPrefixWritable !== false

  return (
    <>
      <ul aria-label={m.list} className={rack}>
        {items.map((i) => (
          <li key={i.key} className={row}>
            <Lamp tone={i.tone} />
            <span className="min-w-[7rem] shrink-0 font-medium">{i.label}</span>
            <span className="selectable min-w-0 flex-1 truncate font-mono text-[1.02rem] tabular-nums">{i.value}</span>
            {i.note && <span className="truncate text-[0.9rem] text-bad">{i.note}</span>}
          </li>
        ))}
      </ul>
      <NodeNotice />
      <div className="flex flex-wrap items-center gap-4">
        <p aria-live="polite" className="flex-1 text-body text-ink-soft">
          {!r ? m.checkingComputer : ready ? m.ready : null}
        </p>
        <RefreshButton
          busy={refreshing}
          onClick={() => useTools.getState().refresh(true)}
          label={m.again}
          busyLabel={m.checking}
        />
      </div>
    </>
  )
}

const isBase = (id: string) => (BASE_TOOLS as readonly string[]).includes(id)

export function Choose() {
  const named = useToolName()
  const chosen = useOnboarding((s) => s.chosen)
  const installs = useTools((s) => s.installs)
  const deprecated = useTools((s) => s.deprecated)
  const toggle = useOnboarding((s) => s.toggle)
  const tm = useMessages(toolsMessages)
  const m = useMessages(onboardingMessages).choose

  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{m.legend}</legend>
      <p className="mb-[0.9rem] max-w-[65ch] text-body leading-relaxed text-ink-soft">{m.baseNote}</p>
      <ul className={cx(rack, "grid sm:grid-cols-2")}>
        {/* An own tool installs only from its review on the Tools page, never in a batch. */}
        {[...BASE_TOOLS.flatMap((id) => findTool(id) ?? []), ...tools.filter((t) => !isOwn(t) && !isBase(t.id))]
          .filter((t) => offered({ deprecated, installs }, t.id))
          .map((t) => {
            const copies = installs[t.id]
            const installed = Boolean(copies?.length)
            const checked = chosen.includes(t.id)
            const cell = "flex h-full items-start gap-[0.8rem] px-[1.1rem] py-[1rem]"
            const body = (
              <>
                <ToolIcon id={t.id} className="size-[1.5rem] shrink-0 text-ink" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-[0.5rem]">
                    <span className="text-[1.02rem] font-semibold">{named(t)}</span>
                    {commandOf(t) !== named(t) && (
                      <span className="font-mono text-[0.9rem] text-ink-soft">{commandOf(t)}</span>
                    )}
                    {isBase(t.id) && <Pill tone="brand">{m.base}</Pill>}
                    {t.partOf && <Pill>{m.partOf(findTool(t.partOf)?.name ?? t.partOf)}</Pill>}
                    {isCommunity(t) && <Pill>{tm.row.community}</Pill>}
                    {installed && <Pill tone="brand">{m.installed}</Pill>}
                  </span>
                  <span className="mt-0.5 block text-body leading-snug text-ink-soft">{toolText(tm, t).tagline}</span>
                  {isCommunity(t) && !installed && (
                    <span className="mt-0.5 block text-body leading-snug text-ink-soft">{tm.row.trust(maker(t))}</span>
                  )}
                </span>
              </>
            )
            // An installed tool gets no checkbox: a ticked, greyed box would read as a choice made for the owner.
            return (
              <li key={t.id} className="-mr-px -mb-px border-line border-r border-b">
                {installed ? (
                  <div className={cell}>
                    <span aria-hidden className="size-[1.05rem] shrink-0" />
                    {body}
                  </div>
                ) : (
                  <label className={cx(cell, checked ? "bg-brand-soft/50 hover:bg-brand-soft/70" : "hover:bg-app-2")}>
                    <Checkbox checked={checked} onChange={() => toggle(t.id)} className="mt-[0.2rem]" />
                    {body}
                  </label>
                )}
              </li>
            )
          })}
      </ul>
    </fieldset>
  )
}

/**
 * `matrix` is the slot for the Agents feature's compact agents-by-skills matrix; until it is passed, the step says
 * how a skill gets added today.
 */
export function Agents({ matrix }: { matrix?: ReactNode }) {
  const named = useToolName()
  const list = useSetupTools().filter((t) => t.skill)
  const m = useMessages(onboardingMessages).agents
  if (matrix) return <>{matrix}</>
  return (
    <div className={cx(rack, "flex items-start gap-[0.9rem] px-[1.3rem] py-[1.1rem]")}>
      <Bot className="mt-[0.1rem] size-[1.5rem] shrink-0 text-brand" strokeWidth={1.6} aria-hidden />
      <div className="flex min-w-0 flex-col gap-[0.7rem]">
        <h3 className="text-[1.08rem] font-semibold leading-tight">{m.title}</h3>
        <p className="max-w-[65ch] text-body leading-relaxed text-ink-soft">{m.text}</p>
        {list.length > 0 && (
          <ul aria-label={m.list} className="flex flex-col gap-1">
            {list.map((t) => (
              <li key={t.id} className="flex items-baseline gap-3 text-body">
                <span className="min-w-[7.5rem] shrink-0 text-ink-soft">{named(t)}</span>
                <code className="selectable font-mono text-[0.9rem] text-ink">{commandOf(t)} skill install</code>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

// Successful installs would otherwise each leave an open "installed and runs" panel on the Tools page.
export function leave() {
  const { sessions, dismiss } = useTools.getState()
  for (const [id, s] of Object.entries(sessions))
    if (s.outcome?.event === "done") for (const t of samePackage(id)) dismiss(t.id)
}

export function Done() {
  const named = useToolName()
  const installs = useTools((s) => s.installs)
  const sessions = useTools((s) => s.sessions)
  const list = useSetupTools()
  const m = useMessages(onboardingMessages).done
  // Rule 9: after the goal, the next things worth doing, each one leaving the setup for the page that does it.
  const go = (then: () => void) => {
    leave()
    useOnboarding.getState().finish()
    then()
  }
  const ready = list.filter((t) => installs[t.id]?.[0]?.version)
  return (
    <div className="flex flex-col gap-[1.5rem]">
      {list.length > 0 && (
        <ul aria-label={m.list} className={rack}>
          {list.map((t) => {
            const version = installs[t.id]?.[0]?.version
            const session = sessions[ownerId(t.id)]
            const { running, tone } = doneRow(version, session)
            const header = (
              <>
                <Lamp tone={tone} />
                <ToolIcon id={t.id} className="size-[1.5rem] shrink-0 text-ink" />
                <span className="flex-1 font-semibold">{named(t)}</span>
                {running ? (
                  <div className="w-[16rem] max-w-[50%]">
                    <InstallLine session={running} name={named(t)} />
                  </div>
                ) : (
                  <span className={cx("font-mono text-[1.02rem] tabular-nums", version ? "text-ink" : "text-ink-soft")}>
                    {version ?? m.notInstalled}
                  </span>
                )}
              </>
            )
            // Only an installed tool has anything to do next; one alone opens, so the step never hides its only card.
            return version && !running ? (
              <ToolNext key={t.id} tool={t} header={header} startOpen={ready.length === 1} leave={go} />
            ) : (
              <li key={t.id} className={row}>
                {header}
              </li>
            )
          })}
        </ul>
      )}
      <MachineSetting />
      <p className="max-w-[65ch] text-body text-ink-soft">{m.moreLater}</p>
      <section aria-label={m.next} className="flex flex-col gap-2">
        <h2 className="text-[1.05rem] font-semibold">{m.next}</h2>
        {/* Quiet on purpose: the tour at the foot leads, and these stay one click away (owner, 2026-11-05). */}
        <div className="-ml-3 flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" onClick={() => go(() => openSection("agents"))}>
            {m.agents}
          </Button>
        </div>
      </section>
    </div>
  )
}
