import { useId } from "react"
import { useMessages } from "@/i18n"
import { errorText } from "@/shared/errors"
import { writesMessages } from "@/shared/messages-writes"
import { useEveryToolWrites, useSetWrites } from "@/shared/writes"
import { Collapse } from "@/ui/Collapse"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { SectionTitle } from "@/ui/SectionTitle"
import { Skeleton } from "@/ui/Skeleton"
import { Switch } from "@/ui/Switch"

/** Settings, "Changes in every tool": cli-core's `writes.all`, read and changed through any installed tool. */
export function AllowChangesSetting() {
  const m = useMessages(writesMessages)
  const read = useEveryToolWrites()
  const set = useSetWrites()
  const head = useId()
  const switchId = useId()
  const stateId = useId()
  const found = read.data
  const failed = set.error ? errorText(set.error) : null
  // No installed tool asks for nothing: the section waits for one.
  if (read.fetchStatus === "idle" && read.status === "pending") return null
  return (
    <section id="allow-changes" aria-labelledby={head} className="flex scroll-mt-4 flex-col gap-3">
      <div>
        <SectionTitle as="h3" id={head}>
          {m.everyHeading}
        </SectionTitle>
        <p className="mt-1 max-w-[70ch] text-[0.9rem] text-ink-soft">{m.everyIntro}</p>
      </div>
      {read.error ? (
        <ErrorNotice raw={errorText(read.error)} inline>
          {m.readFailed}
        </ErrorNotice>
      ) : found === undefined ? (
        <Skeleton className="h-[2.25rem] w-full max-w-[28rem]" label={m.looking} />
      ) : found === null ? (
        <p className="text-[0.9rem] text-ink-soft">{m.everyNone}</p>
      ) : (
        <div className="flex max-w-[44rem] items-start gap-3">
          <Switch
            id={switchId}
            checked={found.all.on}
            disabled={found.all.locked || set.isPending}
            onChange={(on) => set.mutate({ id: found.tool, all: true, on })}
            aria-describedby={stateId}
            className="mt-[0.1rem]"
          />
          <div className="flex flex-col gap-0.5">
            <label htmlFor={switchId} className="cursor-pointer font-medium">
              {m.everySwitch}
            </label>
            <p id={stateId} className="text-[0.9rem] text-ink-soft" aria-live="polite">
              {found.all.locked && found.all.from ? m.locked(found.all.from) : found.all.on ? m.everyOn : m.everyOff}
            </p>
          </div>
        </div>
      )}
      <Collapse open={Boolean(failed)}>
        <ErrorNotice inline raw={failed} detail={set.variables?.on ? m.ownerOnly : undefined}>
          {m.setFailed}
        </ErrorNotice>
      </Collapse>
    </section>
  )
}
