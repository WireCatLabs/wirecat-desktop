import { useQuery } from "@tanstack/react-query"
import { X } from "lucide-react"
import { type ReactNode, useId, useState } from "react"
import { useMessages } from "@/i18n"
import type { RouteChoices } from "@/platform/bindings"
import { Button } from "@/ui/Button"
import { Combobox } from "@/ui/Combobox"
import { cx } from "@/ui/cx"
import { useFieldError } from "@/ui/FieldError"
import { Select } from "@/ui/Select"
import { type RouteKind, routeMessages } from "./messages-routes"
import { routeChoicesQuery } from "./query"

type RouteText = (typeof routeMessages)["en"]

const PREFIX: Record<RouteKind, string> = { telegramBot: "telegram-bot", email: "email" }
const NO_CHOICES: RouteChoices = { bots: [], ownChats: [], mailboxes: [] }

/** `telegram-bot:personal/user:1001` read back for display; the picker only ever builds this shape. */
const parsedRoute = (route: string): { kind: RouteKind; profile: string; to: string } | null => {
  const m = /^(telegram-bot|email):([^/]+)\/(.+)$/.exec(route)
  if (!m) return null
  return { kind: m[1] === "email" ? "email" : "telegramBot", profile: m[2] ?? "", to: m[3] ?? "" }
}

const nameOf = (route: string, m: RouteText) => {
  const p = parsedRoute(route)
  return p ? `${m.routeKinds[p.kind]} (${p.profile} → ${p.to})` : route
}

/** A route as the picker names it ("Telegram bot (alerts → user:1001)"), or as written when it is no such route. */
export function useRouteName() {
  const m = useMessages(routeMessages)
  return (route: string) => nameOf(route, m)
}

/** What the account and the chat or address fields suggest; the owner may still type any other. */
function suggestions(choices: RouteChoices, kind: RouteKind, profile: string, m: RouteText) {
  if (kind === "telegramBot")
    return {
      accounts: choices.bots,
      targets: choices.ownChats.map((c) => c.value),
      notes: Object.fromEntries(choices.ownChats.map((c) => [c.value, m.ownChat(c.profile)])),
    }
  const boxes = choices.mailboxes.filter((b) => b.address)
  // The account's own address first: a message sent to the mailbox it comes from.
  const mine = boxes.filter((b) => b.profile === profile.trim())
  const ordered = [...mine, ...boxes.filter((b) => !mine.includes(b))]
  const targets = [...new Set(ordered.map((b) => b.address ?? ""))]
  return {
    accounts: choices.mailboxes.map((b) => b.profile),
    targets,
    notes: Object.fromEntries(ordered.map((b) => [b.address ?? "", m.ownMailbox(b.profile)])),
  }
}

/**
 * Routes that leave the computer (a Telegram bot, a mail account), as cli-core's `--deliver-to` takes them: the list
 * with a remove button each, and a row that adds one, offering the owner's bots, own chats and mailboxes.
 */
export function RoutePicker({
  routes,
  onChange,
  label,
  hint,
}: {
  routes: string[]
  onChange: (r: string[]) => void
  label: string
  hint: string
}) {
  const m = useMessages(routeMessages)
  const kindId = useId()
  const [kind, setKind] = useState<RouteKind>("telegramBot")
  const [profile, setProfile] = useState("")
  const [to, setTo] = useState("")
  const { data } = useQuery(routeChoicesQuery)
  const offer = suggestions(data ?? NO_CHOICES, kind, profile, m)
  const draft = `${PREFIX[kind]}:${profile.trim()}/${to.trim()}`
  const rowId = useId()
  const ids = { profile: useId(), to: useId() }
  const hintIds = { profileHint: `${ids.profile}-hint`, toHint: `${ids.to}-hint` }
  const need = useFieldError(rowId, {
    live: { problem: parsedRoute(draft) ? null : (l) => routeMessages[l].routeIncomplete(kind) },
  })
  const add = () => {
    if (!parsedRoute(draft)) return need.fail()
    if (!routes.includes(draft)) onChange([...routes, draft])
    setTo("")
    need.clear()
  }
  return (
    <div className="flex flex-col gap-1.5">
      <p className="font-medium text-ink">{label}</p>
      <p className="text-[0.85rem] text-ink-dim">{hint}</p>
      {routes.length > 0 && (
        <ul className="flex flex-col gap-1">
          {routes.map((r) => {
            const name = nameOf(r, m)
            return (
              <li key={r} className="flex items-center gap-2 text-ink">
                <span>{name}</span>
                <button
                  type="button"
                  aria-label={m.removeRoute(name)}
                  onClick={() => onChange(routes.filter((x) => x !== r))}
                  className="cursor-pointer rounded p-0.5 text-ink-dim hover:text-ink"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <div id={rowId} className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <RouteColumn label={m.routeKind} htmlFor={kindId}>
          <Select
            id={kindId}
            value={kind}
            onChange={setKind}
            options={[
              { value: "telegramBot", label: m.routeKinds.telegramBot },
              { value: "email", label: m.routeKinds.email },
            ]}
          />
        </RouteColumn>
        <RouteColumn
          label={m.routeProfileLabel(kind)}
          hint={m.routeProfileHint(kind)}
          htmlFor={ids.profile}
          width="w-[10rem]"
        >
          <Combobox
            id={ids.profile}
            value={profile}
            onChange={setProfile}
            aria-invalid={(need.error !== null && !profile.trim()) || undefined}
            aria-describedby={cx(hintIds.profileHint, need.field["aria-describedby"]) || undefined}
            options={offer.accounts}
          />
        </RouteColumn>
        <RouteColumn label={m.routeToLabel(kind)} hint={m.routeToHint(kind)} htmlFor={ids.to} width="w-[14rem]">
          <Combobox
            id={ids.to}
            value={to}
            onChange={setTo}
            aria-invalid={(need.error !== null && !to.trim()) || undefined}
            aria-describedby={cx(hintIds.toHint, need.field["aria-describedby"]) || undefined}
            options={offer.targets}
            notes={offer.notes}
          />
        </RouteColumn>
        <RouteColumn label={m.addRoute} hideLabel>
          <Button variant="secondary" onClick={add}>
            {m.addRoute}
          </Button>
        </RouteColumn>
      </div>
      {need.hint}
    </div>
  )
}

/** One field of the route row: its label on top and a one-line hint under it, so the row's fields line up. */
function RouteColumn(props: {
  label: string
  hint?: string
  htmlFor?: string
  width?: string
  hideLabel?: boolean
  children: ReactNode
}) {
  return (
    <div className={cx("flex flex-col gap-1", props.width)}>
      {props.hideLabel ? (
        <span aria-hidden className="invisible text-[0.85rem]">
          {props.label}
        </span>
      ) : (
        <label htmlFor={props.htmlFor} className="text-[0.85rem] text-ink-soft">
          {props.label}
        </label>
      )}
      {props.children}
      {props.hint && (
        <p id={props.htmlFor && `${props.htmlFor}-hint`} className="text-[0.8rem] text-ink-dim">
          {props.hint}
        </p>
      )}
    </div>
  )
}
