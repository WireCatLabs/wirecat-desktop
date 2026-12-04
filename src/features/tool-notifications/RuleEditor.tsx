import { CircleCheck } from "lucide-react"
import { type FormEvent, type ReactNode, useEffect, useId, useState } from "react"
import {
  blankRule,
  draftOfRule,
  LOCAL_ROUTES,
  RULE_NAME,
  type RuleDraft,
  ruleBodyOf,
} from "@/domain/tool-notifications"
import { useMessages } from "@/i18n"
import { errorText } from "@/shared/errors"
import { RoutePicker } from "@/shared/RoutePicker"
import { WcatError } from "@/shared/WcatError"
import { Button } from "@/ui/Button"
import { Checkbox } from "@/ui/Checkbox"
import { Collapse } from "@/ui/Collapse"
import { cx } from "@/ui/cx"
import { Dialog } from "@/ui/Dialog"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { useFieldError } from "@/ui/FieldError"
import { fieldClass } from "@/ui/field"
import { Skeleton } from "@/ui/Skeleton"
import { Switch } from "@/ui/Switch"
import { useRule, useRuleSave } from "./api"
import { toolNotificationMessages } from "./messages"

const isLocal = (route: string) => (LOCAL_ROUTES as readonly string[]).includes(route)

/** `rule` null for a new one. After a save the dialog stays and says so, with the next step (rule 9). */
export function RuleEditor({
  open,
  rule,
  onClose,
  onTest,
}: {
  open: boolean
  rule: string | null
  onClose: () => void
  onTest: (rule: string) => void
}) {
  const m = useMessages(toolNotificationMessages)
  const shown = useRule(open ? rule : null)
  const save = useRuleSave()
  const [draft, setDraft] = useState<RuleDraft | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  // A new rule is created once; a later save in the same dialog updates what the first one wrote.
  const [created, setCreated] = useState<string | null>(null)
  const ids = { name: useId(), on: useId(), match: useId(), quiet: useId(), dedupe: useId(), routes: useId() }
  const noName = useFieldError(ids.name)
  const noMatch = useFieldError(ids.match)
  const noRoute = useFieldError(ids.routes)
  const { reset } = save

  useEffect(() => {
    if (!open) return
    setSaved(null)
    setCreated(null)
    reset()
    noName.clear()
    noMatch.clear()
    noRoute.clear()
    setDraft(rule === null ? blankRule() : null)
  }, [open, rule, reset, noName.clear, noMatch.clear, noRoute.clear])

  useEffect(() => {
    if (open && rule !== null && shown.data) setDraft(draftOfRule(shown.data))
  }, [open, rule, shown.data])

  const change = (patch: Partial<RuleDraft>) => {
    setSaved(null)
    save.reset()
    setDraft((d) => (d ? { ...d, ...patch } : d))
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!draft || save.isPending) return
    const name = draft.name.trim()
    if (!name) return noName.fail((lang) => toolNotificationMessages[lang].enterName)
    if (!RULE_NAME.test(name)) return noName.fail((lang) => toolNotificationMessages[lang].badName)
    if (!draft.match.trim()) return noMatch.fail((lang) => toolNotificationMessages[lang].enterMatch)
    if (draft.to.length === 0) return noRoute.fail((lang) => toolNotificationMessages[lang].noRoute)
    const create = rule === null && created === null
    save.mutate(
      { name, body: ruleBodyOf(draft), create, enabled: draft.enabled },
      {
        onSuccess: (r) => {
          setSaved(r.name)
          if (create) setCreated(r.name)
        },
      },
    )
  }

  const editingName = rule ?? created
  const outbound = draft?.to.filter((r) => !isLocal(r)) ?? []
  const toggle = (route: string, on: boolean) =>
    draft && change({ to: on ? [...draft.to, route] : draft.to.filter((r) => r !== route) })

  return (
    <Dialog
      open={open}
      title={editingName ? m.editRuleTitle(editingName) : m.newRuleTitle}
      onClose={onClose}
      wide="xl"
      scroll
      tall
    >
      {shown.error ? (
        <ErrorNotice raw={errorText(shown.error)} inline>
          {m.ruleReadFailed}
        </ErrorNotice>
      ) : !draft ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-[2.4rem] w-full max-w-[24rem]" label={m.looking} />
          <Skeleton className="h-[6rem] w-full" />
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
          <div className="flex flex-wrap items-end gap-4">
            {editingName === null ? (
              <Field label={m.ruleName} hint={m.ruleNameHint} htmlFor={ids.name} className="min-w-[16rem] flex-1">
                <input
                  id={ids.name}
                  value={draft.name}
                  onChange={(e) => {
                    noName.clear()
                    change({ name: e.target.value })
                  }}
                  {...noName.field}
                  className={cx(fieldClass, "selectable font-mono", noName.error !== null && "border-bad")}
                />
                {noName.hint}
              </Field>
            ) : (
              <span className="flex-1" />
            )}
            <div className="flex items-center gap-2 pb-2 text-[0.95rem]">
              <Switch id={ids.on} checked={draft.enabled} onChange={(enabled) => change({ enabled })} />
              <label htmlFor={ids.on} className="cursor-pointer">
                {m.ruleOn}
              </label>
            </div>
          </div>
          <Field label={m.matchLabel} hint={m.matchHint} htmlFor={ids.match}>
            <input
              id={ids.match}
              value={draft.match}
              onChange={(e) => {
                noMatch.clear()
                change({ match: e.target.value })
              }}
              {...noMatch.field}
              className={cx(fieldClass, "selectable font-mono", noMatch.error !== null && "border-bad")}
            />
            {noMatch.hint}
          </Field>
          <fieldset id={ids.routes} className="flex flex-col gap-2" {...noRoute.field}>
            <legend className="mb-1 font-medium text-ink">{m.localRoutes}</legend>
            {(["desktop", "os"] as const).map((route) => (
              <label key={route} className="flex items-start gap-2 text-[0.95rem]">
                <Checkbox
                  checked={draft.to.includes(route)}
                  onChange={(on) => {
                    noRoute.clear()
                    toggle(route, on)
                  }}
                  className="mt-[0.2rem]"
                />
                <span>
                  {route === "os" ? m.routeOs : m.routeDesktop}
                  <span className="block text-[0.85rem] text-ink-soft">
                    {route === "os" ? m.routeOsHint : m.routeDesktopHint}
                  </span>
                </span>
              </label>
            ))}
            {noRoute.hint}
          </fieldset>
          <RoutePicker
            routes={outbound}
            label={m.moreRoutes}
            hint={m.moreRoutesHint}
            onChange={(more) => {
              noRoute.clear()
              change({ to: [...draft.to.filter(isLocal), ...more] })
            }}
          />
          <div className="flex flex-wrap gap-4">
            <Field label={m.quietLabel} hint={m.quietHint} htmlFor={ids.quiet} className="w-[16rem]">
              <input
                id={ids.quiet}
                value={draft.quietHours}
                placeholder="22:00-08:00"
                onChange={(e) => change({ quietHours: e.target.value })}
                className={cx(fieldClass, "selectable font-mono")}
              />
            </Field>
            <Field label={m.dedupeLabel} hint={m.dedupeHint} htmlFor={ids.dedupe} className="w-[16rem]">
              <input
                id={ids.dedupe}
                value={draft.dedupe}
                placeholder="1h"
                onChange={(e) => change({ dedupe: e.target.value })}
                className={cx(fieldClass, "selectable font-mono")}
              />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-[0.95rem]">
            <Checkbox checked={draft.bypassQuiet} onChange={(bypassQuiet) => change({ bypassQuiet })} />
            {m.bypassQuiet}
          </label>
          <Collapse open={save.error !== null}>{save.error && <WcatError text={errorText(save.error)} />}</Collapse>
          <Collapse open={saved !== null}>
            {saved && (
              <div role="status" className="flex flex-col gap-2 rounded-control border border-line px-3 py-3">
                <span className="flex items-center gap-2 font-medium">
                  <CircleCheck className="size-4 text-ok" aria-hidden />
                  {m.saved(saved)}
                </span>
                <span className="text-[0.9rem] text-ink-soft">{m.savedNext}</span>
                <div className="flex gap-2">
                  <Button size="sm" variant="primary" onClick={() => onTest(saved)}>
                    {m.test}
                  </Button>
                  <Button size="sm" onClick={onClose}>
                    {m.close}
                  </Button>
                </div>
              </div>
            )}
          </Collapse>
          <div className="flex gap-2">
            <Button type="submit" variant="primary" size="sm" busy={save.isPending}>
              {m.save}
            </Button>
            <Button size="sm" onClick={onClose}>
              {m.cancel}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  )
}

function Field(props: { label: string; hint: string; htmlFor: string; className?: string; children: ReactNode }) {
  return (
    <div className={cx("flex flex-col gap-[0.3rem]", props.className)}>
      <label htmlFor={props.htmlFor} className="font-medium text-ink">
        {props.label}
      </label>
      {props.children}
      <p className="text-[0.85rem] text-ink-soft">{props.hint}</p>
    </div>
  )
}
