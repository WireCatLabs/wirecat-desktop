import { type FormEvent, useId, useState } from "react"
import { findTool } from "@/domain/catalog"
import { useLang, useMessages } from "@/i18n"
import type { Diagnosis, Profile, ToolState } from "@/platform/bindings"
import { boxPlatform } from "@/platform/box"
import { platform } from "@/platform/bridge"
import { ExtLink } from "@/shared/ExtLink"
import { errorText } from "@/shared/errors"
import { remoteDocs, useRemoteHost } from "@/shared/remote-host"
import { ToolIcon } from "@/shared/ToolIcon"
import { Button } from "@/ui/Button"
import { Collapse } from "@/ui/Collapse"
import { Disclosure } from "@/ui/Disclosure"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { fieldClass } from "@/ui/field"
import { Pill } from "@/ui/Pill"
import { SectionTitle } from "@/ui/SectionTitle"
import { Skeleton } from "@/ui/Skeleton"
import { remoteMessages } from "./messages-remote"

type Looked = { host: string; tools: ToolState[] }

/**
 * Read only, over SSH (`remote.rs`): the first slice of the WireCat Box, plan docs/dev/plans/2026-12-13-remote-box.md.
 * The first-run setup shows the same form `bare`, under its own question, and learns from `onLooked` which address
 * answered.
 */
export function RemoteSetting({
  bare = false,
  onLooked,
}: {
  bare?: boolean
  onLooked?: (host: string | null) => void
} = {}) {
  const m = useMessages(remoteMessages)
  const lang = useLang()
  const { host, set } = useRemoteHost()
  const [draft, setDraft] = useState(host)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [looked, setLooked] = useState<Looked | null>(null)
  const head = useId()
  const field = useId()

  const look = async (e: FormEvent) => {
    e.preventDefault()
    const target = draft.trim()
    if (!target) return
    set(target)
    setBusy(true)
    setError(null)
    onLooked?.(null)
    try {
      setLooked({ host: target, tools: await boxPlatform(target, platform).detectTools(true) })
      onLooked?.(target)
    } catch (err) {
      setLooked(null)
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const installed = looked?.tools.filter((t) => t.installs.length > 0) ?? []
  return (
    <section aria-labelledby={bare ? undefined : head} className="flex flex-col gap-3">
      <div hidden={bare}>
        <div className="flex items-center gap-2">
          <SectionTitle as="h3" id={head}>
            {m.heading}
          </SectionTitle>
          <Pill size="sm">{m.badge}</Pill>
        </div>
        <p className="mt-1 max-w-[70ch] text-[0.9rem] text-ink-soft">{m.intro}</p>
      </div>
      <form onSubmit={look} className="flex flex-wrap items-center gap-3">
        <label htmlFor={field} className="font-medium">
          {m.address}
        </label>
        <div className="w-[18rem] max-w-full">
          <input
            id={field}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={m.placeholder}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className={`${fieldClass} font-mono`}
          />
        </div>
        <Button type="submit" size="sm" busy={busy} disabled={busy || !draft.trim()}>
          {busy ? m.looking : m.look}
        </Button>
        <ExtLink href={remoteDocs(lang)}>{m.guide}</ExtLink>
      </form>
      <Collapse open={error !== null}>
        <ErrorNotice inline>{error}</ErrorNotice>
      </Collapse>
      <Collapse open={busy && looked === null}>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-9 w-full max-w-[40rem]" label={m.looking} />
          <Skeleton className="h-9 w-full max-w-[40rem]" />
        </div>
      </Collapse>
      <Collapse open={looked !== null}>
        {looked && (
          <div className="flex max-w-[48rem] flex-col gap-2">
            <h4 className="font-medium">{m.installedOn(looked.host)}</h4>
            {installed.length === 0 ? (
              <p className="text-[0.9rem] text-ink-soft">{m.none}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
                {installed.map((t) => (
                  <RemoteTool key={`${looked.host}:${t.id}`} host={looked.host} tool={t} />
                ))}
              </ul>
            )}
            {installed.length > 0 && looked.tools.length > installed.length && (
              <p className="text-[0.85rem] text-ink-dim">{m.notThere(looked.tools.length - installed.length)}</p>
            )}
          </div>
        )}
      </Collapse>
    </section>
  )
}

type Checked =
  | { profile: string | null; state: "running" }
  | { profile: string | null; state: "done"; result: Diagnosis }

function RemoteTool({ host, tool }: { host: string; tool: ToolState }) {
  const m = useMessages(remoteMessages)
  const name = findTool(tool.id)?.name ?? tool.id
  const copy = tool.installs[0]
  const [profiles, setProfiles] = useState<Profile[] | null | "loading" | undefined>(undefined)
  const [checked, setChecked] = useState<Checked | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async (profile: string | null) => {
    setError(null)
    setChecked({ profile, state: "running" })
    try {
      setChecked({ profile, state: "done", result: await boxPlatform(host, platform).diagnose(tool.id, profile) })
    } catch (e) {
      setChecked(null)
      setError(errorText(e))
    }
  }

  // The profile is always the owner's choice (rule 3): a tool with profiles shows one Check per profile.
  const open = async () => {
    setError(null)
    setProfiles("loading")
    try {
      const found = await boxPlatform(host, platform).listProfiles(tool.id)
      setProfiles(found)
      if (found === null) await run(null)
    } catch (e) {
      setProfiles(undefined)
      setError(errorText(e))
    }
  }

  const running = checked?.state === "running"
  return (
    <li className="flex flex-col gap-2 px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <ToolIcon id={tool.id} className="size-5" />
        <span className="font-medium">{name}</span>
        <span className="font-mono text-[0.9rem] tabular-nums text-ink-soft">{copy?.version ?? "?"}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-[0.8rem] text-ink-dim" title={copy?.path}>
          {copy?.path}
        </span>
        {/* Stays in place once used, so the row never shifts; the panel below opens instead. */}
        <Button size="sm" variant="ghost" disabled={profiles !== undefined} onClick={open}>
          {m.check}
        </Button>
      </div>
      <Collapse open={profiles !== undefined && profiles !== null}>
        {profiles === "loading" ? (
          <Skeleton className="h-7 w-[16rem]" label={m.checking} />
        ) : Array.isArray(profiles) && profiles.length === 0 ? (
          <p className="text-[0.9rem] text-ink-soft">{m.noProfiles}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {Array.isArray(profiles) &&
              profiles.map((p) => (
                <Button
                  key={p.name}
                  size="sm"
                  busy={running && checked?.profile === p.name}
                  disabled={running}
                  onClick={() => run(p.name)}
                >
                  {m.checkProfile(p.name)}
                  {p.signedIn === false && (
                    <span className="text-ink-dim">
                      {" · "}
                      {m.signedOut}
                    </span>
                  )}
                </Button>
              ))}
          </div>
        )}
      </Collapse>
      <Collapse open={error !== null}>
        <ErrorNotice inline>{error}</ErrorNotice>
      </Collapse>
      <Collapse open={checked !== null}>
        {checked?.state === "running" && <Skeleton className="h-6 w-[20rem]" label={m.checking} />}
        {checked?.state === "done" && <CheckDone result={checked.result} />}
      </Collapse>
    </li>
  )
}

function CheckDone({ result }: { result: Diagnosis }) {
  const m = useMessages(remoteMessages)
  const seconds = (result.durationMs / 1000).toFixed(1)
  const ok = result.exitCode === 0
  return (
    <div className="flex flex-col gap-1.5" role="status">
      <p className={ok ? "text-[0.9rem]" : "text-[0.9rem] text-bad"}>
        {ok ? m.passed(seconds) : m.failed(String(result.exitCode ?? "?"), seconds)}
      </p>
      <Disclosure summary={m.report}>
        <p className="mb-1 font-mono text-[0.8rem] text-ink-dim">{result.command}</p>
        <pre className="selectable max-h-56 overflow-auto rounded-control bg-app-2 p-2.5 font-mono text-[0.85rem] leading-relaxed text-ink-soft">
          {JSON.stringify(result.report, null, 2) ?? result.stderr}
        </pre>
        <p className="mt-1.5 text-[0.85rem] text-ink-dim">{m.hidden}</p>
      </Disclosure>
    </div>
  )
}
