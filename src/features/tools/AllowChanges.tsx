import { useId } from "react"
import type { CatalogTool } from "@/domain/catalog"
import { useMessages } from "@/i18n"
import { errorText } from "@/shared/errors"
import { goSettingsAt } from "@/shared/go-ai-model"
import { writesMessages } from "@/shared/messages-writes"
import { useSetWrites, useWrites } from "@/shared/writes"
import { Button } from "@/ui/Button"
import { Collapse } from "@/ui/Collapse"
import { cx } from "@/ui/cx"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { noticeBox } from "@/ui/notice"
import { Switch } from "@/ui/Switch"

/** The tool's own "Allow changes" switch. A version without it reports none, and then nothing is shown. */
export function AllowChanges({ tool }: { tool: CatalogTool }) {
  const m = useMessages(writesMessages)
  const read = useWrites(tool.id)
  const set = useSetWrites()
  const head = useId()
  const switchId = useId()
  const stateId = useId()
  const writes = read.data
  const own = writes?.tool
  const failed = set.error ? errorText(set.error) : null
  // Folded until the tool answers: an older version has no switch, and a section that showed first would then vanish.
  return (
    <Collapse open={Boolean(own) || Boolean(read.error)} frameClassName="lg:col-span-2">
      <section aria-labelledby={head} className="flex min-w-0 flex-col gap-3 border-line border-t pt-4">
        <h4 id={head} className="text-[1.02rem] font-semibold text-ink">
          {m.heading}
        </h4>
        {read.error ? (
          <ErrorNotice raw={errorText(read.error)} inline>
            {m.readFailed}
          </ErrorNotice>
        ) : (
          own && (
            <div className="flex max-w-[44rem] items-start gap-3">
              <Switch
                id={switchId}
                checked={own.on}
                disabled={own.locked || set.isPending}
                onChange={(on) => set.mutate({ id: tool.id, all: false, on })}
                aria-describedby={stateId}
                className="mt-[0.1rem]"
              />
              <div className="flex flex-col gap-0.5">
                <label htmlFor={switchId} className="cursor-pointer font-medium">
                  {m.toolSwitch(tool.name)}
                </label>
                <p id={stateId} className="text-[0.9rem] text-ink-soft" aria-live="polite">
                  {own.locked && own.from ? m.locked(own.from) : own.on ? m.toolOn(tool.name) : m.toolOff(tool.name)}
                </p>
              </div>
            </div>
          )
        )}
        <Collapse open={writes?.all?.on === false}>
          <div className={cx("flex flex-wrap items-center gap-x-3 gap-y-1", noticeBox("warn"))}>
            <p className="min-w-0 flex-1 text-[0.9rem] text-ink">{m.overridden}</p>
            <Button size="sm" variant="ghost" onClick={() => goSettingsAt("allow-changes")}>
              {m.openSettings}
            </Button>
          </div>
        </Collapse>
        <Collapse open={Boolean(failed)}>
          <ErrorNotice inline raw={failed} detail={set.variables?.on ? m.ownerOnly : undefined}>
            {m.setFailed}
          </ErrorNotice>
        </Collapse>
      </section>
    </Collapse>
  )
}
