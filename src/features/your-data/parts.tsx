import { useId } from "react"
import { useMessages } from "@/i18n"
import { cx } from "@/ui/cx"
import { fieldFocus } from "@/ui/field"
import { yourDataMessages } from "./messages"

export const card = "flex min-w-0 flex-col gap-3 rounded-rack border border-line-strong bg-app px-[1.3rem] py-[1.1rem]"
const area = `selectable w-full rounded-control border border-line-strong bg-app px-[0.625rem] py-[0.5rem] text-[0.92rem] text-ink placeholder:text-ink-dim ${fieldFocus}`

/** A text agents read about the owner or a company. One cut by wcat is shown, never saved back shorter. */
export function AboutField(props: {
  label: string
  hint: string
  value: string
  onChange: (text: string) => void
  truncated: boolean
}) {
  const m = useMessages(yourDataMessages)
  const id = useId()
  const hintId = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[0.9rem] text-ink-soft">
        {props.label}
      </label>
      <textarea
        id={id}
        aria-describedby={hintId}
        rows={6}
        value={props.value}
        readOnly={props.truncated}
        onChange={(e) => props.onChange(e.target.value)}
        className={cx(area, "max-w-[70ch]", props.truncated && "text-ink-soft")}
      />
      <p id={hintId} className="text-[0.85rem] text-ink-dim">
        {props.truncated ? m.truncated : props.hint}
      </p>
    </div>
  )
}

export function Saved({ shown }: { shown: boolean }) {
  const m = useMessages(yourDataMessages)
  return (
    <span role="status" className="text-[0.88rem] text-ink-soft">
      {shown ? m.saved : ""}
    </span>
  )
}
