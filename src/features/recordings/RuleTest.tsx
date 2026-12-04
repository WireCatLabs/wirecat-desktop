import { Sparkles } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { formatNumber, useLang, useMessages } from "@/i18n"
import { platform } from "@/platform/bridge"
import type { RuleTest as Tested } from "@/platform/recordings-schemas"
import { errorText } from "@/shared/errors"
import { WcatError } from "@/shared/WcatError"
import { Button } from "@/ui/Button"
import { Collapse } from "@/ui/Collapse"
import { cx } from "@/ui/cx"
import { Dialog } from "@/ui/Dialog"
import { EmptyState } from "@/ui/EmptyState"
import { noticeBox } from "@/ui/notice"
import { Skeleton } from "@/ui/Skeleton"
import { recordingsMessages } from "./messages"
import { OutputText } from "./parts"

type One = { ref: string; answer: Tested | null; error: string | null; drafted: boolean }

/**
 * "Test rule": wcat's `rules test`, which saves and sends nothing. Drafting asks each step's model on one recording; it
 * spends tokens and sends that transcript to the model, so the owner agrees to it first, here.
 */
export function RuleTest({ rule, onClose }: { rule: string | null; onClose: () => void }) {
  const m = useMessages(recordingsMessages)
  const lang = useLang()
  const [week, setWeek] = useState<Tested | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [one, setOne] = useState<One | null>(null)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)

  // An answer for a rule the dialog no longer shows is dropped.
  const shown = useRef(rule)

  useEffect(() => {
    shown.current = rule
    setWeek(null)
    setError(null)
    setOne(null)
    setAsking(false)
    setBusy(false)
    if (rule === null) return
    platform.recordingRuleTest(rule, null, false).then(
      (w) => shown.current === rule && setWeek(w),
      (e) => shown.current === rule && setError(errorText(e)),
    )
  }, [rule])

  const pick = async (ref: string, draft: boolean) => {
    if (rule === null || busy) return
    const still = () => shown.current === rule
    setBusy(true)
    setAsking(false)
    setOne((o) => ({ ref, answer: draft && o?.ref === ref ? o.answer : null, error: null, drafted: draft }))
    try {
      const answer = await platform.recordingRuleTest(rule, ref, draft)
      if (still()) setOne({ ref, answer, error: null, drafted: draft })
    } catch (e) {
      if (still()) setOne({ ref, answer: null, error: errorText(e), drafted: draft })
    } finally {
      if (still()) setBusy(false)
    }
  }

  const recordings = week?.recordings ?? []
  return (
    <Dialog open={rule !== null} title={m.testTitle(rule ?? "")} onClose={onClose} wide="xl" scroll tall>
      <div className="flex flex-col gap-4">
        <p className="text-[0.9rem] text-ink-soft">{m.testIntro}</p>
        {error ? (
          <WcatError text={error} />
        ) : week === null ? (
          <Skeleton className="h-[8rem] w-full" label={m.testing} />
        ) : recordings.length === 0 ? (
          <EmptyState title={m.testNone} />
        ) : (
          <ul className="flex flex-col gap-1.5" aria-label={m.testList}>
            {recordings.map((r) => (
              <li key={r.ref}>
                <button
                  type="button"
                  aria-pressed={one?.ref === r.ref}
                  onClick={() => void pick(r.ref, false)}
                  className={cx(
                    "flex w-full items-center gap-3 rounded-control border px-3 py-2 text-left hover:bg-app-2",
                    one?.ref === r.ref ? "border-brand" : "border-line",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{r.title ?? r.ref}</span>
                  <span className="text-[0.85rem] text-ink-soft">
                    {r.transcript ? m.hasTranscript : m.noTranscript}
                    {r.tokens ? ` · ${m.tokens(formatNumber(r.tokens, lang))}` : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {one && (
          <OneRecording
            one={one}
            busy={busy}
            asking={asking}
            setAsking={setAsking}
            onDraft={() => void pick(one.ref, true)}
          />
        )}
      </div>
    </Dialog>
  )
}

function OneRecording({
  one,
  busy,
  asking,
  setAsking,
  onDraft,
}: {
  one: One
  busy: boolean
  asking: boolean
  setAsking: (v: boolean) => void
  onDraft: () => void
}) {
  const m = useMessages(recordingsMessages)
  const lang = useLang()
  const steps = one.answer?.steps ?? []
  return (
    <section aria-label={m.testOne} className="flex flex-col gap-3 border-line border-t pt-4">
      {one.error && <WcatError text={one.error} />}
      {!one.answer && !one.error && (
        <Skeleton className="h-[10rem] w-full" label={one.drafted ? m.drafting : m.testing} />
      )}
      {steps.map((s) => (
        <div key={s.step} className="flex flex-col gap-1.5">
          <span className="font-medium">
            {m.stepLine(s.step, s.model ?? m.models.default)}
            {s.tokens ? (
              <span className="font-normal text-ink-soft"> · {m.tokens(formatNumber(s.tokens, lang))}</span>
            ) : null}
          </span>
          {s.problem && <WcatError text={s.problem} tone="warn" />}
          {s.output !== null && s.output !== undefined && (
            <>
              <span className="text-[0.85rem] text-ink-dim">{m.draftOutput}</span>
              <OutputText output={s.output} />
            </>
          )}
          {s.prompt && (
            <details>
              <summary className="cursor-pointer text-[0.88rem] text-ink-soft">{m.wholePrompt}</summary>
              <OutputText output={s.prompt} />
            </details>
          )}
        </div>
      ))}
      {one.answer && (
        <div className="flex flex-col gap-2">
          <Collapse open={asking}>
            <div className={cx(noticeBox("warn"), "flex flex-col gap-2 text-[0.9rem]")}>
              <span>{m.draftWarning}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="primary" busy={busy} onClick={onDraft}>
                  {m.draftNow}
                </Button>
                <Button size="sm" onClick={() => setAsking(false)}>
                  {m.cancel}
                </Button>
              </div>
            </div>
          </Collapse>
          {!asking && (
            <div>
              <Button
                size="sm"
                icon={<Sparkles className="size-4" aria-hidden />}
                busy={busy}
                onClick={() => setAsking(true)}
              >
                {m.draftWithModel}
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
