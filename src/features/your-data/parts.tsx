import { useEffect, useId, useRef, useState } from "react"
import { useMessages } from "@/i18n"
import { cx } from "@/ui/cx"
import { fieldFocus } from "@/ui/field"
import { yourDataMessages } from "./messages"

/** As owner.rs checks one: labels of letters, digits and inner dashes, at least two of them. */
const LABEL = /^[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?$/u
export const isDomain = (typed: string) => {
  const labels = typed.trim().replace(/\.$/, "").split(".")
  return labels.length > 1 && labels.every((l) => LABEL.test(l))
}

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

/**
 * A draft of what wcat holds. A new read replaces it only while the owner has not changed it, so a refused or half
 * done save keeps his words on screen.
 */
export function useDraft<T>(saved: T): [T, (next: T) => void] {
  const [draft, setDraft] = useState(saved)
  const base = useRef(saved)
  const key = JSON.stringify(saved)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `saved`, which is a new object on every render
  useEffect(() => {
    const before = JSON.stringify(base.current)
    base.current = saved
    setDraft((d) => (JSON.stringify(d) === before ? saved : d))
  }, [key])
  return [draft, setDraft]
}
