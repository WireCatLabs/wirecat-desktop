import { useId, useState } from "react"
import { findTool, signInMethods } from "@/domain/catalog"
import { ownerRefusal } from "@/domain/crm-owner"
import { type ExplainedFailure, explainFailure } from "@/domain/signin-failure"
import { openTool, useToolName } from "@/features/tools"
import { useMessages } from "@/i18n"
import { OpenLink } from "@/shared/OpenLink"
import { ReportThis } from "@/shared/ReportThis"
import { methodOf, useSignIn } from "@/shared/signin-store"
import { Button } from "@/ui/Button"
import { CopyButton } from "@/ui/CopyButton"
import { Disclosure } from "@/ui/Disclosure"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { useFieldError } from "@/ui/FieldError"
import { signinMessages } from "./messages"
import { wizardMessages } from "./messages-wizard"
import type { SignInView } from "./Stages"

/** The failure of this view in the window's words, with what to offer; null before anything failed. */
export function explainView(s: SignInView): ExplainedFailure | null {
  if (s.phase !== "failed" || !s.failure || !s.tool || !s.profile) return null
  const entry = findTool(s.tool)
  const others = entry && !entry.signIn?.pick ? signInMethods(entry).filter((m) => m.id !== s.method) : []
  return explainFailure({
    tool: s.tool,
    profile: s.profile,
    message: s.failure.message,
    code: s.failure.code,
    reason: s.failure.reason ?? null,
    at: s.failedAt,
    otherMethod: others.length > 0,
    terminal: Boolean(entry?.setup),
    page: s.hintPage ?? undefined,
    details: s.failure.details,
    takesOwner: Boolean(s.method && methodOf(s.tool, s.method)?.owner),
    device: s.method ? methodOf(s.tool, s.method)?.kind === "device" : false,
  })
}

/** The other way in the catalog has for this tool, if any. */
function otherMethod(s: Pick<SignInView, "tool" | "method">) {
  const entry = s.tool ? findTool(s.tool) : undefined
  if (!entry || entry.signIn?.pick) return undefined
  return signInMethods(entry).find((m) => m.id !== s.method)
}

/**
 * What went wrong, the likely cause, and the one thing to do; the dialog's own Try again is the action when it is a
 * retry. The tool's own words stay under Details, for the curious and for a report.
 */
export function FailureCard({ s, explained }: { s: SignInView; explained: ExplainedFailure }) {
  const m = useMessages(signinMessages)
  const wm = useMessages(wizardMessages)
  const tool = s.tool ? findTool(s.tool) : undefined
  const named = useToolName()
  const name = tool ? named(tool) : (s.tool ?? "")
  const text = wm.failure[explained.reason]
  const actions = [explained.primary, explained.fallback].filter((a) => a !== null)
  const other = otherMethod(s)
  const close = () => useSignIn.getState().close()
  // gthb's refusal lists the owners too: the picker shows them, and a report never carries them.
  const quiet = ownerRefusal(s.failure?.reason) || Boolean(explained.owners?.length)
  return (
    <ErrorNotice
      detail={
        <div className="flex flex-col gap-2">
          <p>{text.cause(name)}</p>
          {explained.owners && explained.owners.length > 0 && <OwnerChoice owners={explained.owners} />}
          {!quiet && (
            <Disclosure summary={wm.details}>
              <p className="selectable font-mono text-[0.85rem] break-words text-ink-soft">{s.failure?.message}</p>
            </Disclosure>
          )}
        </div>
      }
      action={
        <div className="flex flex-wrap gap-2">
          {actions.map((action) => {
            if ((action === "update" || action === "toolPage") && tool)
              return (
                <Button
                  key={action}
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    close()
                    openTool(tool.id)
                  }}
                >
                  {action === "update" ? wm.actions.update(name) : wm.actions.toolPage(name)}
                </Button>
              )
            if (action === "otherMethod" && other && s.tool && s.profile) {
              const { tool: id, profile, onFinish } = s
              return (
                <Button
                  key={action}
                  size="sm"
                  variant="secondary"
                  onClick={() => useSignIn.getState().start(id, profile, onFinish ?? undefined, other.id, true)}
                >
                  {m.switchTo(other.id, other.label)}
                </Button>
              )
            }
            if (action === "copy" && explained.copy) return <CopyCommand key={action} value={explained.copy} />
            if (action === "openPage" && explained.page) {
              const page = explained.page
              return (
                <OpenLink key={action} url={page}>
                  {wm.actions.openPage[explained.reason] ?? wm.actions.openPageOther}
                </OpenLink>
              )
            }
            return null
          })}
          {!quiet && (
            <ReportThis
              what={`Signing in to ${name} as ${s.profile}`}
              tool={s.tool}
              error={s.failure?.message ?? ""}
              onOpen={close}
            />
          )}
        </div>
      }
    >
      <span className="font-medium">{text.title(name)}</span>
    </ErrorNotice>
  )
}

/**
 * The accounts the tool listed, none picked for the owner (rule 3): the pick runs the same sign-in again with it, and
 * Continue with none picked says so at the list (rule 10).
 */
function OwnerChoice({ owners }: { owners: string[] }) {
  const wm = useMessages(wizardMessages)
  const id = useId()
  const [picked, setPicked] = useState<string | null>(null)
  const need = useFieldError(`${id}-owners`, { live: { problem: picked ? null : wm.actions.chooseOwner.need } })
  const go = () => {
    if (!picked) return need.fail()
    useSignIn.setState({ owner: picked, planMissing: null })
    useSignIn.getState().again()
  }
  return (
    <fieldset className="flex flex-col gap-1.5 border-0 p-0">
      <legend id={`${id}-legend`} className="mb-1 text-[0.9rem] font-medium text-ink">
        {wm.actions.chooseOwner.legend}
      </legend>
      <div
        id={`${id}-owners`}
        {...need.field}
        role="radiogroup"
        aria-labelledby={`${id}-legend`}
        className="flex flex-col gap-1"
      >
        {owners.map((owner, i) => (
          <label key={owner} className="flex items-center gap-2 text-body text-ink">
            <input
              // Try again is hidden here, so the dialog's focus lands on the list when the run ends.
              data-autofocus={i === 0 ? true : undefined}
              type="radio"
              name={`${id}-owner`}
              value={owner}
              checked={picked === owner}
              onChange={() => setPicked(owner)}
            />
            <span className="font-mono">{owner}</span>
          </label>
        ))}
      </div>
      {need.hint}
      <div>
        <Button size="sm" onClick={go}>
          {wm.actions.chooseOwner.run}
        </Button>
      </div>
    </fieldset>
  )
}

function CopyCommand({ value }: { value: string }) {
  const wm = useMessages(wizardMessages)
  return (
    <CopyButton value={value} label={wm.actions.copy} text={wm.actions.copy} title={value} size="sm" variant="ghost" />
  )
}
