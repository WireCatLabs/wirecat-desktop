import { Send } from "lucide-react"
import { useEffect, useId, useState } from "react"
import { useMessages } from "@/i18n"
import { WcatError } from "@/shared/WcatError"
import { Button } from "@/ui/Button"
import { Collapse } from "@/ui/Collapse"
import { cx } from "@/ui/cx"
import { Dialog } from "@/ui/Dialog"
import { useFieldError } from "@/ui/FieldError"
import { fieldClass } from "@/ui/field"
import { recordingsMessages } from "./messages"
import { useRecordings } from "./store"

/**
 * A proposal's text, changed by the owner before Send. wcat sends the edit instead of the proposed text and marks it
 * edited; unchanged text is sent as proposed, so it is not marked.
 */
export function ProposalEditor({
  open,
  reference,
  id,
  place,
  proposed,
  onClose,
}: {
  open: boolean
  reference: string
  id: number
  place: string
  proposed: string
  onClose: () => void
}) {
  const m = useMessages(recordingsMessages)
  const busy = useRecordings((s) => s.busy)
  const failed = useRecordings((s) => (s.failed?.at === `decide:${id}` ? s.failed.text : null))
  const [text, setText] = useState(proposed)
  const [sent, setSent] = useState(false)
  const [held, setHeld] = useState(false)
  const textId = useId()
  const help = useId()
  const empty = useFieldError(textId)

  useEffect(() => {
    if (!open) return
    setText(proposed)
    setSent(false)
    setHeld(false)
    empty.clear()
    // A refusal of an earlier attempt is not about what the owner is about to send.
    useRecordings.setState((s) => (s.failed?.at === `decide:${id}` ? { failed: null } : {}))
  }, [open, proposed, id, empty.clear])

  // Escape or a click outside keeps an unsent edit once, and says so; Cancel is the owner's own choice.
  const canClose = () => {
    if (busy === `decide:${id}`) return false
    if (!sent && text !== proposed && !held) {
      setHeld(true)
      return false
    }
    return true
  }

  const send = async () => {
    if (busy || sent) return
    if (!text.trim()) return empty.fail((lang) => recordingsMessages[lang].enterText)
    const ok = await useRecordings.getState().decide(reference, id, true, text === proposed ? undefined : text)
    if (ok) setSent(true)
  }

  return (
    <Dialog open={open} title={m.editTitle(place)} onClose={onClose} canClose={canClose} wide scroll>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-[0.3rem]">
          <label htmlFor={textId} className="text-[0.9rem] text-ink-dim">
            {m.editText}
          </label>
          <textarea
            id={textId}
            value={text}
            rows={12}
            readOnly={sent}
            onChange={(e) => {
              empty.clear()
              setText(e.target.value)
            }}
            {...empty.field}
            aria-describedby={[empty.field["aria-describedby"], help].filter(Boolean).join(" ")}
            className={cx(fieldClass, "selectable h-auto py-2 text-[0.9rem]")}
          />
          {empty.hint}
          <p id={help} className="text-[0.85rem] text-ink-soft">
            {m.editNote}
          </p>
        </div>
        <Collapse open={failed !== null}>{failed && <WcatError text={failed} />}</Collapse>
        <Collapse open={held && !sent}>
          <p role="status" className="text-[0.9rem] text-warn">
            {m.editHeld}
          </p>
        </Collapse>
        <div className="flex flex-wrap items-center gap-2">
          {!sent && (
            <Button
              size="sm"
              variant="primary"
              icon={<Send className="size-4" aria-hidden />}
              busy={busy === `decide:${id}`}
              disabled={busy !== null && busy !== `decide:${id}`}
              onClick={() => void send()}
            >
              {m.sendEdited}
            </Button>
          )}
          <Button size="sm" onClick={onClose}>
            {sent ? m.close : m.cancel}
          </Button>
          {sent && (
            <span role="status" className="text-[0.9rem] text-ink-soft">
              {m.sentEdited}
            </span>
          )}
        </div>
      </div>
    </Dialog>
  )
}
