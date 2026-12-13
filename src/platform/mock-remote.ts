import type { Diagnosis, ToolState } from "./bindings"
import { CommandError, TOO_OLD } from "./command-error"
import { delay } from "./mock-delay"
import type { Platform } from "./types"

// A WireCat Box over SSH (`remote.rs`), in the words Rust uses: Telegram with two profiles, WhatsApp with none yet,
// wcat without profiles. `?remote=unreachable` ssh cannot reach the address, `?remote=missing` no WireCat Desktop
// there, `?remote=old` a Desktop without `--serve-stdio`, `?remote=empty` no tool installed on the box.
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

export function remoteMock(
  params: URLSearchParams,
  tools: readonly { id: string; bin: string }[],
): Pick<Platform, "remoteDetectTools" | "remoteListProfiles" | "remoteDiagnose"> {
  const scenario = params.get("remote")
  const reach = async (host: string) => {
    await delay(900)
    const refused = refusal(scenario, host)
    if (refused) throw refused
  }
  return {
    async remoteDetectTools(host): Promise<ToolState[]> {
      await reach(host)
      return tools.map(({ id, bin }) => {
        const version = scenario === "empty" ? undefined : INSTALLED[id]
        const installs = version ? [{ path: `${BIN}/${bin}`, version, manager: "npm", problem: null }] : []
        return { id, installs, switchFrom: null }
      })
    },
    async remoteListProfiles(host, id) {
      await reach(host)
      if (id === "memo") return null
      if (id === "wa") return []
      return [
        { name: "personal", signedIn: true },
        { name: "work", signedIn: false },
      ]
    },
    async remoteDiagnose(host, id, profile): Promise<Diagnosis> {
      await reach(host)
      await delay(600)
      const signedOut = profile === "work"
      return {
        command: `${id} ${profile ? `${profile} ` : ""}doctor --record --json`,
        exitCode: signedOut ? 1 : 0,
        durationMs: 1840,
        report: { ok: !signedOut, item: { profile, signed_in: !signedOut, node: "24.19.0", arch: "arm64" } },
        stderr: "",
      }
    },
  }
}
