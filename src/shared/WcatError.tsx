import { cx } from "@/ui/cx"
import { ErrorNotice } from "@/ui/ErrorNotice"

/** wcat's own message as it printed it: what happened, then its Why, Fix and Next lines. */
export function WcatText({ text, className }: { text: string; className?: string }) {
  return <span className={cx("selectable whitespace-pre-line break-words", className)}>{text}</span>
}

/** A refusal wcat printed, in a notice. */
export function WcatError({ text, tone = "bad" }: { text: string; tone?: "bad" | "warn" }) {
  return (
    <ErrorNotice inline tone={tone}>
      <WcatText text={text} />
    </ErrorNotice>
  )
}
