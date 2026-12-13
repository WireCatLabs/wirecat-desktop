import { Lock, RefreshCw, Wifi } from "lucide-react"
import { type FormEvent, useCallback, useEffect, useId, useState } from "react"
import { formatBytes } from "@/domain/format"
import { useMessages } from "@/i18n"
import { platform } from "@/platform/bridge"
import type { BoxHealth as Health } from "@/platform/remote-schemas"
import { errorText } from "@/shared/errors"
import { Button } from "@/ui/Button"
import { Collapse } from "@/ui/Collapse"
import { Disclosure } from "@/ui/Disclosure"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { SecretField } from "@/ui/SecretField"
import { Skeleton } from "@/ui/Skeleton"
import { useBox } from "./box-store"
import { type BoxMessages, boxMessages } from "./messages-box"

type Network = NonNullable<Health["wifi"]>["networks"][number]
type Joined = { ssid: string; state: "joined" | "lost" }

/** A box with a Desktop older than this panel answers with the server's own refusal. */
const tooOld = (message: string) => message.includes("is not available on another computer yet")
/** A box that left the network often goes silent instead of closing: the call then ends at its time limit. */
const lost = (message: string) => message.includes("was lost") || message.includes("did not answer")

/** The box itself, read over the same SSH connection as its tools: read-only, except joining the network asked for. */
export function BoxHealth({ host }: { host: string }) {
  const m = useMessages(boxMessages)
  const keyring = useBox((s) => s.status?.keyring)
  const [health, setHealth] = useState<Health | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [joined, setJoined] = useState<Joined | null>(null)

  const read = useCallback(async () => {
    if (!platform.boxHealth) return
    setBusy(true)
    try {
      setHealth(await platform.boxHealth())
      setError(null)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    void read()
  }, [read])

  const again = () => {
    setJoined(null)
    void useBox.getState().check()
    void read()
  }

  const rows: [string, string][] = health
    ? [
        [m.temperature, health.temperatureC === null ? m.unknown : `${health.temperatureC.toFixed(1)} °C`],
        [m.memory, space(health.memory, m.unknown, m.freeOf)],
        [m.disk, space(health.disk, m.unknown, m.freeOf)],
        [m.uptime, health.uptimeS === null ? m.unknown : m.upFor(health.uptimeS)],
        [m.wifi, current(health, m)],
        [m.tailscale, health.tailscale === null ? m.unknown : health.tailscale ? m.tsUp : m.tsDown],
        [m.keyring, keyring === "locked" ? m.keyLocked : keyring === "unlocked" ? m.keyOpen : m.unknown],
        [m.upgrades, health.upgrades === null ? m.unknown : m.waiting(health.upgrades)],
      ]
    : []

  return (
    <section className="flex flex-col gap-2 rounded-control border border-line p-3" aria-label={m.statusHeading}>
      <div className="flex items-center gap-3">
        <h3 className="flex-1 font-medium">{m.statusHeading}</h3>
        <Button
          size="sm"
          variant="ghost"
          busy={busy}
          disabled={busy}
          icon={<RefreshCw className="size-4" aria-hidden />}
          onClick={again}
        >
          {m.refresh}
        </Button>
      </div>
      <Collapse open={error !== null}>
        {error &&
          (tooOld(error) ? (
            <ErrorNotice tone="warn">{m.healthOld}</ErrorNotice>
          ) : (
            <ErrorNotice raw={error}>{m.healthFailed}</ErrorNotice>
          ))}
      </Collapse>
      <Collapse open={health === null && error === null}>
        <Skeleton className="h-24 w-full max-w-[40rem]" label={m.checking} />
      </Collapse>
      <Collapse open={health !== null}>
        <dl className="grid max-w-[44rem] grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-[0.9rem]">
          {rows.map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-ink-soft">{name}</dt>
              <dd className="tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {health?.upgrades !== null && <p className="mt-1 text-[0.85rem] text-ink-dim">{m.upgradesWhy}</p>}
      </Collapse>
      <Collapse open={joined !== null}>
        {joined?.state === "joined" && (
          <p className="text-[0.9rem]" role="status">
            {m.joined(joined.ssid)}
          </p>
        )}
        {joined?.state === "lost" && (
          <ErrorNotice tone="warn" inline>
            {m.joinLost(joined.ssid)}
          </ErrorNotice>
        )}
      </Collapse>
      {health?.wifi && (
        <Disclosure summary={m.wifiHeading}>
          <WifiList
            host={host}
            wifi={health.wifi}
            tailscale={health.tailscale === true}
            onJoined={(ssid, state) => {
              setJoined({ ssid, state })
              if (state === "joined") void read()
            }}
          />
        </Disclosure>
      )}
    </section>
  )
}

function space(s: Health["memory"], unknown: string, freeOf: (free: string, total: string) => string) {
  return s ? freeOf(formatBytes(s.available), formatBytes(s.total)) : unknown
}

function current(health: Health, m: BoxMessages) {
  if (!health.wifi) return m.unknown
  const on = health.wifi.networks.find((n) => n.active)
  return on ? `${on.ssid} · ${on.signal}%` : m.noWifi
}

function WifiList({
  host,
  wifi,
  tailscale,
  onJoined,
}: {
  host: string
  wifi: NonNullable<Health["wifi"]>
  tailscale: boolean
  onJoined: (ssid: string, state: Joined["state"]) => void
}) {
  const m = useMessages(boxMessages)
  const [picked, setPicked] = useState<string | null>(null)
  return (
    <div className="flex max-w-[44rem] flex-col gap-2">
      {wifi.canJoin !== true && <ErrorNotice tone="warn">{m.needsPackage}</ErrorNotice>}
      {wifi.networks.length === 0 ? (
        <p className="text-[0.9rem] text-ink-soft">{m.noNetworks}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
          {wifi.networks.map((n) => (
            <li key={n.ssid} className="flex flex-col gap-2 px-3 py-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Wifi className="size-4 shrink-0 text-ink-dim" aria-hidden />
                <span className="min-w-0 flex-1 truncate font-medium">{n.ssid}</span>
                {n.security && <Lock className="size-3.5 shrink-0 text-ink-dim" aria-label={m.secured} />}
                <span className="w-12 text-right font-mono text-[0.85rem] tabular-nums text-ink-soft">{n.signal}%</span>
                {n.active ? (
                  <span className="w-20 text-right text-[0.85rem] text-ink-soft">{m.connected}</span>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="w-20"
                    disabled={wifi.canJoin !== true}
                    aria-expanded={picked === n.ssid}
                    onClick={() => setPicked(picked === n.ssid ? null : n.ssid)}
                  >
                    {m.join}
                  </Button>
                )}
              </div>
              <Collapse open={picked === n.ssid}>
                {picked === n.ssid && (
                  <JoinForm
                    host={host}
                    network={n}
                    tailscale={tailscale}
                    onDone={(state) => {
                      setPicked(null)
                      onJoined(n.ssid, state)
                    }}
                  />
                )}
              </Collapse>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** The password lives in this form's state only: sent once to the box, dropped when the form closes. */
function JoinForm({
  host,
  network,
  tailscale,
  onDone,
}: {
  host: string
  network: Network
  tailscale: boolean
  onDone: (state: Joined["state"]) => void
}) {
  const m = useMessages(boxMessages)
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const field = useId()
  const secured = network.security !== ""

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!platform.wifiJoin) return
    setBusy(true)
    setError(null)
    try {
      await platform.wifiJoin(network.ssid, secured ? password : null)
      setPassword("")
      onDone("joined")
    } catch (err) {
      const text = errorText(err)
      if (lost(text)) {
        setPassword("")
        onDone("lost")
      } else setError(text)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <ErrorNotice tone="warn" inline>
        {m.switchWarn(host, network.ssid)} {tailscale ? m.switchTailscale : m.switchNoTailscale}
      </ErrorNotice>
      {secured && (
        <div className="flex flex-col gap-1">
          <label htmlFor={field} className="text-[0.9rem] font-medium">
            {m.password(network.ssid)}
          </label>
          <div className="w-[18rem] max-w-full">
            <SecretField
              id={field}
              value={password}
              onChange={setPassword}
              showLabel={m.showPassword}
              hideLabel={m.hidePassword}
              disabled={busy}
            />
          </div>
        </div>
      )}
      <div>
        <Button type="submit" size="sm" variant="primary" busy={busy} disabled={busy || (secured && !password)}>
          {busy ? m.joining : m.joinNetwork(network.ssid)}
        </Button>
      </div>
      <Collapse open={error !== null}>
        <ErrorNotice inline>{error}</ErrorNotice>
      </Collapse>
    </form>
  )
}
