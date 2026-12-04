import { FlaskConical, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react"
import { useEffect, useId, useState } from "react"
import { ruleRemoval } from "@/domain/tool-notifications"
import { useMessages } from "@/i18n"
import type { NotificationRule } from "@/platform/tool-notifications-schemas"
import { errorText } from "@/shared/errors"
import { useRouteName } from "@/shared/RoutePicker"
import { ToolNeeded } from "@/shared/ToolNeeded"
import { useTools } from "@/shared/tools-store"
import { WcatError } from "@/shared/WcatError"
import { Button } from "@/ui/Button"
import { Dialog } from "@/ui/Dialog"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { Pill } from "@/ui/Pill"
import { SectionTitle } from "@/ui/SectionTitle"
import { Skeleton } from "@/ui/Skeleton"
import { Switch } from "@/ui/Switch"
import { useRuleDelete, useRuleEnable, useRules } from "./api"
import { toolNotificationMessages } from "./messages"
import { RuleEditor } from "./RuleEditor"
import { RuleTest } from "./RuleTest"
import { RULES_SECTION, useToolNotifications } from "./store"

/** Settings, "Tool alerts": wcat's notification rules, which decide what the tools tell the owner and where. */
export function RulesSetting() {
  const m = useMessages(toolNotificationMessages)
  const head = useId()
  const memo = useTools((s) => (s.installs.memo?.length ?? 0) > 0)
  const known = useTools((s) => s.installs.memo !== undefined)
  const gate = useToolNotifications((s) => s.gate)
  const pollError = useToolNotifications((s) => s.error)
  const [editing, setEditing] = useState<{ rule: string | null } | null>(null)
  const [testing, setTesting] = useState<string | null>(null)

  useEffect(() => {
    if (memo && useToolNotifications.getState().gate === null) void useToolNotifications.getState().poll()
  }, [memo])

  if (known && !memo) return null
  return (
    <section id={RULES_SECTION} aria-labelledby={head} className="flex scroll-mt-4 flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <SectionTitle as="h3" id={head}>
            {m.heading}
          </SectionTitle>
          <p className="mt-1 max-w-[70ch] text-[0.9rem] text-ink-soft">{m.settingsIntro}</p>
        </div>
        {gate === "ready" && (
          <Button size="sm" icon={<Plus className="size-4" aria-hidden />} onClick={() => setEditing({ rule: null })}>
            {m.newRule}
          </Button>
        )}
      </div>
      {gate === null && pollError ? (
        <ErrorNotice
          raw={pollError}
          inline
          action={
            <Button size="sm" onClick={() => void useToolNotifications.getState().poll()}>
              {m.readAgain}
            </Button>
          }
        >
          {m.readFailed}
        </ErrorNotice>
      ) : gate === null ? (
        <RulesSkeleton />
      ) : gate === "ready" ? (
        <Rules onEdit={(rule) => setEditing({ rule })} onTest={setTesting} />
      ) : (
        <ToolNeeded gap={{ kind: "old", tool: "memo", version: gate.version, need: gate.need }} inline />
      )}
      <RuleEditor
        open={editing !== null}
        rule={editing?.rule ?? null}
        onClose={() => setEditing(null)}
        onTest={(rule) => {
          setEditing(null)
          setTesting(rule)
        }}
      />
      <RuleTest rule={testing} onClose={() => setTesting(null)} />
    </section>
  )
}

function RulesSkeleton() {
  const m = useMessages(toolNotificationMessages)
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-[6.2rem] w-full" label={m.looking} />
      <Skeleton className="h-[6.2rem] w-full" />
    </div>
  )
}

function Rules({ onEdit, onTest }: { onEdit: (rule: string) => void; onTest: (rule: string) => void }) {
  const m = useMessages(toolNotificationMessages)
  const { data, error, refetch } = useRules(true)
  const [removing, setRemoving] = useState<NotificationRule | null>(null)
  if (error)
    return (
      <ErrorNotice
        raw={errorText(error)}
        inline
        action={
          <Button size="sm" onClick={() => void refetch()}>
            {m.readAgain}
          </Button>
        }
      >
        {m.rulesFailed}
      </ErrorNotice>
    )
  if (!data) return <RulesSkeleton />
  return (
    <>
      <ul aria-label={m.rules} className="flex flex-col gap-2">
        {data.map((r) => (
          <RuleRow key={r.name} rule={r} onEdit={onEdit} onTest={onTest} onRemove={setRemoving} />
        ))}
      </ul>
      <RemoveRule rule={removing} onClose={() => setRemoving(null)} />
    </>
  )
}

function RuleRow({
  rule,
  onEdit,
  onTest,
  onRemove,
}: {
  rule: NotificationRule
  onEdit: (r: string) => void
  onTest: (r: string) => void
  onRemove: (r: NotificationRule) => void
}) {
  const m = useMessages(toolNotificationMessages)
  const routeName = useRouteName()
  const enable = useRuleEnable()
  const removal = ruleRemoval(rule)
  const lines = [
    [m.events, rule.match],
    [m.sendsTo, rule.to.map((r) => m.routeNames[r] ?? routeName(r)).join(", ") || m.none],
    [m.quiet, rule.quiet_hours ?? m.none],
    [m.dedupe, rule.dedupe],
  ] as const
  return (
    <li className="flex flex-col gap-2 rounded-control border border-line px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <Switch
          checked={enable.isPending ? (enable.variables?.enabled ?? rule.enabled) : rule.enabled}
          disabled={enable.isPending}
          onChange={(enabled) => enable.mutate({ name: rule.name, enabled })}
          aria-label={m.ruleSwitch(rule.name)}
        />
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate font-medium font-mono">{rule.name}</span>
          {rule.shipped && (
            <Pill size="sm" tone="neutral">
              {m.shipped}
            </Pill>
          )}
          {rule.changed && (
            <Pill size="sm" tone="brand">
              {m.changed}
            </Pill>
          )}
        </span>
        <Button size="sm" icon={<FlaskConical className="size-4" aria-hidden />} onClick={() => onTest(rule.name)}>
          {m.test}
        </Button>
        <Button size="sm" icon={<Pencil className="size-4" aria-hidden />} onClick={() => onEdit(rule.name)}>
          {m.edit}
        </Button>
        {removal && (
          <Button
            size="sm"
            variant="ghost"
            aria-label={removal === "delete" ? m.deleteRule(rule.name) : m.restoreRule(rule.name)}
            title={removal === "delete" ? m.delete : m.restore}
            icon={
              removal === "delete" ? (
                <Trash2 className="size-4" aria-hidden />
              ) : (
                <RotateCcw className="size-4" aria-hidden />
              )
            }
            onClick={() => onRemove(rule)}
          />
        )}
      </div>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-0.5 text-[0.88rem]">
        {lines.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-dim">{k}</dt>
            <dd className="selectable text-ink-soft">{v}</dd>
          </div>
        ))}
      </dl>
      {enable.error && <WcatError text={errorText(enable.error)} />}
    </li>
  )
}

function RemoveRule({ rule, onClose }: { rule: NotificationRule | null; onClose: () => void }) {
  const m = useMessages(toolNotificationMessages)
  const remove = useRuleDelete()
  const restore = rule ? ruleRemoval(rule) === "restore" : false
  const name = rule?.name ?? ""
  useEffect(() => {
    if (rule) remove.reset()
  }, [rule, remove.reset])
  return (
    <Dialog
      open={rule !== null}
      title={restore ? m.restoreTitle(name) : m.deleteTitle(name)}
      onClose={onClose}
      actions={
        <>
          <Button size="sm" onClick={onClose} data-autofocus>
            {m.cancel}
          </Button>
          <Button
            size="sm"
            variant="danger"
            busy={remove.isPending}
            onClick={() => rule && remove.mutate(rule.name, { onSuccess: onClose })}
          >
            {restore ? m.restore : m.delete}
          </Button>
        </>
      }
    >
      <p className="text-[0.95rem]">{restore ? m.restoreBody : m.deleteBody}</p>
      {remove.error && <WcatError text={errorText(remove.error)} />}
    </Dialog>
  )
}
