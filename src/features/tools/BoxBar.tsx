import { RefreshCw } from "lucide-react"
import { useLang, useMessages } from "@/i18n"
import { lingerLine, timersKeyringLine, unlockLine } from "@/platform/box"
import { timersProblem } from "@/platform/remote-schemas"
import { ExtLink } from "@/shared/ExtLink"
import { remoteDocs, useRemoteHost } from "@/shared/remote-host"
import { Button } from "@/ui/Button"
import { Collapse } from "@/ui/Collapse"
import { CopyField } from "@/ui/CopyField"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { Segmented } from "@/ui/Segmented"
import { BoxHealth } from "./BoxHealth"
import { useBox } from "./box-store"
import { boxMessages } from "./messages-box"

const HERE = "here"

/**
 * Which computer the Tools page works on: this one, or the WireCat Box whose SSH address Settings keeps. Shown only
 * once an address is saved there, so a computer without a box sees nothing new.
 */
export function BoxBar() {
  const m = useMessages(boxMessages)
  const lang = useLang()
  const saved = useRemoteHost((s) => s.host.trim())
  const { host, status, error } = useBox()
  if (!saved && !host) return null
  const box = host ?? saved
  const timers = host ? timersProblem(status) : null
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Segmented
          size="md"
          label={m.computer}
          value={host ?? HERE}
          options={[
            { value: HERE, label: m.here },
            { value: box, label: box },
          ]}
          onChange={(v) => useBox.getState().show(v === HERE ? null : v)}
        />
        {host && (
          <p className="min-w-0 flex-1 basis-[20rem] text-[0.9rem] text-ink-soft" role="status">
            {status || error ? m.onBox(host, status?.version ?? null) : m.connecting(host)}
          </p>
        )}
        {host && <ExtLink href={remoteDocs(lang)}>{m.guide}</ExtLink>}
      </div>
      <Collapse open={host !== null && error !== null}>
        {error && <ErrorNotice raw={error}>{m.unreachable}</ErrorNotice>}
      </Collapse>
      <Collapse open={host !== null && Boolean(status?.credentialStorage) && status?.credentialStorage !== "keyring"}>
        {status?.credentialStorage && <ErrorNotice tone="warn">{m.files(status.credentialStorage)}</ErrorNotice>}
      </Collapse>
      <Collapse open={timers !== null}>{host && timers && <TimersNotice host={host} problem={timers} />}</Collapse>
      <Collapse open={host !== null && (status?.keyring === "locked" || status?.keyring === "absent")}>
        {host && <KeyringLocked host={host} absent={status?.keyring === "absent"} />}
      </Collapse>
      <Collapse open={host !== null && error === null}>{host && <BoxHealth key={host} host={host} />}</Collapse>
    </div>
  )
}

/** Why a new schedule on the box is refused, with the line that fixes it there when there is one. */
function TimersNotice({ host, problem }: { host: string; problem: "notimers" | "files" | "nolinger" }) {
  const m = useMessages(boxMessages)
  const fix =
    problem === "files"
      ? { why: m.timersFilesWhy, line: timersKeyringLine(host) }
      : problem === "nolinger"
        ? { why: m.nolingerWhy, line: lingerLine(host) }
        : null
  return (
    <ErrorNotice
      tone="warn"
      detail={
        fix && (
          <div className="flex flex-col gap-2">
            <p>{fix.why}</p>
            <CopyField value={fix.line} label={m.copy} wrap />
          </div>
        )
      }
    >
      {problem === "files" ? m.timersFiles : problem === "nolinger" ? m.nolinger : m.notimers}
    </ErrorNotice>
  )
}

/** Never "not signed in": the sign-ins are on the box, only closed until the owner unlocks them there. */
export function KeyringLocked({
  host,
  absent = false,
  inline = false,
}: {
  host: string
  absent?: boolean
  inline?: boolean
}) {
  const m = useMessages(boxMessages)
  const checking = useBox((s) => s.checking)
  return (
    <ErrorNotice
      tone="warn"
      inline={inline}
      action={
        <Button
          size="sm"
          busy={checking}
          disabled={checking}
          icon={<RefreshCw className="size-4" aria-hidden />}
          onClick={() => void useBox.getState().check()}
        >
          {checking ? m.checking : m.checkAgain}
        </Button>
      }
      detail={
        <div className="flex flex-col gap-2">
          <p>{absent ? m.absentWhy : m.lockedWhy}</p>
          <CopyField value={unlockLine(host)} label={m.copy} wrap />
        </div>
      }
    >
      {absent ? m.absent : m.locked}
    </ErrorNotice>
  )
}
