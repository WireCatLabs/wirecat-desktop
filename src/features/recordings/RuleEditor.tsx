import { CircleCheck } from "lucide-react"
import { type FormEvent, useEffect, useId, useState } from "react"
import { formatNumber, useLang, useMessages } from "@/i18n"
import { platform } from "@/platform/bridge"
import { errorText } from "@/shared/errors"
import { WcatError } from "@/shared/WcatError"
import { Button } from "@/ui/Button"
import { Checkbox } from "@/ui/Checkbox"
import { Collapse } from "@/ui/Collapse"
import { cx } from "@/ui/cx"
import { Dialog } from "@/ui/Dialog"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { useFieldError } from "@/ui/FieldError"
import { fieldClass } from "@/ui/field"
import { NumberField } from "@/ui/NumberField"
import { Skeleton } from "@/ui/Skeleton"
import { Switch } from "@/ui/Switch"
import { bodyOf, DAILY_TOKENS, type Draft, draftOf, fresh, MAX_DAILY_TOKENS, RULE_NAME } from "./draft"
import { recordingsMessages } from "./messages"
import { PromptEditor } from "./PromptEditor"
import { Group, Places, Sources, Steps } from "./RuleFields"
import { useRecordings } from "./store"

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
  const m = useMessages(recordingsMessages)
  const lang = useLang()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [prompt, setPrompt] = useState<{ name: string | null } | null>(null)
  // The rule as wcat has it now: a second save in the same dialog updates what the first one wrote.
  const [original, setOriginal] = useState<string | null>(rule)
  const nameId = useId()
  const limitId = useId()
  const onId = useId()
  const noName = useFieldError(nameId)

  useEffect(() => {
    if (!open) return
    let live = true
    setSaved(null)
    setRefused(null)
    setReadError(null)
    setPrompt(null)
    setOriginal(rule)
    noName.clear()
    void useRecordings.getState().loadPrompts()
    if (rule === null) {
      setDraft(fresh())
      return
    }
    setDraft(null)
    platform.recordingRuleShow(rule).then(
      (r) => live && setDraft(draftOf(r.name, r.enabled, r.body)),
      (e) => live && setReadError(errorText(e)),
    )
    return () => {
      live = false
    }
  }, [open, rule, noName.clear])

  const change = (patch: Partial<Draft>) => {
    setSaved(null)
    setRefused(null)
    setDraft((d) => (d ? { ...d, ...patch } : d))
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!draft || saving) return
    const name = draft.name.trim()
    if (!name) return noName.fail((lang) => recordingsMessages[lang].enterName)
    if (!RULE_NAME.test(name)) return noName.fail((lang) => recordingsMessages[lang].badRuleName)
    setSaving(true)
    setRefused(null)
    try {
      const done = await platform.recordingRuleSave(original, name, bodyOf(draft), draft.enabled)
      setOriginal(done.name)
      setSaved(done.name)
      await Promise.all([useRecordings.getState().loadRules(), useRecordings.getState().load()])
    } catch (err) {
      setRefused(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Dialog open={open} title={original ? m.editRule(original) : m.newRule} onClose={onClose} wide="xl" scroll tall>
        {readError ? (
          <ErrorNotice raw={readError} inline>
            {m.ruleReadFailed}
          </ErrorNotice>
        ) : !draft ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-[2.4rem] w-full max-w-[24rem]" label={m.looking} />
            <Skeleton className="h-[6rem] w-full" />
            <Skeleton className="h-[6rem] w-full" />
          </div>
        ) : (
          <form onSubmit={save} className="flex flex-col gap-5" noValidate>
            <div className="flex flex-wrap items-end gap-4">
              <div className="flex min-w-[16rem] flex-1 flex-col gap-[0.3rem]">
                <label htmlFor={nameId} className="text-[0.9rem] text-ink-dim">
                  {m.ruleName}
                </label>
                <input
                  id={nameId}
                  value={draft.name}
                  onChange={(e) => {
                    noName.clear()
                    change({ name: e.target.value })
                  }}
                  {...noName.field}
                  className={cx(fieldClass, "selectable", noName.error !== null && "border-bad")}
                />
                {noName.hint}
              </div>
              <div className="flex items-center gap-2 pb-2 text-[0.95rem]">
                <Switch id={onId} checked={draft.enabled} onChange={(enabled) => change({ enabled })} />
                <label htmlFor={onId} className="cursor-pointer">
                  {m.ruleOn}
                </label>
              </div>
            </div>
            <Sources draft={draft} change={change} />
            <Steps draft={draft} change={change} onEditPrompt={(name) => setPrompt({ name })} />
            <Places draft={draft} change={change} />
            <Group title={m.when}>
              <label className="flex items-start gap-2 text-[0.95rem]">
                <Checkbox
                  checked={draft.askFirst}
                  onChange={(askFirst) => change({ askFirst })}
                  className="mt-[0.2rem]"
                />
                <span>
                  {m.askFirst}
                  <span className="block text-[0.85rem] text-ink-soft">{m.askFirstHelp}</span>
                </span>
              </label>
              <div className="flex flex-col gap-[0.3rem]">
                <label htmlFor={limitId} className="text-[0.9rem] text-ink-dim">
                  {m.dailyLimit}
                </label>
                <NumberField
                  id={limitId}
                  value={draft.tokensPerDay}
                  onChange={(tokensPerDay) => change({ tokensPerDay })}
                  min={1}
                  max={MAX_DAILY_TOKENS}
                  step={100_000}
                  className="w-[12rem]"
                />
                <p className="text-[0.85rem] text-ink-soft">{m.dailyLimitHelp(formatNumber(DAILY_TOKENS, lang))}</p>
              </div>
            </Group>
            <Collapse open={refused !== null}>{refused && <WcatError text={refused} />}</Collapse>
            <Collapse open={saved !== null}>
              {saved && (
                <div role="status" className="flex flex-col gap-2 rounded-control border border-line px-3 py-3">
                  <span className="flex items-center gap-2 font-medium">
                    <CircleCheck className="size-4 text-ok" aria-hidden />
                    {m.savedRule(saved)}
                  </span>
                  <span className="text-[0.9rem] text-ink-soft">{m.savedNext}</span>
                  <div className="flex gap-2">
                    <Button size="sm" variant="primary" onClick={() => onTest(saved)}>
                      {m.testRule}
                    </Button>
                    <Button size="sm" onClick={onClose}>
                      {m.close}
                    </Button>
                  </div>
                </div>
              )}
            </Collapse>
            <div className="flex gap-2">
              <Button type="submit" variant="primary" size="sm" busy={saving}>
                {m.saveRule}
              </Button>
              <Button size="sm" onClick={onClose}>
                {m.cancel}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
      <PromptEditor
        open={open && prompt !== null}
        name={prompt?.name ?? null}
        onClose={() => setPrompt(null)}
        onSaved={() => void useRecordings.getState().loadPrompts()}
      />
    </>
  )
}
