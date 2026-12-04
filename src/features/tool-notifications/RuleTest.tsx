import { useLang, useMessages } from "@/i18n"
import { agoOrDate } from "@/i18n/ago"
import { errorText } from "@/shared/errors"
import { WcatError } from "@/shared/WcatError"
import { Button } from "@/ui/Button"
import { Dialog } from "@/ui/Dialog"
import { Skeleton } from "@/ui/Skeleton"
import { useRuleTest } from "./api"
import { toolNotificationMessages } from "./messages"

/** wcat's `rules test`: which of the newest stored events the rule would tell about. Sends and saves nothing. */
export function RuleTest({ rule, onClose }: { rule: string | null; onClose: () => void }) {
  const m = useMessages(toolNotificationMessages)
  const lang = useLang()
  const { data, error } = useRuleTest(rule)
  return (
    <Dialog
      open={rule !== null}
      title={m.testTitle(rule ?? "")}
      onClose={onClose}
      wide
      actions={
        <Button size="sm" onClick={onClose}>
          {m.close}
        </Button>
      }
    >
      <p className="text-[0.95rem] text-ink-soft">{m.testIntro}</p>
      {error ? (
        <div className="mt-3 flex flex-col gap-1">
          <p className="font-medium text-bad">{m.testFailed}</p>
          <WcatError text={errorText(error)} />
        </div>
      ) : !data ? (
        <div className="mt-3 flex flex-col gap-2">
          <Skeleton className="h-[1.4rem] w-full max-w-[24rem]" label={m.looking} />
          <Skeleton className="h-[5rem] w-full" />
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-2" role="status">
          <p className="font-medium">
            {m.testResult(data.events_tried, data.would_notify)}
            {data.would_notify === 0 && ` ${m.testNone}`}
          </p>
          {!data.enabled && <p className="text-[0.9rem] text-warn-ink">{m.testOff}</p>}
          {data.events.length > 0 && (
            <ul className="flex flex-col divide-y divide-line rounded-control border border-line text-[0.9rem]">
              {data.events.map((e) => (
                <li key={e.seq} className="selectable flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-[0.45rem]">
                  <span className="font-mono text-ink">{e.type}</span>
                  <span className="font-mono text-ink-soft">{e.tool}</span>
                  <time dateTime={e.at} className="ml-auto text-ink-dim">
                    {agoOrDate(e.at, lang)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Dialog>
  )
}
