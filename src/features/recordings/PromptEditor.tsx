import { useEffect, useId, useState } from "react"
import { useMessages } from "@/i18n"
import { platform } from "@/platform/bridge"
import { errorText } from "@/shared/errors"
import { WcatError } from "@/shared/WcatError"
import { Button } from "@/ui/Button"
import { Collapse } from "@/ui/Collapse"
import { cx } from "@/ui/cx"
import { Dialog } from "@/ui/Dialog"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { useFieldError } from "@/ui/FieldError"
import { fieldClass } from "@/ui/field"
import { Skeleton } from "@/ui/Skeleton"
import { EXAMPLE, PROMPT_NAME } from "./draft"
import { recordingsMessages } from "./messages"

/**
 * A rule's prompt, kept by wcat in `templates` with its history: `name` null writes a new one of the owner's. wcat
 * checks that it renders before it saves; a built-in one edited here comes back with `wcat templates reset`.
 */
export function PromptEditor({
  open,
  name,
  onClose,
  onSaved,
}: {
  open: boolean
  name: string | null
  onClose: () => void
  onSaved: () => void
}) {
  const m = useMessages(recordingsMessages)
  const [text, setText] = useState<string | null>(null)
  const [newName, setNewName] = useState("")
  const [readError, setReadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const nameId = useId()
  const textId = useId()
  const noName = useFieldError(nameId)
  const noText = useFieldError(textId)

  // A new prompt, once saved, is edited from then on: wcat refuses to create the same name twice.
  const [created, setCreated] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let live = true
    setRefused(null)
    setSaved(false)
    setReadError(null)
    setNewName("")
    setCreated(null)
    noName.clear()
    noText.clear()
    if (name === null) {
      setText("")
      return
    }
    setText(null)
    platform.recordingPromptShow(name).then(
      (p) => live && setText(p.body),
      (e) => live && setReadError(errorText(e)),
    )
    return () => {
      live = false
    }
  }, [open, name, noName.clear, noText.clear])

  const save = async () => {
    if (text === null || saving) return
    const key = name ?? created ?? newName.trim()
    if (!key) return noName.fail((lang) => recordingsMessages[lang].enterPromptName)
    if (!PROMPT_NAME.test(key)) return noName.fail((lang) => recordingsMessages[lang].badPromptName)
    if (!text.trim()) return noText.fail((lang) => recordingsMessages[lang].enterPrompt)
    setSaving(true)
    setRefused(null)
    try {
      await platform.recordingPromptSave(key, text, name === null && created === null)
      if (name === null) setCreated(key)
      setSaved(true)
      onSaved()
    } catch (e) {
      setRefused(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      title={(name ?? created) ? m.promptTitle(name ?? created ?? "") : m.newPrompt}
      onClose={onClose}
      wide
      scroll
    >
      {readError ? (
        <ErrorNotice raw={readError} inline>
          {m.promptReadFailed}
        </ErrorNotice>
      ) : text === null ? (
        <Skeleton className="h-[14rem] w-full" label={m.looking} />
      ) : (
        <div className="flex flex-col gap-3">
          {name === null && created === null && (
            <div className="flex max-w-[22rem] flex-col gap-[0.3rem]">
              <label htmlFor={nameId} className="text-[0.9rem] text-ink-dim">
                {m.promptName}
              </label>
              <input
                id={nameId}
                value={newName}
                placeholder={EXAMPLE.prompt}
                onChange={(e) => {
                  noName.clear()
                  setSaved(false)
                  setNewName(e.target.value)
                }}
                {...noName.field}
                className={cx(fieldClass, "selectable font-mono")}
              />
              {noName.hint}
            </div>
          )}
          <div className="flex flex-col gap-[0.3rem]">
            <label htmlFor={textId} className="text-[0.9rem] text-ink-dim">
              {m.promptText}
            </label>
            <textarea
              id={textId}
              value={text}
              rows={14}
              spellCheck={false}
              onChange={(e) => {
                noText.clear()
                setSaved(false)
                setRefused(null)
                setText(e.target.value)
              }}
              {...noText.field}
              className={cx(fieldClass, "selectable h-auto py-2 font-mono text-[0.88rem]")}
            />
            {noText.hint}
            <p className="text-[0.85rem] text-ink-soft">{m.promptHelp}</p>
          </div>
          <Collapse open={refused !== null}>{refused && <WcatError text={refused} />}</Collapse>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" busy={saving} onClick={() => void save()}>
              {m.savePrompt}
            </Button>
            <Button size="sm" onClick={onClose}>
              {saved ? m.close : m.cancel}
            </Button>
            {saved && (
              <span role="status" className="text-[0.9rem] text-ink-soft">
                {m.promptSaved}
              </span>
            )}
          </div>
        </div>
      )}
    </Dialog>
  )
}
