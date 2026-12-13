import type { Diagnosis, SyncSchedule, ToolState } from "./bindings"
import { CommandError, TOO_OLD } from "./command-error"
import { delay } from "./mock-delay"
import type { Platform } from "./types"

// A WireCat Box over SSH (`remote.rs`), in the words Rust uses: Telegram with two profiles, WhatsApp with none yet,
// wcat without profiles. `?remote=unreachable` ssh cannot reach the address, `?remote=missing` no WireCat Desktop
// there, `?remote=old` a Desktop without `--serve-stdio`, `?remote=empty` no tool installed on the box,
// `?remote=locked` the box restarted and its keyring is still locked, `?remote=nokeyring` no keyring there yet,
// `?remote=lost` the connection drops in the middle of an install or a sync. Install, sign-in and sync run the
// browser build's own mocks, so their scenarios (`?signin-fail=`, `?hold=`…) apply on the box too. Schedules: Telegram
// personal syncs every hour on the box; with `?remote=locked` its last timed run failed as signed out, which the page
// must show as the locked keyring. A new schedule is refused when the box's timers miss the keyring setting
// (`?remote=timers-files`), its user does not linger (`?remote=nolinger`), or systemd does not answer
// (`?remote=notimers`), in `remote::timer_refusal`'s words. The box's health (`box_health`): Wi-Fi networks are listed,
// and joining one is refused as on the real board today, where NetworkManager answers `auth` over SSH;
// `?remote=wifi` the wirecat-box package's polkit rule is there, so Join works; `?remote=wifi-lost` the connection
// drops while the box joins; `?remote=old-health` a box whose WireCat predates `box_health`.
const BIN = "/home/radxa/.local/share/mise/installs/node/24.19.0/bin"
const INSTALLED: Record<string, string> = { tg: "0.231.0", wa: "0.118.2", memo: "3.6.1" }

function refusal(scenario: string | null, host: string): CommandError | null {
  if (scenario === "unreachable")
    return new CommandError(
      "failed",
      `Could not reach ${host} over SSH: ssh: Could not resolve hostname ${host.split("@").pop()}: Name or service not known. Check that \`ssh ${host}\` works in a terminal without a password prompt.`,
    )
  if (scenario === "missing")
    return new CommandError(
      "not_installed",
      `WireCat Desktop is not installed on ${host}: install its .deb there, then try again.`,
    )
  if (scenario === "old")
    return new CommandError(
      TOO_OLD,
      `WireCat Desktop on ${host} does not answer as a server: update it there to 0.12.20 or newer.`,
    )
  return null
}

type Args = { id?: string; profile?: string | null; fresh?: boolean; method?: string; value?: string; inputs?: unknown }

export function remoteMock(
  params: URLSearchParams,
  tools: readonly { id: string; bin: string }[],
  self: () => Platform,
): Pick<Platform, "remoteInvoke"> {
  const scenario = params.get("remote")
  const installed: Record<string, string> = scenario === "empty" ? {} : { ...INSTALLED }
  const keyring = scenario === "locked" ? "locked" : scenario === "nokeyring" ? "absent" : "unlocked"
  const timers =
    scenario === "notimers"
      ? null
      : { credentialStorage: scenario === "timers-files" ? null : "keyring", linger: scenario !== "nolinger" }
  const timerRefusal =
    scenario === "notimers"
      ? "WireCat cannot ask the remote computer's systemd (systemctl --user show-environment failed), so it cannot tell whether a timed sync there would keep its sign-in in the keyring."
      : scenario === "timers-files"
        ? "Timed syncs on the remote computer would not run with WIRECAT_CREDENTIAL_STORAGE=keyring. Add that line to ~/.config/environment.d/50-wirecat.conf on the remote computer and run systemctl --user set-environment WIRECAT_CREDENTIAL_STORAGE=keyring there, then try again."
        : scenario === "nolinger"
          ? "The remote computer's timers stop when nobody is connected over SSH: lingering is off for its user. Run sudo loginctl enable-linger with that user name on the remote computer once, then try again."
          : null
  const schedules = new Map<string, SyncSchedule>([
    [
      "tg:personal",
      {
        state: "on",
        when: "every 1h",
        every: "1h",
        daily: null,
        last: {
          at: new Date(Date.now() - 20 * 60_000).toISOString(),
          exitCode: keyring === "locked" ? 4 : 0,
          reason: keyring === "locked" ? "authentication_error (auth.failed)" : null,
          failures: keyring === "locked" ? 3 : null,
          failingSince: keyring === "locked" ? new Date(Date.now() - 3 * 3_600_000).toISOString() : null,
          costUsd: null,
          skipped: null,
          deliveries: [],
        },
      },
    ],
  ])
  const canJoin = scenario === "wifi" || scenario === "wifi-lost"
  let activeSsid = "Digi-Ultra"
  const health = () => ({
    temperatureC: 47.1,
    memory: { available: 3_805_114_368, total: 6_202_478_592 },
    disk: { available: 109_316_943_872, total: 125_528_788_992 },
    uptimeS: 12_525,
    tailscale: true,
    upgrades: 3,
    wifi: {
      networks: [
        { ssid: "Digi-Ultra", signal: 72, security: "WPA2 WPA3" },
        { ssid: "Casa-5G", signal: 58, security: "WPA2" },
        { ssid: "Cafe Guest", signal: 31, security: "" },
      ].map((n) => ({ ...n, active: n.ssid === activeSsid })),
      canJoin,
    },
  })
  const lost = (host: string) =>
    new CommandError(
      "failed",
      `The connection to ${host} was lost. Check that the box is on and reachable, then try again.`,
    )

  const detect = (): ToolState[] =>
    tools.map(({ id, bin }) => {
      const version = installed[id]
      const installs = version ? [{ path: `${BIN}/${bin}`, version, manager: "npm", problem: null }] : []
      return { id, installs, switchFrom: null }
    })

  const diagnose = async (id: string, profile: string | null): Promise<Diagnosis> => {
    await delay(600)
    const signedOut = profile === "work"
    return {
      command: `${id} ${profile ? `${profile} ` : ""}doctor --record --json`,
      exitCode: signedOut ? 1 : 0,
      durationMs: 1840,
      report: { ok: !signedOut, item: { profile, signed_in: !signedOut, node: "24.19.0", arch: "arm64" } },
      stderr: "",
    }
  }

  return {
    async remoteInvoke(host, cmd, raw, onEvent) {
      const a = raw as Args
      const id = a.id ?? ""
      const profile = a.profile ?? null
      await delay(300)
      const refused = refusal(scenario, host)
      if (refused) throw refused
      const p = self()
      switch (cmd) {
        case "box_status":
          return { version: "0.12.20", keyring, credentialStorage: "keyring", timers }
        case "box_health":
          if (scenario === "old-health")
            throw new CommandError("failed", "box_health is not available on another computer yet.")
          return health()
        case "wifi_connect": {
          const { ssid } = raw as { ssid: string }
          if (!canJoin)
            throw new CommandError(
              "failed",
              "The box does not let WireCat change its Wi-Fi over SSH: NetworkManager there asks for a password nobody can type. Install the wirecat-box package on the remote computer (it adds the polkit rule), then try again.",
            )
          await delay(1500)
          if (scenario === "wifi-lost") throw lost(host)
          activeSsid = ssid
          return null
        }
        case "readiness":
          return p.readiness()
        case "detect_tools":
          return detect()
        case "latest_versions":
          return p.latestVersions(a.fresh)
        case "deprecated_tools":
          return p.deprecatedTools()
        case "list_profiles":
          if (!installed[id]) throw new CommandError("not_installed", `${id} is not installed.`)
          if (id === "memo") return null
          if (id === "wa") return []
          return [
            { name: "personal", signedIn: keyring === "unlocked" ? true : null },
            { name: "work", signedIn: false },
          ]
        case "diagnose":
          return diagnose(id, profile)
        case "store_compat":
          return p.storeCompat()
        case "store_preflight":
          return p.storePreflight(id)
        case "sync_schedule_status":
          return schedules.get(`${id}:${profile}`) ?? p.syncScheduleStatus(id, profile ?? "")
        case "sync_schedule_set": {
          const { every = null, at = null } = raw as { every?: string | null; at?: string | null }
          if ((every || at) && timerRefusal) throw new CommandError("failed", timerRefusal)
          schedules.delete(`${id}:${profile}`)
          return p.syncScheduleSet(id, profile ?? "", every, at ?? undefined)
        }
        case "background_status":
          return p.backgroundStatus(id, profile ?? "")
        case "permissions_show":
          return p.permissionsShow(id, profile)
        case "writes_show":
          return p.writesShow(id)
        case "list_bots":
          return p.listBots(id)
        case "account_rename_supported":
          return p.accountRenameSupported(id)
        case "tool_network":
          return p.toolNetwork(id)
        case "node_offer":
          return p.nodeOffer()
        case "setup_node":
          return p.setupNode(onEvent)
        case "cancel_node_setup":
          return p.cancelNodeSetup()
        case "install_tool": {
          if (scenario === "lost") {
            onEvent({ event: "step", step: "install" })
            await delay(1500)
            throw lost(host)
          }
          let done = false
          await p.install(id, (e) => {
            if (e.event === "done") done = true
            onEvent(e)
          })
          if (done) installed[id] = (await p.latestVersions(false))[id] ?? installed[id] ?? "1.0.0"
          return null
        }
        case "cancel_install":
          return p.cancelInstall(id)
        case "sign_in":
          return p.signIn(id, a.method ?? "", profile ?? "", onEvent, a.inputs as never)
        case "sign_in_answer":
          return p.signInAnswer(id, a.value ?? "")
        case "sign_in_stop":
          return p.signInStop(id)
        case "sync_run":
          if (scenario === "lost") {
            onEvent({ event: "stage", stage: "fetch" })
            await delay(1500)
            throw lost(host)
          }
          if (keyring !== "unlocked") {
            const message = "could not reach the OS keyring — it is locked"
            onEvent({
              event: "failed",
              message,
              code: "provider_unavailable",
              reason: "credentials.unreachable",
              run: null,
              retryAfterMs: null,
            })
            return null
          }
          return p.syncRun(id, profile, onEvent)
        case "sync_stop":
          return p.syncStop(id, profile)
        case "sync_last":
          return p.syncLast(id, profile)
        default:
          throw new CommandError("failed", `${cmd} is not available on another computer yet.`)
      }
    },
  }
}
