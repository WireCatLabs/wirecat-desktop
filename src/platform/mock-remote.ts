import type { Diagnosis, ToolState } from "./bindings"
import { CommandError, TOO_OLD } from "./command-error"
import { delay } from "./mock-delay"
import type { Platform } from "./types"

// A WireCat Box over SSH (`remote.rs`), in the words Rust uses: Telegram with two profiles, WhatsApp with none yet,
// wcat without profiles. `?remote=unreachable` ssh cannot reach the address, `?remote=missing` no WireCat Desktop
// there, `?remote=old` a Desktop without `--serve-stdio`, `?remote=empty` no tool installed on the box,
// `?remote=locked` the box restarted and its keyring is still locked, `?remote=nokeyring` no keyring there yet,
// `?remote=lost` the connection drops in the middle of an install or a sync. Install, sign-in and sync run the
// browser build's own mocks, so their scenarios (`?signin-fail=`, `?hold=`…) apply on the box too.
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
          return { version: "0.12.20", keyring, credentialStorage: "keyring" }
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
          return p.syncScheduleStatus(id, profile ?? "")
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
