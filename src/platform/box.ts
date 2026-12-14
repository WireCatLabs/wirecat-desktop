import * as v from "valibot"
import { CommandError } from "./command-error"
import {
  BoxHealthSchema,
  type BoxStatus,
  RemoteBoxSchema,
  RemoteDiagnosisSchema,
  RemoteProfilesSchema,
  RemoteToolsSchema,
} from "./remote-schemas"
import type { InstallEvent, NodeEvent } from "./schemas"
import { type SignInEvent, SignInEventSchema } from "./signin-schemas"
import type { SyncEvent } from "./sync-schemas"
import type { Platform } from "./types"

/**
 * What stays with the window's own computer while it shows a box: opening a page, the window, and what every page's
 * frame asks on its own (WireCat's update, its news, a bug report, quick search and the tools' alerts in the top bar),
 * which are about this computer, not the box.
 */
const LOCAL = new Set<string>([
  "kind",
  "os",
  "openUrl",
  "window",
  "remoteInvoke",
  "sandbox",
  "restart",
  "listenLinks",
  "dockBadge",
  "notifications",
  "reportContext",
  "sendReport",
  "checkUpdate",
  "installUpdate",
  "downloadPackageUpdate",
  "installAptUpdate",
  "openPackageTerminal",
  "quickSearch",
  "quickPeople",
  "listenQuickSearch",
  "toolNotificationsUnread",
  "toolNotificationsList",
  "toolNotificationsMarkRead",
  "toolNotificationsRetry",
])

const unavailable = (name: string) =>
  new CommandError(
    "failed",
    `${name} is not available on another computer yet: switch the Tools page back to this computer.`,
  )

/**
 * The window's platform pointed at a WireCat Box over SSH (`remote.rs`). Only the commands the box serves go there;
 * every other one is refused here, never run on this computer instead: an Install pressed while the window shows the
 * box must never install on the laptop. The box may run another version, so its answers are checked where a shape is
 * known, and a sign-in event that does not parse fails the step as the local bridge does.
 */
export function boxPlatform(host: string, local: Platform): Platform {
  const send = (cmd: string, args: Record<string, unknown> = {}, onEvent: (e: unknown) => void = () => undefined) =>
    local.remoteInvoke(host, cmd, args, onEvent)
  // While the keyring is locked the CLIs cannot tell whether a profile is signed in, and must not say "signed out".
  // Profiles wait for the box's answer about it, so a read that starts first cannot show "not signed in" for a moment.
  let status: Promise<BoxStatus> | null = null
  const askStatus = () => {
    status = send("box_status").then((raw) => v.parse(RemoteBoxSchema, raw))
    return status
  }
  const signInEvents = (onEvent: (e: SignInEvent) => void) => (raw: unknown) => {
    const parsed = v.safeParse(SignInEventSchema, raw)
    onEvent(
      parsed.success
        ? parsed.output
        : { event: "failed", message: "The app could not read the sign-in's last step.", code: null },
    )
  }
  const served: Partial<Platform> = {
    box: host,
    boxStatus: askStatus,
    boxHealth: async () => v.parse(BoxHealthSchema, await send("box_health")),
    wifiJoin: async (ssid, password) => {
      await send("wifi_connect", { ssid, password })
    },
    readiness: () => send("readiness") as ReturnType<Platform["readiness"]>,
    detectTools: async (fresh = false) => v.parse(RemoteToolsSchema, await send("detect_tools", { fresh })),
    latestVersions: (fresh = false) => send("latest_versions", { fresh }) as ReturnType<Platform["latestVersions"]>,
    deprecatedTools: () => send("deprecated_tools") as ReturnType<Platform["deprecatedTools"]>,
    async listProfiles(id) {
      const [profiles, box] = await Promise.all([
        send("list_profiles", { id }).then((raw) => v.parse(RemoteProfilesSchema, raw)),
        (status ?? askStatus()).catch(() => null),
      ])
      return box?.keyring === "locked" ? (profiles?.map((p) => ({ ...p, signedIn: null })) ?? null) : profiles
    },
    diagnose: async (id, profile) => v.parse(RemoteDiagnosisSchema, await send("diagnose", { id, profile })),
    storeCompat: () => send("store_compat") as ReturnType<Platform["storeCompat"]>,
    storePreflight: (id) => send("store_preflight", { id }) as ReturnType<Platform["storePreflight"]>,
    syncScheduleStatus: (id, profile) =>
      send("sync_schedule_status", { id, profile }) as ReturnType<Platform["syncScheduleStatus"]>,
    syncScheduleSet: (id, profile, every, at) =>
      send("sync_schedule_set", { id, profile, every, at: at ?? null }) as ReturnType<Platform["syncScheduleSet"]>,
    backgroundStatus: (id, profile) =>
      send("background_status", { id, profile }) as ReturnType<Platform["backgroundStatus"]>,
    permissionsShow: (id, profile) =>
      send("permissions_show", { id, profile }) as ReturnType<Platform["permissionsShow"]>,
    writesShow: (id) => send("writes_show", { id }) as ReturnType<Platform["writesShow"]>,
    listBots: (id) => send("list_bots", { id }) as ReturnType<Platform["listBots"]>,
    accountRenameSupported: (id) =>
      send("account_rename_supported", { id }) as ReturnType<Platform["accountRenameSupported"]>,
    toolNetwork: (id) => send("tool_network", { id }) as ReturnType<Platform["toolNetwork"]>,
    nodeOffer: () => send("node_offer") as ReturnType<Platform["nodeOffer"]>,
    setupNode: async (onEvent) => {
      await send("setup_node", {}, (e) => onEvent(e as NodeEvent))
    },
    cancelNodeSetup: async () => {
      await send("cancel_node_setup")
    },
    install: async (id, onEvent) => {
      await send("install_tool", { id }, (e) => onEvent(e as InstallEvent))
    },
    cancelInstall: async (id) => {
      await send("cancel_install", { id })
    },
    signIn: async (id, method, profile, onEvent, inputs) => {
      await send("sign_in", { id, method, profile, inputs: inputs ?? null }, signInEvents(onEvent))
    },
    signInAnswer: async (id, value) => {
      await send("sign_in_answer", { id, value })
    },
    signInStop: async (id) => {
      await send("sign_in_stop", { id })
    },
    syncRun: async (id, profile, onEvent) => {
      await send("sync_run", { id, profile }, (e) => onEvent(e as SyncEvent))
    },
    syncStop: async (id, profile) => {
      await send("sync_stop", { id, profile })
    },
    syncLast: (id, profile) => send("sync_last", { id, profile }) as ReturnType<Platform["syncLast"]>,
  }
  // A plain object, not a Proxy: `withOpenFailure` spreads it, and a spread copies only the keys an object has.
  const refused = Object.fromEntries(
    Object.entries(local).map(([key, value]) => [
      key,
      LOCAL.has(key) || typeof value !== "function" ? value : () => Promise.reject(unavailable(key)),
    ]),
  )
  return { ...refused, ...served } as Platform
}

/** The line that unlocks the box's keyring after a reboot, typed in the owner's own terminal (the box's setup puts the
 * script there: `ubuntu_setup-radxa`, `keyring-unlock`). The password goes to the box only, never through WireCat. */
export const unlockLine = (host: string) => `ssh -t ${host} .local/bin/keyring-unlock`

/** Gives the box's timers the keyring setting now (`set-environment`) and after every restart (`environment.d`). */
export const timersKeyringLine = (host: string) =>
  `ssh ${host} 'mkdir -p ~/.config/environment.d && echo WIRECAT_CREDENTIAL_STORAGE=keyring >> ~/.config/environment.d/50-wirecat.conf && systemctl --user set-environment WIRECAT_CREDENTIAL_STORAGE=keyring'`

/** Keeps the box's timers running with nobody connected; `sudo` on the box, typed by the owner (rule 6). */
export const lingerLine = (host: string) => `ssh -t ${host} 'sudo loginctl enable-linger "$USER"'`
