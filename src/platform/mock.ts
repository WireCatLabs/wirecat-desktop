import { findTool, ownerId, tools } from "@/domain/catalog"
import { parseLink } from "@/domain/links"
import type { AccountRemoved, AccountRenamed } from "./bindings"
import { accountRemoveMock } from "./mock-account-remove"
import { agentsMock, refreshSkillsMock } from "./mock-agents"
import { analyticsMock } from "./mock-analytics"
import { storeCheckMock, storeInfoMock, storeTablesMock } from "./mock-archive"
import { backgroundAgentMock } from "./mock-background-agent"
import { backupMock } from "./mock-backup"
import { botMock } from "./mock-bot"
import { callsMock } from "./mock-calls"
import { clientsMock } from "./mock-clients"
import { cloudflareMock } from "./mock-cloudflare"
import { ACME, communityMock, extraToolsMock, ownToolsMock } from "./mock-community"
import { companiesMock } from "./mock-companies"
import { newestReader, storeCompatMock, storePreflightMock } from "./mock-compat"
import { conversationMock } from "./mock-conversation"
import { crmOwnerMock } from "./mock-crm-owner"
import { delay } from "./mock-delay"
import { digestEditorsMock } from "./mock-digest-editors"
import { digestsMock } from "./mock-digests"
import { documentsMock } from "./mock-documents"
import { driveFoldersMock } from "./mock-drive-folders"
import { enrichmentMock } from "./mock-enrichment"
import { groupsMock } from "./mock-groups"
import { npmLines } from "./mock-install"
import { localOnlyMock } from "./mock-local-only"
import { mailAgentMock } from "./mock-mail-agent"
import { mailInboxMock } from "./mock-mail-inbox"
import { mailRulesMock } from "./mock-mail-rules"
import { mcpServerMock } from "./mock-mcp"
import { meetingsMock } from "./mock-meetings"
import { memoState, OLD_MEMO } from "./mock-memo"
import { memoryMock } from "./mock-memory"
import { notesSetupMock } from "./mock-notes-setup"
import { notificationsMock } from "./mock-notifications"
import { ownerMock } from "./mock-owner"
import { peopleMock, peopleProfileMock } from "./mock-people"
import { permissionsMock } from "./mock-permissions"
import { pictureReadingMock } from "./mock-picture-reading"
import { quickSearchMock } from "./mock-quick-search"
import { recordingsMock, speechMock } from "./mock-recordings"
import { recordsMock } from "./mock-records"
import { remoteMock } from "./mock-remote"
import { reportMock } from "./mock-report"
import { runsMock } from "./mock-runs"
import { searchMock } from "./mock-search"
import { searchHarderMock } from "./mock-search-harder"
import { senderBotsMock } from "./mock-sender-bots"
import { settingsMock } from "./mock-settings"
import { setupMock } from "./mock-setup"
import { SHOWCASE_VERSIONS, showcase, showcaseMock } from "./mock-showcase"
import { isMockLogin, linkedProfiles, signInMock } from "./mock-signin"
import { storeDamageMock, withDoctorDamage } from "./mock-store-damage"
import { syncMock } from "./mock-sync"
import { syncScheduleMock } from "./mock-sync-schedule"
import { tailscaleMock } from "./mock-tailscale"
import { tasksMock } from "./mock-tasks"
import { toolNotificationsMock } from "./mock-tool-notifications"
import { updateMock } from "./mock-update"
import { writesMock } from "./mock-writes"
import type { Repair } from "./repair-schemas"
import type {
  Diagnosis,
  InstallEvent,
  NodeEvent,
  NodePath,
  Profile,
  Readiness,
  StorageArea,
  ToolState,
} from "./schemas"
import type { Platform } from "./types"

// A stand-in for Rust so the interface can be designed and reviewed in a browser.
// `?state=fresh` shows a machine with nothing installed, `?state=nonode` one without Node.js,
// `?state=one` only Telegram, `?fail=<tool>` makes that tool's install fail (`?fail=storage`: reading Storage), `?hold=<tool>` keeps it installing (three quarters through the download), `?install=<tool>` starts one,
// `?npm=quiet` installs like pnpm, which reports no progress, `?copy-fail=zm` makes removing its unused copy fail.
// `?registry=expired` refuses Acme Notes' install: the community list ran out.
// `?unconfirmed=<tool>` refuses its install: the release was not built by the tool's own release workflow.
// `?state=noadmin` has an apt Node whose npm needs administrator rights. With `nonode` or `noadmin`, "Set up Node.js
// for me" runs a fake download; `?node=fail` makes its checksum mismatch, `?node=ready` starts with it already set up.
// `?mail-cli=old` installs mail-cli 0.21, without WireCat's Google app (`--method oauth`). `?compat=upgrade` offers MAX 0.75, so updating WhatsApp shows the warning with an update to queue. `?signin=wa` opens
// WhatsApp's sign-in on the Tools page (`src/app/scenarios.ts`); `?signin-fail=wa` makes it fail (`mock-signin.ts`).
// `?mcp=<tool>` opens that tool's MCP server, running; `?mcp-fail=<tool>` makes its Start fail (`mock-mcp.ts`).
// `?groups=none|old|missing` and `?groups-fail=read|write` set up Settings' account groups (`mock-groups.ts`).
// `?memory=<state>` and `?memory-fail=read|write` set up the Memory page (`mock-memory.ts`).
// `?tasks=<state>` and `?view=table|board` set up the Tasks page (`mock-tasks.ts`).
// `?clients=<state>` and `?kind=lead` set up the Clients page (`mock-clients.ts`).
// `?store-check=cannot-open|also-update|wait` runs the store check before Install and Update (`storePreflightMock`).
// `?showcase` is the healthy machine for the website's screenshots (`mock-showcase.ts`).

const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search)
const scenario = params.get("state") ?? "mixed"
const LATEST: Record<string, string> = {
  tg: "0.88.0",
  max: "0.74.0",
  wa: "0.7.0",
  zm: "0.42.0",
  drive: "0.30.0",
  memo: "1.0.0",
  files: "0.2.0",
  email: "0.22.0",
  gcal: "0.19.0",
  funnel: "0.1.1",
  pbx: "0.3.0",
  notion: "0.2.0",
  ydisk: "0.2.0",
}
if (params.get("compat") === "upgrade") LATEST.max = "0.75.0"
const storeCheck = params.get("store-check")
if (storeCheck === "also-update" || storeCheck === "wait") LATEST.tg = "0.89.0"
if (storeCheck === "also-update") LATEST.max = "0.75.0"
const PACKAGES: Record<string, string> = {
  tg: "@wirecat/tg-cli",
  max: "@wirecat/max-cli",
  wa: "@wirecat/whatsapp-cli",
  zm: "@wirecat/zoom-cli",
  drive: "@wirecat/drive-cli",
  memo: "@wirecat/wirecat",
  files: "@wirecat/files-cli",
  email: "@wirecat/mail-cli",
  gcal: "@wirecat/gcal-cli",
  funnel: "@wirecat/funnel",
}

// Doctor's configuration checks: Telegram's personal profile has every warning kind, work has a broken file, and MAX
// is a released version that still sends one error string. Tools never put a setting's value into these.
const TG_CONFIG = "~/.config/tg-cli/config.json"
// `config repair` fixed tg/work's file in this window; its check then finds nothing wrong.
let repaired = false
const MOCK_CONFIG: Record<string, { issues?: Record<string, unknown>[]; error?: string }> = {
  "tg/personal": {
    issues: [
      {
        kind: "unknown_permission",
        file: TG_CONFIG,
        profile: "personal",
        key: "permissions.bot.store.fetch",
        what: "permissions.bot.store.fetch is not a permission tg knows, so it has no effect.",
        fix: "tg personal config unset permissions.bot.store.fetch",
      },
      {
        kind: "unknown_setting",
        file: TG_CONFIG,
        profile: "personal",
        key: "sync.colour",
        what: "sync.colour is not a setting tg knows. It may be misspelled.",
        fix: "tg personal config unset sync.colour",
      },
      {
        kind: "missing_setting",
        file: TG_CONFIG,
        profile: "personal",
        key: "api_id",
        what: "api_id is not set. Sign-in needs it.",
      },
      {
        kind: "invalid_value",
        file: TG_CONFIG,
        profile: "personal",
        key: "sync.limit",
        line: 14,
        column: 18,
        what: "sync.limit must be a whole number from 1 to 1000.",
      },
    ],
  },
  "tg/work": {
    issues: [
      {
        kind: "invalid_json",
        file: TG_CONFIG,
        line: 9,
        column: 3,
        what: "The settings file is not valid JSON: a comma is missing before this line.",
        // doctor names the repair only when it would succeed; `refuse` plays a file that changed in between.
        ...(params.has("repair") ? { fix: "tg config repair" } : {}),
      },
    ],
  },
  "max/personal": { error: "Could not read ~/.config/max-cli/config.json: Unexpected token } in JSON at position 212" },
}

// Each tool's data folder as the real tools lay it out: name, is a folder, share of the folder's size.
const STATE_ENTRIES: Record<string, [string, boolean, number][]> = {
  tg: [
    ["sessions", true, 0.02],
    ["runs", true, 0.55],
    ["backfill", true, 0.3],
    ["sends", true, 0.08],
    ["accounts", true, 0.01],
    ["pace", true, 0.02],
    ["update-check.json", false, 0.02],
  ],
  max: [
    ["profiles", true, 0.05],
    ["runs", true, 0.6],
    ["sends", true, 0.15],
    ["bots", true, 0.15],
    ["update-check.json", false, 0.05],
  ],
  wa: [
    ["runs", true, 0.9],
    ["update-check.json", false, 0.1],
  ],
  zm: [["runs", true, 1]],
  drive: [
    ["drive.db", false, 0.7],
    ["drive.db-wal", false, 0.05],
    ["backups", true, 0.2],
    ["profiles", true, 0.05],
  ],
  memo: [
    ["folders", true, 0.4],
    ["mail-trash", true, 0.5],
    ["domain-ages.json", false, 0.1],
  ],
  shared: [
    ["wirecat.db", false, 0.8],
    ["backups", true, 0.15],
    ["models", true, 0.05],
  ],
}

// Profiles a sign-out in this window ended; they stay listed, signed out, as the CLIs' own lists keep them.
// `?analytics=problems`: MAX's profile was never signed in, as on the owner's machine (BUG-693).
const signedOut = new Set<string>(params.get("analytics") === "problems" ? ["max/personal"] : [])
// Profiles `account remove` forgot: the tools no longer list them.
const forgotten = new Set<string>()
const renamed = new Map<string, string>()

function mockProfiles(id: string): Profile[] | null {
  if (id === "memo") return null
  if (id === "email") {
    // `?inbox=…`: two accounts whose mail the AI model sorted (`mock-mail-inbox.ts`).
    if (params.has("inbox"))
      return [
        { name: "personal", signedIn: true },
        { name: "work", signedIn: true },
      ]
    if (params.has("sync-schedule") || params.get("sync-recovered") === "email")
      return [{ name: "personal", signedIn: true }]
    return scenario === "mixed" ? [{ name: "personal", signedIn: null }] : []
  }
  if (id === "wa") {
    // `?service=wa` shows the service of two linked accounts without a sign-in first.
    const names =
      linkedProfiles.length === 0 && params.get("service")?.startsWith("wa") ? ["personal", "work"] : linkedProfiles
    return names.map((name) => ({ name, signedIn: true }))
  }
  // `?clients=import-one|import-two`: Bitrix24 is installed with one or two signed-in profiles to import from.
  if (id === "bitrix" && params.get("clients")?.startsWith("import-")) {
    const two = params.get("clients") === "import-two"
    return [{ name: "work", signedIn: true }, ...(two ? [{ name: "personal", signedIn: true }] : [])]
  }
  if (id === "tg") {
    // `?account-count=3`: that many signed-in profiles, for the list's loading.
    const many = Number(params.get("account-count"))
    if (many > 0) return Array.from({ length: many }, (_, i) => ({ name: i ? `test${i + 1}` : "test", signedIn: true }))
    return [
      { name: "personal", signedIn: true },
      { name: "work", signedIn: false },
    ]
  }
  if (id === "hubspot" && params.has("hubspot-owner")) return [{ name: "personal", signedIn: true }]
  // pbx's profile is its Asterisk's name, as a meeting link names the account.
  if (id === "pbx") return [{ name: "office", signedIn: true }]
  return [
    { name: "personal", signedIn: id === "max" || id === "drive" || id === "notion" || id === "ydisk" ? true : null },
  ]
}

function diagnosed(id: string, profile: string | null): Diagnosis {
  const command = `${id} ${profile ? `${profile} ` : ""}doctor --record --json`
  if (id === "email") {
    return {
      command: `mail ${profile ?? ""} session status --record --json`,
      exitCode: 0,
      durationMs: 240,
      report: { item: { profile: profile ?? "", state: "signed_in", auth: "oauth", address: "[email]" } },
      stderr: "",
    }
  }
  if (id === "memo") {
    return {
      command,
      exitCode: 1,
      durationMs: 712,
      report: {
        item: {
          memo: { version: "0.93.0", node: "24.19.0" },
          mail: { accounts: [{ name: "•••", address: "•••", mode: "himalaya" }] },
          problems: [
            { what: "The search model is not downloaded yet.", fix: "wcat search model download" },
            { what: "The daily sync timer is not installed.", fix: "wcat timer install" },
          ],
        },
      },
      stderr: "",
    }
  }
  const key = `${id}/${profile ?? ""}`
  const config = repaired && key === "tg/work" ? undefined : MOCK_CONFIG[key]
  if (config) {
    const broken = config.issues?.some((i) => i.kind === "invalid_json") || "error" in config
    return {
      command,
      exitCode: broken ? 1 : 0,
      durationMs: 884,
      report: { item: { profile, config: { found: true, path: `~/.config/${id}-cli/config.json`, ...config } } },
      stderr: "",
    }
  }
  return {
    command,
    exitCode: 0,
    durationMs: 1043,
    report: {
      item: {
        profile,
        config: { found: true, path: `~/.config/${id}/config.toml` },
        store: { exists: true, writable: true, chats: 214, messages: 48210 },
        login: { state: "not checked" },
        files: { ok: true, problems: [] },
      },
    },
    stderr: "",
  }
}

export function createMock(os: Platform["os"]): Platform {
  const installed = new Map<string, string>(
    showcase
      ? Object.entries(SHOWCASE_VERSIONS)
      : scenario === "mixed"
        ? [
            ["tg", "0.88.0"],
            ["max", "0.74.0"],
            ["wa", "0.6.0"],
            ["zm", "0.42.0"],
            ["memo", "0.93.0"],
          ]
        : scenario === "one"
          ? [["tg", "0.88.0"]]
          : [],
  )
  const memo = params.get("memo-version")
  if (memo) installed.set("memo", memo)
  if (memoState === "missing") installed.delete("memo")
  if (memoState === "old") installed.set("memo", OLD_MEMO)
  if (params.get("mail-cli") === "old") installed.set("email", "0.21.0")
  if (params.has("inbox")) installed.set("email", params.get("inbox") === "old" ? "0.34.0" : "0.35.0")
  if (params.has("sync-schedule") || params.get("sync-recovered") === "email") installed.set("email", "0.22.0")
  if (params.get("clients")?.startsWith("import-")) installed.set("bitrix", LATEST.bitrix ?? "1.0.0")
  // `?accounts=<tool>` opens that tool's accounts, so it is installed even when the scenario leaves it out.
  const accounts = params.get("accounts")
  if (accounts && !installed.has(accounts)) installed.set(accounts, LATEST[ownerId(accounts)] ?? "1.0.0")
  if (params.has("ydisk-folders")) installed.set("ydisk", LATEST.ydisk ?? "1.0.0")
  // `?signin-access=1`: Drive and Calendar new enough to sign in for reading only, so their plan offers Allow changes.
  if (params.has("signin-access")) {
    installed.set("drive", "0.82.0")
    installed.set("gcal", "0.45.0")
  }
  const hubspotOwner = params.get("hubspot-owner")
  if (hubspotOwner) installed.set("hubspot", hubspotOwner === "old" ? "0.11.0" : "0.12.0")
  // The own tool `?own=1` lists starts in the website's screenshots, so its row does not read as a fault.
  if (showcase && params.get("own") === "1") installed.set("acmecrm", "0.3.0")
  const asksArchive = () => ["tg", "wa", "max"].find((id) => installed.has(id)) ?? null
  const backups = backupMock(asksArchive)
  const agents = agentsMock((id) => installed.get(id), os)
  let cancelled = false
  let zmCopyRemoved = false
  const MB = 1024 * 1024
  const NODE = { version: "24.22.1", bytes: 58_290_700, dir: "~/.local/share/dev.wirecat.desktop/node/v24.22.1" }
  let managed = params.get("node") === "ready"
  let nodeCancelled = false
  let pathAdded = false
  const nodePath = (): NodePath => ({
    shell: os === "windows" ? "windows" : "zsh",
    file: os === "windows" ? "HKEY_CURRENT_USER\\Environment\\Path" : "~/.zshrc",
    line:
      os === "windows"
        ? "C:\\Users\\you\\AppData\\Local\\dev.wirecat.desktop\\node\\v24.22.1"
        : `export PATH="$HOME/.local/share/dev.wirecat.desktop/node/v${NODE.version}/bin:$PATH"`,
    added: pathAdded,
    automatic: true,
  })
  const dataSize: Record<string, number> = {
    tg: 46 * MB,
    max: 12 * MB,
    wa: 3 * MB,
    zm: 210 * MB,
    drive: 88 * MB,
    memo: 31 * MB,
    shared: 1450 * MB,
  }
  const app: Record<string, string> = {
    tg: "tg-cli",
    max: "max-cli",
    wa: "whatsapp-cli",
    zm: "zm",
    drive: "drive-cli",
    memo: "wcat",
    files: "files-cli",
    shared: "WireCat",
  }

  // `?switch=memo`: the old memo package is here and wcat is not; Update all, or the row's button, switches.
  const switching = params.get("switch") === "memo"
  if (switching) installed.delete("memo")

  const program = (path: string, version: string) => ({ path, version, ok: true, problem: null })
  const absent = { path: null, version: null, ok: false, problem: "not found" }

  const stock: Omit<Platform, "messageStats" | "analyticsPreview" | "analyticsAggregate"> = {
    kind: "mock",
    os,
    async extraTools() {
      return extraToolsMock(params)
    },
    async describedTools() {
      return false
    },
    ...communityMock(params),
    ...ownToolsMock(params),
    async sandbox() {
      return params.get("sandbox") || null
    },
    async readiness(): Promise<Readiness> {
      await delay(450)
      const managedInfo = managed ? { version: NODE.version, dir: NODE.dir, active: true } : null
      if (managed && (scenario === "nonode" || scenario === "noadmin")) {
        return {
          os: os === "macos" ? "macOS" : os === "windows" ? "Windows" : "Linux",
          arch: "x86_64",
          node: program(`${NODE.dir}/bin/node`, NODE.version),
          npm: program(`${NODE.dir}/bin/npm`, "11.19.1"),
          pnpm: absent,
          npmPrefix: NODE.dir,
          npmPrefixWritable: true,
          managed: managedInfo,
        }
      }
      if (scenario === "noadmin") {
        return {
          os: os === "macos" ? "macOS" : os === "windows" ? "Windows" : "Linux",
          arch: "x86_64",
          node: program("/usr/bin/node", "22.18.0"),
          npm: program("/usr/bin/npm", "10.9.3"),
          pnpm: absent,
          npmPrefix: "/usr/local",
          npmPrefixWritable: false,
          managed: managedInfo,
        }
      }
      const noNode = scenario === "nonode"
      return {
        os: os === "macos" ? "macOS" : os === "windows" ? "Windows" : "Linux",
        arch: "x86_64",
        node: noNode ? absent : program("~/.nvm/versions/node/v24.19.0/bin/node", "24.19.0"),
        npm: noNode ? absent : program("~/.nvm/versions/node/v24.19.0/bin/npm", "11.6.2"),
        pnpm: absent,
        npmPrefix: noNode ? null : "~/.nvm/versions/node/v24.19.0",
        npmPrefixWritable: noNode ? null : true,
        managed: managedInfo ? { ...managedInfo, active: false } : null,
      }
    },
    async nodeOffer() {
      await delay(600)
      return { version: NODE.version, bytes: NODE.bytes, dir: NODE.dir }
    },
    async setupNode(onEvent: (e: NodeEvent) => void) {
      nodeCancelled = false
      onEvent({ event: "step", step: "check" })
      await delay(700)
      onEvent({ event: "step", step: "download" })
      const chunks = 24
      for (let i = 0; i <= chunks; i++) {
        if (nodeCancelled)
          return onEvent({ event: "failed", reason: "cancelled", message: "Node.js setup cancelled.", hint: null })
        onEvent({ event: "progress", received: Math.round((NODE.bytes * i) / chunks), total: NODE.bytes })
        await delay(160)
      }
      onEvent({ event: "step", step: "verify" })
      await delay(600)
      if (params.get("node") === "fail") {
        return onEvent({
          event: "failed",
          reason: "verify",
          message: "The download does not match the checksum nodejs.org publishes, so it was thrown away.",
          hint: "Try again. If it keeps failing, something between you and nodejs.org changes downloads.",
        })
      }
      onEvent({ event: "step", step: "unpack" })
      const slices = params.get("node") === "slow" ? 60 : 12
      for (let i = 0; i <= slices; i++) {
        if (nodeCancelled)
          return onEvent({ event: "failed", reason: "cancelled", message: "Node.js setup cancelled.", hint: null })
        onEvent({ event: "progress", received: Math.round((NODE.bytes * i) / slices), total: NODE.bytes })
        await delay(150)
      }
      onEvent({ event: "step", step: "path" })
      await delay(params.get("node") === "slow" ? 3000 : 900)
      managed = true
      pathAdded = true
      const pathFix = { added: [`${NODE.dir}/bin`], unreachable: [], file: "~/.bashrc", manual: null, restart: true }
      onEvent({ event: "done", version: NODE.version, path: NODE.dir, pathFix: { ...pathFix, shells: [] } })
    },
    async cancelNodeSetup() {
      nodeCancelled = true
    },
    async removeNode() {
      await delay(500)
      if (installed.size > 0) {
        throw new Error(`These tools run on it: ${[...installed.keys()].join(", ")}. Uninstall them first.`)
      }
      managed = false
      pathAdded = false
    },
    async nodePath() {
      await delay(200)
      return nodePath()
    },
    async setNodePath(add) {
      await delay(400)
      pathAdded = add
      return nodePath()
    },
    async detectTools(): Promise<ToolState[]> {
      await delay(800)
      return tools.map(({ id: tool }) => {
        const id = ownerId(tool)
        if (id === "memo" && switching && !installed.has("memo")) {
          return { id: tool, installs: [], switchFrom: "memo" }
        }
        return {
          id: tool,
          switchFrom: null,
          installs: installed.has(id)
            ? [
                {
                  path: `~/.local/share/pnpm/bin/${tools.find((t) => t.id === id)?.bin ?? id}`,
                  version: installed.get(id) ?? null,
                  manager: "pnpm",
                  problem: null,
                },
                ...(id === "zm" && !zmCopyRemoved
                  ? [{ path: "~/.nvm/versions/node/v24.19.0/bin/zm", version: "0.40.0", manager: "npm", problem: null }]
                  : []),
              ]
            : [],
        }
      })
    },
    async latestVersions() {
      await delay(1300)
      return Object.fromEntries(tools.map((t) => [t.id, LATEST[ownerId(t.id)] ?? null]))
    },
    async deprecatedTools() {
      await delay(50)
      const id = params.get("deprecated")
      return id ? { [id]: `${id} is retired: use something else instead` } : {}
    },
    async listProfiles(id): Promise<Profile[] | null> {
      await delay(350)
      return (
        mockProfiles(id)
          ?.filter((p) => !forgotten.has(`${id}/${p.name}`))
          .map((p) => ({ ...p, name: renamed.get(`${id}/${p.name}`) ?? p.name }))
          .map((p) => (signedOut.has(`${id}/${p.name}`) ? { ...p, signedIn: false } : p)) ?? null
      )
    },
    async accountSignOut(id, profile): Promise<AccountRemoved> {
      await delay(900)
      if (params.get("remove-fail") === id)
        return {
          result: "failed",
          message: `${id} serve is running for this profile. Stop it first: ${id} ${profile} server stop`,
        }
      const key = `${id}/${profile}`
      const was = !signedOut.has(key)
      signedOut.add(key)
      return { result: "signedOut", wasSignedIn: was }
    },
    async diagnose(id, profile): Promise<Diagnosis> {
      await delay(1000)
      if (signedOut.has(`${id}/${profile}`)) {
        return {
          command: `${id} ${profile} doctor --record --json`,
          exitCode: 1,
          durationMs: 610,
          report: {
            item: {
              profile,
              login: { state: "signed_out" },
              problems: [{ what: "Not signed in.", fix: `${id} ${profile} session start` }],
            },
          },
          stderr: "",
        }
      }
      return withDoctorDamage(id, diagnosed(id, profile))
    },
    async install(given, onEvent: (e: InstallEvent) => void) {
      const id = ownerId(given)
      cancelled = false
      const pkg = PACKAGES[id] ?? id
      onEvent({ event: "step", step: "check" })
      // `?held=<tool>[:signin|busy]`: Rust refuses at once, as when a sync (or a sign-in, or another update) holds it.
      const [heldTool, holder] = (params.get("held") ?? "").split(":")
      if (heldTool === id) {
        const reason = holder === "signin" ? "signingIn" : holder === "busy" ? "busy" : "syncing"
        return onEvent({ event: "failed", reason, message: `Held by ${reason}.`, hint: null })
      }
      const version = LATEST[id] ?? "1.0.0"
      const repo = `https://github.com/WireCatLabs/${pkg.replace("@wirecat/", "")}`
      onEvent({ event: "log", line: `Checking that ${pkg} ${version} was built by ${repo}…`, stderr: false })
      await delay(700)
      if (params.get("registry") === "expired" && id === ACME.id) {
        return onEvent({
          event: "failed",
          reason: "listExpired",
          message:
            "The list of community tools is out of date, so community tools cannot be installed or updated. Installed ones keep working.",
          hint: "WireCat refreshes the list every day while it runs and is online. Try again after it has.",
        })
      }
      if (params.get("unconfirmed") === id) {
        const signer = "https://github.com/someone-else/fork/.github/workflows/publish.yml@refs/heads/main"
        onEvent({
          event: "log",
          line: `built by ${signer}, not by ${repo}/.github/workflows/release.yml`,
          stderr: true,
        })
        return onEvent({
          event: "failed",
          reason: "unconfirmed",
          message: `${pkg} ${version} could not be confirmed as built by ${repo}, so it was not installed.`,
          hint: "Try again later. If it keeps happening, tell WireCat with Report a problem.",
        })
      }
      onEvent({ event: "step", step: "install" })
      if (id === "memo" && switching && !installed.has("memo") && !installed.has("files")) {
        onEvent({
          event: "log",
          line: "Your notes folders move to Files: installing @wirecat/files-cli first.",
          stderr: false,
        })
        installed.set("files", LATEST.files ?? "0.2.0")
      }
      const quiet = params.get("npm") === "quiet"
      const manager = quiet ? "pnpm add --global" : "npm install --global"
      const flags = quiet ? "" : " --no-fund --no-audit --loglevel http"
      onEvent({ event: "log", line: `$ ${manager} ${pkg}@${LATEST[id] ?? "latest"}${flags}`, stderr: false })
      const finished = await npmLines(pkg, (line) => onEvent({ event: "log", line, stderr: line.startsWith("npm ") }), {
        stop: () => cancelled,
        hold: params.get("hold") === id,
        quiet,
      })
      if (!finished)
        return onEvent({ event: "failed", reason: "cancelled", message: "Installation cancelled.", hint: null })
      if (params.get("fail") === id) {
        return onEvent({
          event: "failed",
          // `?fail-reason=disk|proxy|longPath` shows the other failures that have their own words.
          reason: (["disk", "proxy", "longPath"] as const).find((r) => r === params.get("fail-reason")) ?? "network",
          message: "Could not reach the npm registry.",
          hint: "Check your internet connection or proxy, then try again.",
        })
      }
      onEvent({ event: "step", step: "verify" })
      onEvent({ event: "check", what: "path" })
      await delay(400)
      onEvent({ event: "check", what: "start" })
      await delay(400)
      const update = installed.has(id)
      installed.set(id, version)
      if (id === "memo" && switching)
        onEvent({ event: "log", line: "Removed @wirecat/cli-memo at ~/.npm-global/bin/memo.", stderr: false })
      if (update) onEvent({ event: "check", what: "skills" })
      const skills = update ? await refreshSkillsMock(agents, id, version) : { refreshed: [], failed: null }
      const path = `~/.nvm/versions/node/v24.19.0/bin/${id}`
      onEvent({ event: "done", version, path, shadowedBy: null, skills, pathFix: null })
    },
    async uninstall(given, onEvent: (e: InstallEvent) => void) {
      const id = ownerId(given)
      cancelled = false
      onEvent({ event: "step", step: "check" })
      await delay(500)
      onEvent({ event: "step", step: "remove" })
      onEvent({ event: "log", line: `$ pnpm remove --global ${PACKAGES[id] ?? id}`, stderr: false })
      await delay(900)
      if (cancelled)
        return onEvent({ event: "failed", reason: "cancelled", message: "Uninstalling cancelled.", hint: null })
      onEvent({ event: "log", line: "Packages: -214", stderr: false })
      onEvent({ event: "step", step: "verify" })
      await delay(500)
      installed.delete(id)
      onEvent({ event: "removed" })
    },
    async storage(): Promise<StorageArea[]> {
      await delay(400)
      if (params.get("fail") === "storage")
        throw new Error("Could not read the data folder: permission denied (os error 13)")
      const used = [...installed.keys()]
      return Object.keys(app).map((id) => {
        const bytes = dataSize[id] ?? 0
        const name = app[id] ?? id
        return {
          id,
          folders: bytes
            ? [
                {
                  kind: "config" as const,
                  path: `~/.config/${name}`,
                  bytes: 4096,
                  entries: [{ name: "config.json", dir: false, bytes: 4096 }],
                },
                {
                  kind: "state" as const,
                  path: `~/.local/share/${name}`,
                  bytes,
                  entries: (STATE_ENTRIES[id] ?? []).map(([entry, dir, share]) => ({
                    name: entry,
                    dir,
                    bytes: Math.round(bytes * share),
                  })),
                },
              ]
            : [],
          usedBy: id === "shared" ? used : used.filter((u) => u === id),
          kept: [],
        }
      })
    },
    async clearStorage(id) {
      await delay(600)
      if (id === "shared" ? installed.size > 0 : installed.has(id))
        throw new Error("Uninstall the tool before deleting its data.")
      dataSize[id] = 0
    },
    async openFolder() {},
    // `?repair=ok|refuse`, as Rust reads cli-core's answers (cli-core#2422). With `ok` doctor names the repair as the
    // fix for tg/work and the repair mends the file; with `refuse` it fails with `config.unrepairable` at line 9.
    async configRepair(): Promise<Repair> {
      await delay(900)
      if (params.get("repair") === "refuse")
        return { state: "refused", message: "two entries on one line", file: TG_CONFIG, line: 9, column: 3 }
      repaired = true
      return {
        state: "repaired",
        file: TG_CONFIG,
        backup: `${TG_CONFIG}.bak-20261102T171502Z`,
        changes: [
          { line: 9, kind: "missing_comma" },
          { line: 14, kind: "trailing_comma" },
        ],
      }
    },
    storeInfo: async () => backups.afterClear(await storeInfoMock(newestReader(installed) ?? asksArchive())),
    storeCompat: () => storeCompatMock(installed),
    storePreflight: (id) => storePreflightMock(id, installed, LATEST, storeCheck),
    storeTables: (sizes) => storeTablesMock(asksArchive(), sizes),
    storeCheck: () => storeCheckMock(asksArchive()),
    ...storeDamageMock,
    ...backups.api,
    ...agents,
    ...groupsMock(),
    ...ownerMock(),
    ...companiesMock(),
    ...memoryMock(),
    ...peopleMock(),
    ...senderBotsMock(),
    ...peopleProfileMock(),
    ...tasksMock(),
    ...clientsMock(),
    ...callsMock(),
    async removeCopy(id) {
      await delay(1600)
      if (params.get("copy-fail") === id) {
        return {
          removed: false,
          refused: null,
          log: [`$ npm uninstall --global ${PACKAGES[id] ?? id}`, "npm error code EACCES", "npm error syscall unlink"],
          message: "npm could not write to its global folder.",
          hint: "Use a global folder in your home instead of a system one, then try again.",
        }
      }
      zmCopyRemoved = true
      return {
        removed: true,
        refused: null,
        log: [`$ npm uninstall --global ${PACKAGES[id] ?? id}`, "", "removed 214 packages in 2s"],
        message: null,
        hint: null,
      }
    },
    async cancelInstall() {
      cancelled = true
    },
    // `?terminal=none`: no terminal program found, as Rust answers it.
    async openSetup(id, profile) {
      await delay(300)
      if (params.get("terminal") === "none")
        return {
          started: false,
          reason: "terminal" as const,
          message: `Could not open a terminal. Run this yourself: ${id} ${profile ?? ""} setup`,
        }
      return { started: true, reason: null, message: null }
    },
    ...signInMock(),
    ...setupMock(),
    ...driveFoldersMock(),
    ...crmOwnerMock(),
    ...accountRemoveMock(params, (id, profile) => forgotten.add(`${id}/${profile}`)),
    async accountRenameSupported(id) {
      await delay(250)
      return params.get("rename-old") !== id && Boolean(findTool(id)?.accountRemove?.remove)
    },
    async accountRename(id, profile, newName): Promise<AccountRenamed> {
      await delay(900)
      if (params.get("rename-old") === id) return { result: "tooOld" }
      if (params.get("rename-agents") === id) return { result: "usedByAgents", agents: ["claude", "codex"] }
      const original = [...renamed].find(([, now]) => now === profile)?.[0] ?? `${id}/${profile}`
      renamed.set(original, newName)
      return { result: "renamed" }
    },
    ...botMock(),
    ...syncMock(),
    ...syncScheduleMock(params),
    ...mailAgentMock(params),
    ...mailRulesMock(params),
    ...mailInboxMock(params),
    ...documentsMock(),
    ...meetingsMock(),
    ...backgroundAgentMock(params),
    ...digestsMock(params),
    ...digestEditorsMock(params),
    ...conversationMock(params),
    ...notesSetupMock(params),
    ...recordsMock(params),
    ...enrichmentMock(params),
    ...searchHarderMock(params),
    ...localOnlyMock(params),
    ...remoteMock(params, tools, () => self),
    ...pictureReadingMock(params),
    ...speechMock(params),
    ...recordingsMock(params),
    ...toolNotificationsMock(params),
    ...mcpServerMock(),
    ...tailscaleMock(installed),
    ...cloudflareMock(),
    ...reportMock,
    ...notificationsMock,
    ...updateMock,
    ...runsMock,
    ...searchMock,
    ...quickSearchMock,
    ...settingsMock,
    ...permissionsMock(settingsMock),
    ...writesMock(),
    async listenLinks(onLink) {
      // `?link=/v1/task/80` (or a whole wirecat:// link) is the link the app started from; a refused one opens as null.
      const link = params.get("link")
      if (link) onLink(parseLink(link.startsWith("/") ? `wirecat://open${link}` : link))
    },
    async openUrl(url) {
      if (params.get("open") === "fail") throw new Error("No program is set to open https links.")
      if (isMockLogin(url)) return
      window.open(url, "_blank", "noopener")
    },
    async window() {},
  }
  const mock: Platform = { ...stock, ...analyticsMock(stock) }
  const self = showcase ? { ...mock, ...showcaseMock(mock, installed) } : mock
  return self
}
