import { LogIn } from "lucide-react"
import { useEffect, useId, useState } from "react"
import {
  type CatalogTool,
  doctorNeedsProfile,
  freshHere,
  syncNeedsProfile,
  syncSchedules,
  syncsHere,
} from "@/domain/catalog"
import { advice } from "@/domain/sync"
import { openSettingsAt } from "@/features/config"
import { formatNumber, useMessages } from "@/i18n"
import { platform } from "@/platform/bridge"
import type { Profile } from "@/platform/schemas"
import { ACCOUNT_NAME_MAX, nameOf, useAccountNames } from "@/shared/account-names-store"
import { errorText } from "@/shared/errors"
import { Button } from "@/ui/Button"
import { Collapse } from "@/ui/Collapse"
import { cx } from "@/ui/cx"
import { Pill } from "@/ui/Pill"
import { Skeleton } from "@/ui/Skeleton"
import { type MenuItem, SplitButton } from "@/ui/SplitButton"
import { CheckPanel, useCheck } from "./CheckResult"
import { CrmOwnerSettings } from "./CrmOwnerSettings"
import { useOwnerPanel } from "./crm-owner-store"
import { DriveFoldersSettings } from "./DriveFoldersSettings"
import { MailRules, useMailRulesCount } from "./MailRules"
import { toolsMessages } from "./messages"
import { accountsMessages } from "./messages-accounts"
import { crmOwnerMessages } from "./messages-crm-owner"
import { mailRulesMessages } from "./messages-mail-rules"
import { RemoveAccountDialog } from "./RemoveAccount"
import { reconnect } from "./SignInLost"
import { FreshStatus, SyncButton, SyncFollowUp, SyncStatus, SyncStatusLoading, useSyncControl } from "./Sync"
import { ScheduleLoading, SyncSchedule } from "./SyncSchedule"

const ROW_BOX = "flex flex-col gap-1.5 px-3 py-2"

// Asked once per tool: the installed version answers from its own command list, which only an update changes.
const renames = new Map<string, Promise<boolean>>()
const renamesHere = (id: string) => {
  let known = renames.get(id)
  if (!known) {
    known = platform.accountRenameSupported(id).catch(() => false)
    renames.set(id, known)
  }
  return known
}

function useRenames(tool: CatalogTool) {
  const offered = Boolean(tool.accountRemove?.remove)
  const [can, setCan] = useState(false)
  useEffect(() => {
    if (!offered) return
    let live = true
    void renamesHere(tool.id).then((yes) => live && setCan(yes))
    return () => {
      live = false
    }
  }, [offered, tool.id])
  return can
}

/**
 * One account of a tool, the same wherever accounts are listed: its name and state, Sync where the tool syncs per
 * profile, and "⋯" with the rest. What an action answers opens under the row it came from.
 */
export function AccountRow(props: {
  tool: CatalogTool
  profile: Profile
  onReload: () => void
  /** Off on the setup's sign-in step, which leads to the sync itself. */
  sync?: boolean | undefined
  /** The tool forgot this account: the row folds away before the list reloads. */
  leaving?: boolean
  onForgotten?: () => void
}) {
  const { tool, profile: p, onReload, leaving = false, onForgotten = onReload } = props
  const m = useMessages(accountsMessages).row
  const check = useCheck(tool)
  const [folders, setFolders] = useState(false)
  const om = useMessages(crmOwnerMessages)
  const ownerOpen = useOwnerPanel((s) => s.open === `${tool.id}:${p.name}`)
  const [rules, setRules] = useState(false)
  const hasRules = !!tool.mailRules && p.signedIn !== false
  const [removing, setRemoving] = useState<"remove" | "signOut" | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [changingId, setChangingId] = useState(false)
  const renamesId = useRenames(tool)
  const syncs = (props.sync ?? true) && syncsHere(tool) && syncNeedsProfile(tool) && p.signedIn !== false
  const fresh = (props.sync ?? true) && freshHere(tool) && p.signedIn !== false

  const signIn = () => reconnect(tool, p.name, onReload)

  const items: MenuItem[] = [
    ...(doctorNeedsProfile(tool)
      ? [{ label: check.running ? m.checking : m.check, disabled: check.running, onSelect: () => check.run(p.name) }]
      : []),
    ...(tool.folderPicker && p.signedIn === true ? [{ label: m.folders, onSelect: () => setFolders(true) }] : []),
    ...(tool.crm?.owner && p.signedIn !== false
      ? [{ label: om.menu(tool.name), onSelect: () => useOwnerPanel.getState().show(tool.id, p.name) }]
      : []),
    ...(tool.setup
      ? [
          {
            label: p.signedIn === false ? m.signInAgain : p.signedIn === true ? m.signInFresh : m.signIn,
            onSelect: signIn,
          },
        ]
      : []),
    ...(tool.settings?.perProfile ? [{ label: m.settings, onSelect: () => openSettingsAt(tool.id, p.name) }] : []),
    { label: m.rename, onSelect: () => setRenaming(true) },
    ...(renamesId ? [{ label: m.changeId, onSelect: () => setChangingId(true) }] : []),
    ...(tool.accountRemove?.signOut && p.signedIn !== false
      ? [{ label: m.signOut, onSelect: () => setRemoving("signOut") }]
      : []),
    { label: m.remove, danger: true, onSelect: () => setRemoving("remove") },
  ]

  return (
    <li
      className={cx("transition-colors duration-(--motion-slow)", leaving && "border-transparent")}
      aria-label={m.region(tool.name, p.name)}
    >
      <Collapse open={!leaving} className={ROW_BOX}>
        <RowLine
          tool={tool}
          profile={p}
          syncs={syncs}
          fresh={fresh}
          items={items}
          onSignIn={signIn}
          rules={hasRules && <RulesButton tool={tool} profile={p.name} onOpen={() => setRules(true)} />}
        />
        <Collapse open={check.shown}>
          <CheckPanel tool={tool} c={check} onClose={check.clear} />
        </Collapse>
        <Collapse open={folders}>
          <DriveFoldersSettings tool={tool} profile={p.name} onClose={() => setFolders(false)} />
        </Collapse>
        <Collapse open={ownerOpen}>
          {ownerOpen && (
            <CrmOwnerSettings tool={tool} profile={p.name} onClose={() => useOwnerPanel.getState().hide()} />
          )}
        </Collapse>
        <Collapse open={renaming}>
          {renaming && <Rename tool={tool.id} profile={p.name} onClose={() => setRenaming(false)} />}
        </Collapse>
        <Collapse open={changingId}>
          {changingId && (
            <ChangeId
              tool={tool}
              profile={p.name}
              onClose={() => setChangingId(false)}
              onChanged={() => {
                setChangingId(false)
                check.clear()
                onReload()
              }}
            />
          )}
        </Collapse>
      </Collapse>
      {hasRules && <MailRules tool={tool} profile={p.name} open={rules} onClose={() => setRules(false)} />}
      <RemoveAccountDialog
        tool={tool}
        profile={p.name}
        open={removing !== null}
        signOutOnly={removing === "signOut"}
        onClose={() => setRemoving(null)}
        onRemoved={() => {
          check.clear()
          setFolders(false)
          setRules(false)
          onReload()
        }}
        onForgotten={() => {
          check.clear()
          setFolders(false)
          setRules(false)
          useAccountNames.getState().forget(tool.id, p.name)
          onForgotten()
        }}
        onSignIn={signIn}
      />
    </li>
  )
}

/** "Rules · 42": the mailbox's rules open in a dialog, so a long list never stretches the account list. */
function RulesButton(props: { tool: CatalogTool; profile: string; onOpen: () => void }) {
  const { tool, profile, onOpen } = props
  const m = useMessages(mailRulesMessages)
  const count = useMailRulesCount(tool, profile)
  return (
    <Button size="sm" variant="secondary" onClick={onOpen} title={m.buttonLabel(profile)} data-place="mail-rules">
      {count === null ? m.button : m.buttonCount(formatNumber(count))}
    </Button>
  )
}

function RowLine(props: {
  tool: CatalogTool
  profile: Profile
  syncs: boolean
  fresh: boolean
  items: MenuItem[]
  onSignIn: () => void
  rules: React.ReactNode
}) {
  const { tool, profile: p, syncs, fresh, items, onSignIn, rules } = props
  const m = useMessages(accountsMessages).row
  const health = useMessages(toolsMessages).health
  const menu = <SplitButton compact items={items} menuLabel={m.menu(p.name)} moreLabel={m.more} />
  const state = (
    <>
      {p.signedIn === true && <Pill tone="brand">{health.signedIn}</Pill>}
      {p.signedIn === false && <Pill tone="warn">{health.notSignedIn}</Pill>}
    </>
  )
  const signIn = p.signedIn === false && tool.setup && (
    <Button size="sm" onClick={onSignIn} icon={<LogIn className="size-4" aria-hidden />}>
      {m.signInAgain}
    </Button>
  )
  const name = <AccountName tool={tool.id} profile={p.name} />
  if (fresh) return <FreshLine tool={tool} profile={p.name} name={name} state={state} menu={menu} />
  if (!syncs)
    return (
      <PlainLine
        name={name}
        state={state}
        action={
          <>
            {rules}
            {signIn}
          </>
        }
        menu={menu}
      />
    )
  return <SyncingLine tool={tool} profile={p.name} name={name} state={state} rules={rules} menu={menu} />
}

/** An account row's line without sync. Its placeholder fills the same slots, so both have one height. `name` is
 * the whole name element: the owner's name and the profile id, or a placeholder in the name's font. */
function PlainLine(props: {
  name: React.ReactNode
  state?: React.ReactNode
  action?: React.ReactNode
  menu: React.ReactNode
}) {
  return (
    <div className="flex min-h-8 items-center gap-3">
      {props.name}
      {props.state}
      <span className="flex-1" />
      {props.action}
      {props.menu}
    </div>
  )
}

/**
 * Where a syncing account row puts its parts. The real row and its placeholder both go through it, so the placeholder
 * cannot drift from the row's height when the row changes.
 */
function SyncingFrame(props: {
  label?: string
  place?: string
  name: React.ReactNode
  state?: React.ReactNode
  status: React.ReactNode
  /** Beside Sync: "Rules · 42" on a mailbox. */
  rules?: React.ReactNode
  button: React.ReactNode
  menu: React.ReactNode
  followUp?: React.ReactNode
  schedule: React.ReactNode
}) {
  return (
    <section className="flex flex-col gap-1.5" data-place={props.place} aria-label={props.label}>
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex min-w-0 items-center gap-3">
            {props.name}
            {props.state}
          </div>
          {props.status}
        </div>
        {props.rules}
        {props.button}
        {props.menu}
      </div>
      {props.followUp}
      {props.schedule}
    </section>
  )
}

/**
 * An account row while the profiles are read, in the row's own frame: name, status line, Sync, "⋯" and the schedule
 * line where the finished row has them.
 */
export function AccountRowPlaceholder(props: {
  tool: CatalogTool
  label?: string | undefined
  sync?: boolean | undefined
}) {
  const { tool, label, sync = true } = props
  const name = (
    <span className="min-w-0 truncate font-medium">
      <Skeleton chars={8} label={label} />
    </span>
  )
  const menu = <Skeleton className="size-8" />
  const rules = tool.mailRules && <Skeleton className="h-8 w-24" />
  const syncs = sync && syncsHere(tool) && syncNeedsProfile(tool)
  return (
    <li>
      <div className={ROW_BOX}>
        {syncs ? (
          <SyncingFrame
            name={name}
            status={<SyncStatusLoading />}
            rules={rules}
            button={<Skeleton className="h-8 w-28" />}
            menu={menu}
            schedule={syncSchedules(tool) && <ScheduleLoading />}
          />
        ) : (
          <PlainLine name={name} action={rules} menu={menu} />
        )}
      </div>
    </li>
  )
}

/** The row of a profile that syncs: when it last synced under the name, Sync beside the menu. */
function SyncingLine(props: {
  tool: CatalogTool
  profile: string
  name: React.ReactNode
  state: React.ReactNode
  rules: React.ReactNode
  menu: React.ReactNode
}) {
  const { tool, profile, name, state, rules, menu } = props
  const c = useSyncControl(tool, profile)
  const health = useMessages(toolsMessages).health
  // The row's pill reads a local file, so a sign-in the service just refused would still say "signed in".
  const lost = c.run?.phase === "failed" && c.run.failure && advice(c.run.failure).kind === "signedOut"
  return (
    <SyncingFrame
      label={`${tool.name} ${profile}`}
      place={`sync:${tool.id}`}
      name={name}
      state={lost ? <Pill tone="warn">{health.notSignedIn}</Pill> : state}
      status={<SyncStatus c={c} />}
      rules={rules}
      button={<SyncButton c={c} name={`${tool.name} ${profile}`} />}
      menu={menu}
      followUp={<SyncFollowUp c={c} />}
      schedule={<SyncSchedule tool={tool} profile={profile} />}
    />
  )
}

/** The row of a profile with no sync to start (wa): how fresh its data is under the name, and no Sync. */
function FreshLine(props: {
  tool: CatalogTool
  profile: string
  name: React.ReactNode
  state: React.ReactNode
  menu: React.ReactNode
}) {
  const c = useSyncControl(props.tool, props.profile)
  return (
    <SyncingFrame
      name={props.name}
      state={props.state}
      status={<FreshStatus c={c} />}
      button={null}
      menu={props.menu}
      schedule={null}
    />
  )
}

/** The owner's name for the account when it has one, with the profile id beside it: commands still use the id. */
function AccountName({ tool, profile }: { tool: string; profile: string }) {
  const m = useMessages(accountsMessages).row
  const name = useAccountNames((s) => nameOf(s.names, tool, profile))
  if (!name) return <span className="min-w-0 truncate font-medium">{profile}</span>
  return (
    <span className="flex min-w-0 items-baseline gap-2">
      <span className="min-w-0 truncate font-medium">{name}</span>
      <span className="shrink-0 font-mono text-[0.85rem] text-ink-dim" title={m.profileId(profile)}>
        {profile}
      </span>
    </span>
  )
}

/** A name of the owner's own, kept by WireCat; the tool and its profile never change. */
function Rename({ tool, profile, onClose }: { tool: string; profile: string; onClose: () => void }) {
  const m = useMessages(accountsMessages).row
  const id = useId()
  const current = useAccountNames((s) => nameOf(s.names, tool, profile))
  const [value, setValue] = useState(current ?? "")
  const save = (name: string) => {
    useAccountNames.getState().rename(tool, profile, name)
    onClose()
  }
  return (
    <form
      className="flex flex-col gap-1.5 pt-1"
      onSubmit={(e) => {
        e.preventDefault()
        save(value)
      }}
    >
      <label htmlFor={id} className="text-[0.9rem] font-medium text-ink">
        {m.renameLabel(profile)}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={id}
          // biome-ignore lint/a11y/noAutofocus: the field is what Rename opened
          autoFocus
          value={value}
          maxLength={ACCOUNT_NAME_MAX}
          placeholder={profile}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose()
          }}
          aria-describedby={`${id}-hint`}
          className="h-9 min-w-[14rem] flex-1 rounded-control border border-line-strong bg-app px-3 text-body text-ink"
        />
        <Button size="sm" variant="primary" type="submit">
          {m.renameSave}
        </Button>
        {current && (
          <Button size="sm" variant="secondary" onClick={() => save("")}>
            {m.renameReset}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onClose}>
          {m.renameCancel}
        </Button>
      </div>
      <p id={`${id}-hint`} className="text-[0.85rem] text-ink-soft">
        {m.renameHint(profile)}
      </p>
    </form>
  )
}

/**
 * The profile id itself, through the tool's own `account rename`: the sign-in, settings and data move with it. The
 * owner's own name for the account follows.
 */
function ChangeId(props: { tool: CatalogTool; profile: string; onClose: () => void; onChanged: () => void }) {
  const { tool, profile, onClose, onChanged } = props
  const m = useMessages(accountsMessages).row
  const id = useId()
  const [value, setValue] = useState("")
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const change = async () => {
    const next = value.trim()
    if (!next || next === profile) return onClose()
    setBusy(true)
    setProblem(null)
    try {
      const done = await platform.accountRename(tool.id, profile, next)
      if (done.result === "renamed") {
        const names = useAccountNames.getState()
        const name = nameOf(names.names, tool.id, profile)
        if (name) names.rename(tool.id, next, name)
        names.forget(tool.id, profile)
        return onChanged()
      }
      setProblem(
        done.result === "tooOld"
          ? m.changeIdTooOld(tool.name)
          : done.result === "usedByAgents"
            ? m.changeIdAgents(done.agents.join(", "))
            : done.message,
      )
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="flex flex-col gap-1.5 pt-1"
      onSubmit={(e) => {
        e.preventDefault()
        void change()
      }}
    >
      <label htmlFor={id} className="text-[0.9rem] font-medium text-ink">
        {m.changeIdLabel(profile)}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={id}
          // biome-ignore lint/a11y/noAutofocus: the field is what "Change profile id" opened
          autoFocus
          value={value}
          placeholder={profile}
          disabled={busy}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose()
          }}
          aria-describedby={`${id}-hint`}
          className="h-9 min-w-[14rem] flex-1 rounded-control border border-line-strong bg-app px-3 font-mono text-body text-ink"
        />
        <Button size="sm" variant="primary" type="submit" disabled={busy}>
          {busy ? m.changeIdSaving : m.changeIdSave}
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose} disabled={busy}>
          {m.renameCancel}
        </Button>
      </div>
      <p id={`${id}-hint`} className="text-[0.85rem] text-ink-soft">
        {m.changeIdHint}
      </p>
      {problem && (
        <p role="alert" className="text-[0.9rem] text-warn-ink">
          {problem}
        </p>
      )}
    </form>
  )
}
