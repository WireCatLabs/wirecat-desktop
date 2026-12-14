import type { Preflight, StoreCompat } from "@/domain/compat"
import type { TemplateChannel, TemplateLocale } from "@/domain/digest-editors"
import type { DeepLinkTarget } from "@/domain/links"
import type { DamageReport } from "@/domain/store-damage"
import type {
  Agent,
  AgentRun,
  Chats,
  Claims,
  PathFix,
  Registrations,
  ShellChoices,
  SkillReport,
  SkillText,
  Target,
  TerminalRun,
} from "./agents-schemas"
import type {
  AiChecked,
  AiModel,
  AiModelChoice,
  AiOff,
  LocalOnly,
  LocalOnlyStatus,
  PictureAgent,
  PictureRead,
  PictureReading,
  PictureReadingSetting,
} from "./ai-model-schemas"
import type { Aggregate, AnalyticsPreview, Ask, MessageCounts, Period, Which } from "./analytics-schemas"
import type { StoreCheck, StoreInfo, TableList } from "./archive-schemas"
import type { BackgroundAgents } from "./background-agent-schemas"
import type { BackupEvent, Backups, ResetPreview } from "./backup-schemas"
import type {
  AccountRemoval,
  AccountRemoved,
  AccountRenamed,
  Backfill,
  Brief,
  CallOpened,
  ChatPage,
  ChatPlace,
  ChosenFolders,
  ClientCall,
  CompaniesRead,
  CompanyChange,
  CompanyPage,
  Conversation,
  CrmAccount,
  CrmBaseEdit,
  CrmCard,
  CrmKind,
  CrmOwnerSaved,
  CrmOwnerShown,
  CrmOwners,
  CrmRead,
  CrmSuggested,
  CrmVia,
  DigestBook,
  DigestSpec,
  DigestTemplate,
  DocumentDetails,
  DocumentPage,
  DocumentsRead,
  Enrichment,
  EnrichmentStatus,
  FolderAdded,
  FolderLevel,
  FolderRead,
  FolderRemoved,
  FoundOrganizations,
  HarderStatus,
  InboxFilter,
  InboxPage,
  InboxRun,
  MailAgent,
  MailRules,
  MeetingDetails,
  MeetingFound,
  MeetingsRead,
  NotesFolderAdded,
  NotesFolderRemoved,
  NotesModelEvent,
  NotesModelUsed,
  NotesSetup,
  OwnDiscovery,
  OwnerRead,
  OwnSignal,
  OwnStatus,
  PersonBusiness,
  RouteChoices,
  ScheduleTest,
  SearchHarder,
  SenderBot,
  SendTo,
  Shown as SetupShown,
  Signed,
  SignInAccess,
  SyncSchedule,
  TemplatePreview,
  ToolNetwork,
  TranscriptsFound,
  Writes,
  ZoomAppAnswer,
} from "./bindings"
import type { BotProfile, BotResult } from "./bot-schemas"
import type { CloudflareStatus, TunnelRoute } from "./cloudflare-schemas"
import type { CommunityStatus, ExtraTools } from "./community-schemas"
import type { Digest, DigestDay } from "./digest-schemas"
import type { AccountScope, GroupsRead } from "./groups-schemas"
import type { McpServerStatus, OAuthSettings, PublicCheck } from "./mcp-server-schemas"
import type {
  AddedSource,
  AddSource,
  FilePreview,
  LinkPreview,
  Mentions,
  Reader,
  StoredSource,
  Suggested,
} from "./memory-add-schemas"
import type {
  Forgot,
  MemoryChange,
  MemoryEntry,
  MemoryRead,
  MemorySource,
  RelationDecided,
  RelationEdited,
  ReviewAnswer,
  Role,
  SourceContext,
  SourceReview,
} from "./memory-schemas"
import type { Notification } from "./notifications-schemas"
import type {
  Doubts,
  MatchAnswer,
  Merged,
  PeoplePage,
  PeopleRead,
  PeopleSort,
  PersonDetail,
  PersonKind,
  Resolved,
  Similar,
  TestPeople,
  Unlinked,
} from "./people-schemas"
import type { Permissions } from "./permissions-schemas"
import type { OrganizationCard, PersonProfile } from "./person-profile-schemas"
import type { ShortcutAnswer } from "./quick-search-schemas"
import type {
  Decided,
  Prompt,
  PromptSaved,
  PromptShown,
  RecordingRuns,
  RecordingShown,
  RecordingsState,
  Rule,
  RuleBody,
  RuleSaved,
  RuleShown,
  RuleTest,
  Runner,
  Speech,
  SpeechChoice,
  SpeechKey,
  SpeechKeyRemoved,
  SpeechSetting,
} from "./recordings-schemas"
import type { ExportOptions, ImportOutcome, RecordType } from "./records-schemas"
import type { BoxHealth, BoxStatus } from "./remote-schemas"
import type { Repair } from "./repair-schemas"
import type { ReportContext, ReportDraft, ReportSent } from "./report-schemas"
import type { RunDetail, RunsPage } from "./runs-schemas"
import type {
  CopyRemoval,
  Diagnosis,
  InstallEvent,
  NodeEvent,
  NodeOffer,
  NodePath,
  Profile,
  Readiness,
  StorageArea,
  StorageFolder,
  ToolState,
} from "./schemas"
import type { HarderAnswer, QueryDraft, SearchAnswer, SearchContext, ValueItem } from "./search-schemas"
import type { Settings } from "./settings-schemas"
import type { SignInEvent, SignInInputs } from "./signin-schemas"
import type { Background, BackgroundAction, BackgroundOutcome, LastSync, SyncEvent } from "./sync-schemas"
import type { FunnelHelperStatus, FunnelState, TailscaleDownload, TailscaleStatus } from "./tailscale-schemas"
import type {
  ChatTasks,
  NewTask,
  Person,
  Project,
  Task,
  TaskComment,
  TaskCounts,
  TaskEdit,
  TaskEvent,
  TaskPlace,
  TaskRead,
  TaskWrite,
} from "./task-schemas"
import type {
  NotificationPage,
  NotificationRule,
  NotificationRuleBody,
  RuleTest as NotificationRuleTest,
  RuleDeleted,
  Unread,
} from "./tool-notifications-schemas"
import type { AptProgress, AptStage, PackageOutcome, UpdateFailure, UpdateKind, UpdateProgress } from "./update-schemas"

export type WindowAction = "minimize" | "toggleMaximize" | "close"

/** A newer WireCat release, and how this copy takes it. */
export type AppUpdate = { version: string; notes: string | null; kind: UpdateKind }
export type { AptProgress, AptStage, PackageOutcome, UpdateFailure, UpdateKind, UpdateProgress }

/** Everything the interface may ask of the machine. Each call names a known operation, never a command line. */
/** The provider, model and address the owner picks for search harder; a null model is memo's default. */
export type HarderChoice = { provider: string; model: string | null; baseUrl: string | null }

/** One of memo's enrichment offers, or a model at an address the owner gives (`baseUrl`, OpenAI-compatible only). */
export type EnrichmentChoice = { provider: string; model: string; baseUrl: string | null }

export type Platform = {
  kind: "tauri" | "mock"
  os: "linux" | "macos" | "windows"
  readiness(): Promise<Readiness>
  /** The name `bin/sandbox` started this copy under (`WIRECAT_SANDBOX`); null in the real app. */
  sandbox(): Promise<string | null>
  /**
   * The community tools Rust added at start, each with its source: the signed list while "Enable community tools" is
   * on, then `<app data>/extra-tools.json` while "Allow tools WireCat has not checked" is on or
   * `WIRECAT_EXTRA_TOOLS=1` is set.
   */
  extraTools(): Promise<ExtraTools>
  /**
   * Waits for Rust's read of the official tools' own `--wcat-describe` after start; true when it changed their
   * commands, so `extraTools` is read again.
   */
  describedTools(): Promise<boolean>
  communityStatus(): Promise<CommunityStatus>
  /** Takes effect at the next start; turning it on fetches the list in the background. */
  setCommunityShown(show: boolean): Promise<void>
  ownToolsStatus(): Promise<OwnStatus>
  /** "Allow tools WireCat has not checked"; takes effect at the next start. */
  setOwnToolsAllowed(allow: boolean): Promise<void>
  /** Reads npm only, nothing of the package runs; `desktop` is the object pasted for a tool without a manifest. */
  ownToolDiscover(pkg: string, desktop: string | null): Promise<OwnDiscovery>
  /** GitHub's things to check about the review's repository; a failure is a signal, never an error. */
  ownToolRisks(token: string): Promise<OwnSignal[]>
  /** Installs the reviewed version, checks it against the review and saves it; the tool is listed at once. */
  ownToolAdd(token: string, onEvent: (e: InstallEvent) => void): Promise<void>
  /** Uninstalls a package Add installed but refused, which no catalog names. */
  ownToolUninstall(token: string, onEvent: (e: InstallEvent) => void): Promise<void>
  /** Deletes the saved entry; the program stays installed. */
  ownToolRemove(id: string): Promise<void>
  /** The Node.js build "Set up Node.js for me" would download from nodejs.org. */
  nodeOffer(): Promise<NodeOffer>
  setupNode(onEvent: (e: NodeEvent) => void): Promise<void>
  cancelNodeSetup(): Promise<void>
  /** Rejects while tools still run on it. */
  removeNode(): Promise<void>
  /** The exact line "Add to PATH" writes and the file it goes into, for the app's own Node.js. */
  nodePath(): Promise<NodePath>
  setNodePath(add: boolean): Promise<NodePath>
  /** `fresh` runs every copy's `--version` again; otherwise an unchanged program keeps its last answer. */
  detectTools(fresh?: boolean): Promise<ToolState[]>
  /** `fresh` asks npm even when an answer from the last hour is kept. */
  latestVersions(fresh?: boolean): Promise<Record<string, string | null>>
  /** npm's message for each tool whose latest release is deprecated, from the answers `latestVersions` got. */
  deprecatedTools(): Promise<Record<string, string>>
  listProfiles(id: string): Promise<Profile[] | null>
  diagnose(id: string, profile: string | null): Promise<Diagnosis>
  /**
   * One of a WireCat Box's commands by name, over the SSH connection kept to it (`remote.rs`, only the names in
   * `remote::SERVED`); `host` is `user@host` or a name from the SSH config. Pages use `boxPlatform` instead.
   */
  remoteInvoke(
    host: string,
    cmd: string,
    args: Record<string, unknown>,
    onEvent: (e: unknown) => void,
  ): Promise<unknown>
  /** The SSH address of the WireCat Box the window shows (`box.ts`); unset on this computer. */
  box?: string
  /** The box's version and keyring, only while the window shows a box. */
  boxStatus?(): Promise<BoxStatus>
  /** The box's temperature, memory, disk, network and pending upgrades, only while the window shows a box. */
  boxHealth?(): Promise<BoxHealth>
  /** Joins a Wi-Fi network on the box; the password is passed on to nmcli there and kept nowhere. */
  wifiJoin?(ssid: string, password: string | null): Promise<void>
  install(id: string, onEvent: (e: InstallEvent) => void): Promise<void>
  uninstall(id: string, onEvent: (e: InstallEvent) => void): Promise<void>
  cancelInstall(id: string): Promise<void>
  /** One unused copy, by the path `detectTools` gave; Rust refuses the copy the app runs and unknown managers. */
  removeCopy(id: string, path: string): Promise<CopyRemoval>
  storage(): Promise<StorageArea[]>
  clearStorage(id: string): Promise<void>
  /** `entry` opens one item directly inside the folder; Rust builds and checks the path. */
  openFolder(id: string, kind: StorageFolder["kind"], entry?: string): Promise<void>
  /** The tool's own `config repair` (`config_repair.rs`), offered where `doctor` names it as the fix. */
  configRepair(id: string, profile: string | null): Promise<Repair>
  /** The tool's own `session end` for one profile: the fallback while the installed version has no `account remove`. */
  accountSignOut(id: string, profile: string): Promise<AccountRemoved>
  /** Whether the installed version has `account remove`: the catalog's version says so, or the tool lists it. */
  accountRemoveSupported(id: string): Promise<boolean>
  /** Where the installed tool says its data goes, from its own `contracts/wirecat.json`. */
  toolNetwork(id: string): Promise<ToolNetwork>
  /** `account remove --dry-run`: what it would remove and keep. */
  accountRemovePlan(id: string, profile: string, deleteData: boolean): Promise<AccountRemoval>
  /** `account remove --yes`: signs the profile out and forgets it, keeping or deleting its data. */
  accountRemove(id: string, profile: string, deleteData: boolean): Promise<AccountRemoval>
  /** Whether the installed version lists `account rename`: the tool says where its sign-in lives. */
  accountRenameSupported(id: string): Promise<boolean>
  /** `account rename <new> --yes`: the profile keeps its sign-in, settings and data under the new name. */
  accountRename(id: string, profile: string, newName: string): Promise<AccountRenamed>
  /** What the shared archive holds, from the installed tool that reads the newest schema; null when none is installed. */
  storeInfo(): Promise<StoreInfo | null>
  /** Every installed tool's own `store info`: whether it reads the shared store, and what its next run does to it. */
  storeCompat(): Promise<StoreCompat>
  storePreflight(id: string): Promise<Preflight>
  /** Every table with its kind and rows; `sizes` reads the whole file, from seconds to minutes. */
  storeTables(sizes: boolean): Promise<TableList | null>
  /** The archive's integrity and health checks; a minute or more on a large archive. */
  storeCheck(): Promise<StoreCheck | null>
  /** The tool's `store recover` damage report, each step marked runnable or not; null when healthy or older. */
  storeRecover(id: string): Promise<DamageReport | null>
  /** Runs one step of the last report by its place; Rust refuses one it did not mark runnable. */
  storeRecoverStep(id: string, index: number): Promise<void>
  /**
   * The newest-schema tool's own `store backup`, zipped into the backups folder; progress and the result arrive as
   * events. With a password, the tool's `store backup --encrypt` seals it instead, reading the password on stdin.
   */
  storeBackup(onEvent: (e: BackupEvent) => void, password?: string): Promise<void>
  cancelStoreBackup(): Promise<void>
  /** Finished backups in the backups folder, newest first. */
  listBackups(): Promise<Backups>
  /** The backups folder, or one backup shown in it by name. */
  openBackups(name: string | null): Promise<void>
  /** What clearing storage deletes, from `store reset --dry-run`; null when no messenger tool is installed. */
  storeResetPreview(): Promise<ResetPreview | null>
  /** Empties storage with the tool's own `store reset`; resolves with the new empty store's schema. */
  storeReset(): Promise<number | null>
  /** Every known agent; `foundBy` is null for the ones not on this computer. */
  detectAgents(): Promise<Agent[]>
  skillStatus(id: string): Promise<SkillReport>
  /** Resolves with the version written. */
  skillInstall(id: string, target: Target): Promise<string | null>
  skillShow(id: string): Promise<SkillText>
  /** By tool id, for installed tools: whether a terminal finds it on its own PATH. */
  terminalReach(agent?: string): Promise<Record<string, boolean>>
  /** Puts the folders of these tools on the user's PATH where a new terminal does not find them. */
  fixTerminalPath(ids: string[]): Promise<PathFix>
  /** The shells installed here (Linux and macOS), for the owner to say which one their terminal runs. */
  terminalShells(): Promise<ShellChoices>
  /** Saves the owner's shell (one of `terminalShells`), puts these tools on its PATH and checks again. */
  useTerminalShell(shell: string, ids: string[]): Promise<PathFix>
  /** Opens a coding agent (`claude`, `codex`, `gemini`) in a terminal with this prompt, written to a file by Rust. */
  runAgent(agent: string, prompt: string): Promise<AgentRun>
  /** Which chat apps drive the agent (Hermes's gateway, OpenClaw's channels), read only. */
  agentChats(agent: string): Promise<Chats>
  /** WireCat servers an agent has registered; rejects when the agent's list cannot be read. */
  mcpRegistrations(agent: string): Promise<Registrations>
  /** The agent's own `mcp remove` of `<bin>-<profile>`, or of `<bin>` when `profile` is null. */
  mcpRemove(id: string, profile: string | null, agent: string): Promise<void>
  /** The tool's HTTP MCP server for browser apps: one per tool, serving every profile (each call names one). */
  mcpServerStatus(id: string): Promise<McpServerStatus>
  /** Rust checks the port and the tunnel's address, then runs the tool's `mcp server start` and answers its status. */
  mcpServerStart(id: string, port: number, url: string): Promise<McpServerStatus>
  /** The tool refuses a server it did not start. */
  mcpServerStop(id: string): Promise<void>
  /** `mcp --revoke`: every browser app must log in again. */
  mcpServerRevoke(id: string): Promise<void>
  /** The `mcpServers` entry a desktop app pastes, as JSON text. */
  mcpServerConfig(id: string): Promise<string>
  /** The running server's login endpoints, to type by hand where a browser app does not find them. */
  mcpServerOAuth(id: string): Promise<OAuthSettings>
  /** Whether the internet reaches the running server: public DNS, then its metadata from the public address. */
  mcpServerPublic(id: string): Promise<PublicCheck>
  /** Every step of the Tailscale guide at once: installed, allowed to change settings, logged in, Funnel allowed. */
  tailscaleStatus(): Promise<TailscaleStatus>
  /** Downloads Tailscale's official installer into Downloads, then opens it or shows it in the file manager. */
  tailscaleDownload(kind: NonNullable<TailscaleStatus["package"]>): Promise<TailscaleDownload>
  /** Opens a terminal running Tailscale's install commands for this Linux, which ask for the password themselves. */
  tailscaleTerminal(what: "install"): Promise<TerminalRun>
  /** `tailscale login` on a logged-out computer; the login page opens in the browser and `onPage` gets its link. */
  tailscaleLogin(onPage: (url: string) => void): Promise<void>
  /** Stops a waiting login or Funnel approval. */
  tailscaleStop(): Promise<void>
  /** Funnel from the tool's paths of the shared public address to its local port; answers `https://<host>/<tool>`. */
  tailscaleFunnelOpen(id: string, port: number, onPage: (url: string) => void): Promise<string>
  /** Turns off only the paths the app set up for this tool, an older whole-port funnel of it too. */
  tailscaleFunnelClose(id: string): Promise<void>
  tailscaleFunnels(): Promise<FunnelState[]>
  /** WireCat's own Tailscale connection: installed, and where it is (`wirecat-funnel status --json`). */
  funnelHelperStatus(): Promise<FunnelHelperStatus>
  /** Starts it and waits until it runs; each Tailscale page it needs opens in the browser once and `onPage` gets it. */
  funnelHelperStart(onPage: (url: string) => void): Promise<FunnelHelperStatus>
  /** Adds the tool's three paths to it, to the tool's local port; answers `https://<name>/<tool>`. */
  funnelHelperOpen(id: string, port: number): Promise<string>
  /** Every step of the Cloudflare tunnel guide at once: cloudflared downloaded, account connected, address made. */
  cloudflareStatus(): Promise<CloudflareStatus>
  /** Downloads cloudflared's own release into the app's folder, checked against GitHub's checksum; answers its version. */
  cloudflareInstall(): Promise<string>
  /** `cloudflared tunnel login`: the owner logs in and picks the domain in the browser; `onPage` gets the page's link. */
  cloudflareLogin(onPage: (url: string) => void): Promise<void>
  /** Stops a waiting login or download. */
  cloudflareStop(): Promise<void>
  /** Makes the tunnel and its DNS record for this name on the owner's domain; answers the name as kept. */
  cloudflareCreate(hostname: string): Promise<string>
  /** Routes the tool's paths of the tunnel's name to its local port and runs cloudflared; answers `https://<name>/<tool>`. */
  cloudflareTunnelOpen(id: string, port: number): Promise<string>
  /** Takes the tool's paths off the tunnel; cloudflared stops when no tool is left. */
  cloudflareTunnelClose(id: string): Promise<void>
  cloudflareRoutes(): Promise<TunnelRoute[]>
  /** memo's account groups: the saved ones, then `all`, each account with its profiles; "old" before `memo groups`. */
  groupsRead(): Promise<GroupsRead>
  /** Puts an account in a group (made when new); it stays in its other groups. Answers every group again. */
  groupsAdd(group: string, source: string): Promise<GroupsRead>
  groupsRemove(group: string, source: string): Promise<GroupsRead>
  /** Out of one saved group and into another, in one write. */
  groupsMove(source: string, from: string, to: string): Promise<GroupsRead>
  /** Puts an account on the personal or the work side. Answers every group again. */
  groupsScope(source: string, scope: AccountScope): Promise<GroupsRead>
  /**
   * One page (from 1) of memo's memories, facts and proposed actions in one list, and the agents' recent calls; "old"
   * below memo 0.130.0.
   */
  memoryRead(page?: number): Promise<MemoryRead>
  /** What a memory or a fact rests on: each source read back, with a quoted line, or marked deleted since. */
  memorySources(ref: string): Promise<MemorySource[]>
  /**
   * Confirms a memory or a fact; approves an action, which becomes a task and sends nothing. For an agent's findings
   * batch, `accept` names the findings to create (all when absent); the rest are rejected.
   */
  memoryConfirm(ref: string, accept?: string[]): Promise<MemoryEntry>
  /**
   * Changes one waiting finding of a batch at the fingerprint the page read; `value: null` empties a field. The batch
   * comes back with a new fingerprint. A batch that changed meanwhile is refused with `findings.stale`.
   */
  memoryFindingEdit(
    ref: string,
    finding: string,
    fingerprint: string,
    changes: { name: string; value: string | null }[],
  ): Promise<MemoryEntry>
  /** "No longer holds": a memory goes stale, a fact is rejected or reversed, an action is rejected. */
  memoryDiscard(ref: string): Promise<MemoryEntry>
  /** Writes the owner's version, which replaces the old one, with a new kind or subject if given; the new record. */
  memoryCorrect(ref: string, text: string, change?: MemoryChange): Promise<MemoryEntry>
  /** Sets a relationship's role (`null` clears it); a proposal is approved first. */
  memoryRelationEdit(ref: string, role: string | null): Promise<RelationEdited>
  /** The owner's own role in one of memo's lists; answers with that list as memo now has it. */
  memoryRoleAdd(list: string, id: string, label: string): Promise<Role[]>
  /** Removes a link that holds; a proposal is rejected. */
  memoryRelationRemove(ref: string): Promise<void>
  /** Approves or rejects many relationship proposals in one memo call; each answer on its own. */
  memoryRelationsDecide(refs: string[], approve: boolean): Promise<RelationDecided[]>
  /** The file last picked in the file window, looked at before it is added. */
  memoryFilePreview(): Promise<FilePreview | null>
  /** A web page read by memo without keeping it; `null` when the installed memo cannot. */
  memoryLinkPreview(url: string): Promise<LinkPreview | null>
  /** Erases the record, its links to sources and its search entry. */
  memoryForget(ref: string): Promise<Forgot>
  /** A cited source read back: a message with its neighbours, or a note's text. */
  memorySourceContext(ref: string): Promise<SourceContext>
  /** A chat or mail thread a link names, read only through memo: the first view, or the page past one edge. */
  conversationRead(place: ChatPlace, ask: ChatPage): Promise<Conversation>
  /** Opens a note's file with the system's app; Rust finds the file from the ref, inside memo's folders. */
  memoryOpenSource(ref: string): Promise<void>
  /** memo's deals or leads of one pipeline (the first when none is asked), with each stage's count and sums. */
  clientsRead(kind: CrmKind): Promise<CrmRead>
  /**
   * Moves a deal or lead to another stage of its own pipeline. The owner's own goes through memo, which answers the
   * card; a CRM's copy goes through that CRM's CLI as `via`'s profile, which answers none: the page reads it again.
   */
  clientsMove(kind: CrmKind, ref: string, stage: string, via: CrmVia | null): Promise<CrmCard | null>
  /** The calls of a CRM card's people, through that CRM's CLI as `via`'s profile; `null` from a CLI too old to say. */
  clientsCalls(kind: CrmKind, ref: string, via: CrmVia): Promise<ClientCall[] | null>
  /** One call in the tool that recorded it, as the chosen profile: its `meetings show`, and its transcript if any. */
  callOpen(tool: string, profile: string, meeting: number, transcript: boolean): Promise<CallOpened>
  /**
   * Whether a CRM account syncs only what is assigned to the owner (`mine`) or everything (`all`), read through its
   * CRM's CLI as `profile`, and whether the app can change it (`why` says why not).
   */
  clientsScope(account: CrmAccount, profile: string | null): Promise<CrmScope>
  /** Saves the account's scope through its CRM's CLI as `profile`; the page then starts that profile's sync. */
  clientsScopeSet(account: CrmAccount, profile: string, scope: "mine"): Promise<void>
  /** Points a pipeline's stage (`stage:<id>`) at a base stage; memo takes it as confirmed. */
  clientsMapSet(stage: string, base: string): Promise<void>
  /** Confirms memo's suggested mappings of one pipeline, or with `null` of every pipeline of the kind. */
  clientsMapConfirm(kind: CrmKind, pipeline: string | null): Promise<void>
  /**
   * Asks the AI model chosen in Settings to suggest a base stage for each unconfirmed stage of the kind; the owner
   * confirms them after. Fails with memo's reason (`ai.not-set`, `ai.key-missing`, `stage.…`) or its masked words.
   */
  clientsMapSuggest(kind: CrmKind): Promise<CrmSuggested>
  /** Adds, renames, moves or removes a stage of the kind's base set. */
  clientsBaseEdit(kind: CrmKind, edit: CrmBaseEdit): Promise<void>
  /** memo's accounts and folders holding documents; "old" below the catalog's minimum. */
  documentsRead(): Promise<DocumentsRead>
  /** One page of documents of every account, cut by memo; `query` is memo's own search words. */
  documentsList(query: string, page: number, limit: number): Promise<DocumentPage>
  /** One document with a part of its text from `cursor`, a character offset. */
  documentsShow(ref: string, cursor: number): Promise<DocumentDetails>
  /** The document's file on this computer, shown in its folder. */
  documentsReveal(ref: string): Promise<void>
  /**
   * Meetings, calls and events of every account: a calendar window `from`–`to` (instants with their offset) oldest
   * first, or with no window one page of all of them newest first; "old" below the catalog's minimum.
   */
  meetingsList(
    query: string,
    window: { from: string; to: string } | null,
    page: number,
    limit: number,
  ): Promise<MeetingsRead>
  /** One meeting with its transcript lines from `cursor`, a line position. */
  meetingsShow(ref: string, cursor: number): Promise<MeetingDetails>
  /**
   * A meeting in the tool that records the provider's meetings, as `profile`: by the provider's own id (a link's) or
   * its `meeting:` ref, with where its recording is.
   */
  meetingFind(provider: string, profile: string, meeting: string): Promise<MeetingFound>
  /** The recording's bytes; Rust reads only the file the tool names for this meeting now. */
  meetingRecordingRead(provider: string, profile: string, meeting: string): Promise<ArrayBuffer>
  /** The recording in the system's own player. */
  meetingRecordingOpen(provider: string, profile: string, meeting: string): Promise<void>
  /** Everyone memo knows (merged-away people left out) and the matches waiting; "old" below the catalog's minimum. */
  peopleRead(kind?: PersonKind): Promise<PeopleRead>
  /** How many people memo holds of each kind; empty from a memo older than kinds. */
  peopleKinds(): Promise<Record<string, { value: number; more: boolean }>>
  /** One page of one kind, cut and sorted by memo; `query` looks for a name. */
  peoplePage(ask: {
    kind: PersonKind
    page: number
    size: number
    query: string
    sort: PeopleSort
  }): Promise<PeoplePage>
  /** One page of the bots, by name, as rows of the people table; `query` looks for a name or an address. */
  senderBotsPage(ask: { page: number; size: number; query: string }): Promise<PeoplePage>
  /** One bot: its accounts, organization, how it was sorted and every move between it and a person. */
  senderBotShow(ref: string): Promise<SenderBot>
  /** One person: identities by source with the accounts that saw each, merges and open matches. */
  peopleShow(ref: string): Promise<PersonDetail>
  /** The owner's answer to a match about this person; answers the person read again. */
  peopleDecide(ref: string, id: string, answer: MatchAnswer, reason?: string): Promise<PersonDetail>
  /**
   * Says the shared mailbox of a match is a company's (`organization` or a new one `name`d): the people stay apart. On
   * a match by name, `mailbox` names which of the two people's addresses is the company's.
   */
  peopleResolve(
    ref: string,
    id: string,
    to: { organization?: string; name?: string; mailbox?: string },
  ): Promise<Resolved>
  /**
   * Says the people of a match are one company's own mailboxes (`organization`, or a new one `name`d): their addresses
   * go to it and they leave the list.
   */
  peopleOneCompany(id: string, to: { organization?: string; name?: string }): Promise<Resolved>
  /** The owner's answer to a split an agent proposed on this person; answers the person read again. */
  peopleSplitDecide(ref: string, id: string, answer: MatchAnswer, reason?: string): Promise<PersonDetail>
  /** One page of the people whose accounts look wrongly joined, the owner first. */
  peopleDoubts(page: number, size: number): Promise<Doubts>
  /**
   * The owner says this person's accounts in doubt belong together, and what looked like test data is a real contact;
   * they stop being listed until one moves, and a person memo hid as test data comes back.
   */
  peopleKeep(reference: string): Promise<void>
  /** The owner says this person is test data: memo hides them from every list, on every computer. */
  peopleTestData(reference: string): Promise<void>
  /** The people memo hides as test data, the first page of them with how many there are. */
  peopleTestPeople(): Promise<TestPeople>
  /** The person writes from the organization's shared mailbox: memo records them as its contact. */
  peopleContact(reference: string, organization: string): Promise<void>
  /** Joins the chosen people of one group of matches into one, a match at a time. */
  peopleMerge(refs: string[]): Promise<Merged>
  /** Moves some of the person's accounts to one new person; only accounts the person's own read listed. */
  peopleUnlink(ref: string, identities: string[]): Promise<Unlinked>
  /** People whose names start like the one being typed into Add a person, the same name first. */
  peopleCheck(name: string): Promise<Similar[]>
  /** A new person known by name only; answers their ref. */
  peopleAdd(name: string): Promise<string>
  /** The person who has exactly this account (`<messenger>:<id>`, a username or an email address); `null` if no one. */
  peopleFind(account: string): Promise<PersonDetail | null>
  /** Gives a merge's accounts back to the person they came from. */
  peopleUnmerge(ref: string, merge: string): Promise<PersonDetail>
  /** What the match dialog compares about one person: contacts, companies, activity and the latest messages. */
  peopleProfile(ref: string): Promise<PersonProfile>
  /** A company's card: its people, open deals and leads, and its people's call count. */
  organizationCard(ref: string): Promise<OrganizationCard>
  /** wcat's `owner show`: the owner, the text about him, his files and folders, his own companies by id. */
  ownerRead(): Promise<OwnerRead>
  /**
   * Clients › Companies, one page of 100 from 1: companies whose name holds every word typed, all or one category's,
   * or the owner's own.
   */
  companiesList(
    query: string,
    filter: "all" | "client" | "supplier" | "partner" | "employer" | "own",
    page: number,
  ): Promise<CompaniesRead>
  /** One company's page from wcat's `organizations context` and `show`, its deals and leads, and the base stages. */
  companyPage(ref: string): Promise<CompanyPage>
  /** Undoes the merge that took `merged` into another company, as the owner. */
  companyUnmerge(merged: string): Promise<void>
  /** A person's companies, managers, and deals and leads, each relationship with its standing. */
  personBusiness(ref: string): Promise<PersonBusiness>
  /** Confirms a relationship (`link:` or `relationship:`), or says a link no longer holds. */
  relationAct(ref: string, action: "confirm" | "end"): Promise<void>
  /** The owner's name or the text about him; `revision` is the text's as read, so an edit made since is refused. */
  ownerUpdate(change: { name?: string; text?: string; revision?: number | null }): Promise<void>
  /** Marks a company as the owner's own: `organization:<id>`, or a name wcat finds by domain and name or makes. */
  ownerCompanyAdd(company: string, domain?: string): Promise<void>
  ownerCompanyUpdate(ref: string, change: CompanyChange): Promise<void>
  ownerCompanyRename(ref: string, name: string): Promise<void>
  /** Companies whose name holds every word typed, at most 20. */
  ownerOrganizationsFind(typed: string): Promise<FoundOrganizations>
  /** Opens the system's file window and adds the files chosen about `subject`; how many, 0 when it was closed. */
  ownerFilesAdd(subject: string): Promise<number>
  ownerFileRemove(ref: string): Promise<void>
  /** Opens the system's folder window and reads the folder chosen about `subject`; null when it was closed. */
  ownerFolderAdd(subject: string): Promise<FolderRead | null>
  /** Reads a folder again from the path wcat keeps for it. */
  ownerFolderRead(subject: string, source: string): Promise<FolderRead>
  /** One memory or fact as memo now has it. */
  memoryShow(ref: string): Promise<MemoryEntry>
  /** The open source review of a memory or a fact: each source as the record cited it and as it is now. */
  memoryReviewShow(ref: string, id: string): Promise<SourceReview>
  /** The owner's answer to a source review; answers the record as it now is, with no open review. */
  memoryReviewDecide(ref: string, id: string, answer: ReviewAnswer, reason?: string): Promise<MemoryEntry>
  /** The system's file window; `null` when the owner closes it. */
  memoryPickFile(): Promise<string | null>
  /** Keeps a file, a web page or pasted text as a source of its own; only its text unless memo says `copy`. */
  memorySourceAdd(source: AddSource): Promise<AddedSource>
  /** Every type a sheet can hold, with its columns; throws `records.too-old` for a memo without templates. */
  recordTypes(): Promise<RecordType[]>
  /** Writes one type's template where the owner chose; `null` when they closed the window. */
  recordTemplateSave(kind: string, format: "csv" | "json", locale: string, account?: string): Promise<string | null>
  /** The system's file window for a CSV or JSON to import; `null` when the owner closes it. */
  recordPickFile(): Promise<string | null>
  /** Checks (`dryRun`) or imports the last chosen file into the source `account`. */
  recordRun(kind: string | null, account: string, dryRun: boolean): Promise<ImportOutcome>
  /** The system's window for another app's export: a folder, or a zip, CSV, JSON, vCard, .ics or .txt file. */
  recordPickExport(folder: boolean): Promise<string | null>
  /** Checks (`dryRun`) or imports the last chosen export into `import:<name>`; wcat tells what it is. */
  recordRunExport(account: string, dryRun: boolean, options: ExportOptions): Promise<ImportOutcome>
  /** A source's stored text, what it is and what is kept. */
  memorySourceShow(ref: string): Promise<StoredSource>
  /** People and organizations memo knows whose names appear in a source, found on this computer. */
  memoryMentions(ref: string): Promise<Mentions>
  /** Facts suggested from a source by the reader the owner chose, as a findings batch to tick. */
  memorySourceSuggest(ref: string, reader: string, subjects: string[], again: boolean): Promise<Suggested>
  /** The ways to read a source for facts that memo found on this computer; memo never chooses one. */
  memoryReaders(): Promise<Reader[]>
  /** The owner's pick of a reader; answers the readers again. */
  memoryReaderChoose(id: string): Promise<Reader[]>
  /** Hands the provider's key to memo, which keeps it in the system keyring; it never comes back. */
  /** The AI model memo and the other WireCat tools share; a memo before `models ai` fails with commander's words. */
  aiModelShow(): Promise<AiModel>
  /** Saves the model; the key, when given, goes to memo on stdin and never comes back. */
  aiModelSet(choice: AiModelChoice): Promise<AiModel>
  /** Stops using the model; the key stays where it is. */
  aiModelOff(): Promise<AiOff>
  /** One tiny request to the saved model, which costs a fraction of a cent. */
  aiModelCheck(): Promise<AiChecked>
  /** The names a provider lists without a key. */
  aiModelList(source: "ollama" | "openrouter"): Promise<string[]>
  /** memo's project tasks matching the owner's search, highest priority first; "old" below the catalog's minimum. */
  taskList(query: string): Promise<TaskRead>
  /** The open tasks memo found in the owner's chats, mail and notes, of every account; memo cannot filter them more. */
  taskChats(): Promise<ChatTasks>
  /** How many tasks each filter choice would show, from memo; each facet ignores the search's own terms on it. */
  taskCounts(query: string): Promise<TaskCounts>
  /** `account` reads a task memo found in messages, which memo shows only with its account. */
  taskShow(key: string, account?: string | null): Promise<Task>
  /** Who changed the task, what and when, oldest first. */
  taskHistory(key: string): Promise<TaskEvent[]>
  taskCreate(task: NewTask): Promise<TaskWrite>
  /** Every write carries the revision the page read; a stale one answers the task as it now is and writes nothing. */
  taskUpdate(key: string, revision: number, edit: TaskEdit): Promise<TaskWrite>
  /** A card dropped into a column, above or below another card: memo gives it a priority between its neighbours. */
  taskMove(key: string, revision: number, place: TaskPlace, account?: string | null): Promise<TaskWrite>
  /** Makes one person the assignee, or nobody with `null`. */
  /** `account` is a found task's own: memo reads such a task only with it. */
  taskAssign(key: string, revision: number, person: string | null, account?: string | null): Promise<TaskWrite>
  /** What people and agents wrote on a task, oldest first. */
  taskComments(key: string): Promise<TaskComment[]>
  /** Comments in the owner's name; a comment moves no revision. */
  taskCommentAdd(key: string, text: string): Promise<TaskComment>
  /** The names of these people, one `people show` each; a person memo cannot show is left out, and none is the owner. */
  peopleNamed(refs: string[]): Promise<Person[]>
  /** At most 20 people whose name matches; an empty query is the people the owner talks to most. */
  peopleSearch(query: string): Promise<Person[]>
  /** Adds a person by name, so a task can be given to them before any message names them. */
  personAdd(name: string): Promise<Person>
  projectList(): Promise<Project[]>
  taskClaims(id: string, profile: string): Promise<Claims>
  /** Releases a claim as the owner, who may release any. */
  taskRelease(id: string, profile: string, task: string): Promise<void>
  openSetup(id: string, profile: string | null): Promise<TerminalRun>
  /**
   * Signs the named profile in inside the window with one of the tool's own sign-ins (`signIn.methods` in the catalog);
   * steps arrive as events and the last one is `done`, `failed` or `stopped`. Never with a profile the owner did not
   * choose.
   */
  signIn(
    id: string,
    method: string,
    profile: string,
    onEvent: (e: SignInEvent) => void,
    inputs?: SignInInputs,
  ): Promise<void>
  /** The answer to the running sign-in's `needs` step, written to the tool's stdin; never logged or kept. */
  signInAnswer(id: string, value: string): Promise<void>
  /** The tool's profiles signed in to `host`, with the employee each webhook acts as (b24); never the address. */
  signInOnPortal(id: string, host: string): Promise<Signed[]>
  /** Whether the tool keeps a sign-in for the profile, and what it lets the tool do at the provider (drive, gcal). */
  signInAccess(id: string, profile: string): Promise<SignInAccess>
  /** Asks the tool to stop, then ends it after a few seconds; `signIn` then answers `stopped`, or `done` with what came. */
  signInStop(id: string): Promise<void>
  /**
   * The tool's own connection flow (`setup show`, the setup format v1) and the images it names, read from its package.
   * Refuses as too old when the tool predates the format.
   */
  setupShow(id: string, profile: string): Promise<SetupShown>
  /** `setup apply --dry-run` on the answers of the path (JSON, on the tool's stdin): the tool's walk, nothing saved. */
  setupCheck(id: string, profile: string, answers: string): Promise<unknown>
  /** The flow's `apply` run: steps arrive as a sign-in's do; `signInAnswer` and `signInStop` reach it. */
  setupApply(id: string, profile: string, answers: string, onEvent: (e: SignInEvent) => void): Promise<void>
  /** The system's file or folder window for a flow's `file` or `folder` input; null when closed. */
  setupPickPath(folder: boolean, accept: string[]): Promise<string | null>
  /** zm's own `app --json`: what to enter when making the Zoom app; `old` from a zm before it, which has the list built in. */
  zoomAppSetup(id: string): Promise<ZoomAppAnswer>
  /**
   * One level of the profile's Drive folders or Notion pages; no `parent` lists the top. `cursor` is the last page's
   * `nextCursor`, for the rest of the same level.
   */
  driveFoldersBrowse(id: string, profile: string, parent: string | null, cursor: string | null): Promise<FolderLevel>
  /** Adds one folder, by its id, to what the profile's sync imports. */
  driveFolderAdd(id: string, profile: string, folder: string): Promise<FolderAdded>
  /** The folders the profile's sync imports, named once a sync has copied them. */
  driveFoldersChosen(id: string, profile: string): Promise<ChosenFolders>
  /** Stops importing one folder; drive's next sync drops what it copied from there. */
  driveFolderRemove(id: string, profile: string, folder: string): Promise<FolderRemoved>
  /** drive's `transcripts list`: how many Docs look like Meet transcripts or Gemini notes, and the newest names. */
  driveTranscriptsFind(id: string, profile: string): Promise<TranscriptsFound>
  /** The CRM account's active owners (catalog `crm.owner`), for the owner to say which one is them. */
  crmOwnersList(id: string, profile: string): Promise<CrmOwners>
  /** The owner the profile names; one network request. */
  crmOwnerShow(id: string, profile: string): Promise<CrmOwnerShown>
  /** Names the profile's owner by an id from the list; the tool refuses one that is not an active owner. */
  crmOwnerSet(id: string, profile: string, owner: string): Promise<CrmOwnerSaved>
  /**
   * One page of a mailbox's rules (catalog `mailRules`), in the CLI's order: protected first. `query` keeps the rules
   * with every word of it in their note, match, action, tags or maker, in any case; `total` counts those.
   */
  mailRulesList(id: string, profile: string, page: number, limit: number, query?: string): Promise<MailRules>
  /**
   * One page of every account's mail sorted by the AI model (catalog `mailInbox`), read with `inbox --offline` and
   * merged: needs an answer first, then the newest. `profiles` is every account; the filter narrows the page.
   */
  mailInboxList(id: string, profiles: string[], filter: InboxFilter, page: number, limit: number): Promise<InboxPage>
  /** One account's `inbox`: sorts its new mail now. `yes` only after the owner agreed to what the tool would send. */
  mailInboxRun(id: string, profile: string, yes: boolean): Promise<InboxRun>
  /** The account's sorting on a timer, from the tool's own `schedule list`. */
  mailInboxScheduleStatus(id: string, profile: string): Promise<SyncSchedule>
  /** The tool's own `schedule command … -- inbox --yes` at that interval, or `schedule remove` for null. */
  mailInboxScheduleSet(id: string, profile: string, every: string | null): Promise<SyncSchedule>
  /**
   * Connects a bot to the profile the owner named with the tool's own `bot auth set`: `fields` first (WhatsApp's ids,
   * `bot.fields` in the catalog), then the token on its stdin. The token is never logged, kept or sent back.
   */
  botSignIn(id: string, profile: string, token: string, fields: Record<string, string>): Promise<BotResult>
  /** Every bot name on this computer with a token, from the tool's own `bot list`. */
  listBots(id: string): Promise<BotProfile[]>
  /** The same list after the tool asked the messenger who each token belongs to. */
  checkBots(id: string): Promise<BotProfile[]>
  /** Forgets one bot's token on this computer with the tool's own `bot auth remove`. */
  removeBot(id: string, profile: string): Promise<void>
  /**
   * Runs the tool's own sync (`sync.run` in the catalog) for the profile the owner chose, or none for a tool without
   * profiles. Stages and the result arrive as events; only counts, never chat or account names.
   */
  syncRun(id: string, profile: string | null, onEvent: (e: SyncEvent) => void): Promise<void>
  /** Asks that sync to stop; `syncRun` then answers `stopped`. What came is kept by the tool. */
  syncStop(id: string, profile: string | null): Promise<void>
  /** When the profile's last successful sync ended, from the tool's own `runs list` or `status`. */
  syncLast(id: string, profile: string | null): Promise<LastSync>
  /** The account's sync on a timer (`sync.schedule` in the catalog), from the tool's own `schedule list`. */
  syncScheduleStatus(id: string, profile: string): Promise<SyncSchedule>
  /** The tool's own `schedule command` at that interval (or daily at `at`, `HH:MM`), or `schedule remove` for null. */
  syncScheduleSet(id: string, profile: string, every: string | null, at?: string): Promise<SyncSchedule>
  /** The tool's own `schedule run`: the account's schedule once now, as its timer would; waits for it to end. */
  syncScheduleTest(id: string, profile: string): Promise<ScheduleTest>
  /** Whether WireCat opens when the owner logs in to this computer. */
  autostartStatus(): Promise<boolean>
  /** Turns opening at login on or off; answers what holds after it. */
  autostartSet(on: boolean): Promise<boolean>
  /** Whether the tool's own `server status` says its `serve` keeps the profile current (`background` in the catalog). */
  backgroundStatus(id: string, profile: string): Promise<Background>
  /** One of the tool's own `server` commands for one profile; a failure comes back as `fault`, sorted for the page. */
  backgroundRun(id: string, profile: string, action: BackgroundAction): Promise<BackgroundOutcome>
  /** memo's `models local-only show` (`localOnly` in the catalog): the switch, and where each feature sends data now. */
  localOnlyStatus(): Promise<LocalOnly>
  /**
   * The owner moved the switch in Settings (`set on|off --from-app`); memo answers the whole new state. memo's refusals
   * come back as `local-only.owner-only` or `local-only.refused`.
   */
  localOnlySet(on: boolean): Promise<LocalOnlyStatus>
  /** memo's `models picture-reading show` (`pictureReading` in the catalog): never, or on request with which agent. */
  pictureReadingStatus(): Promise<PictureReading>
  /**
   * The owner chose in Settings (`set never|request --agent --model --from-app`); memo answers the whole new setting.
   * memo's refusals come back as `picture-reading.owner-only` or `picture-reading.agent-missing`.
   */
  pictureReadingSet(
    mode: PictureReadingSetting["mode"],
    agent: PictureAgent | null,
    model: string | null,
  ): Promise<PictureReadingSetting>
  /**
   * The owner pressed "Read the picture": the messenger's `images read <ref> --attachment n` (`imagesRead` in the
   * catalog). Its refusals come back as `picture-reading.off`, `picture-reading.unavailable:claude|codex`, …
   */
  pictureRead(ref: string, attachment: number): Promise<PictureRead>
  /** The saved copy of a message's file, by the path memo names for it now, in the owner's own program. */
  attachmentOpen(ref: string, attachment: number): Promise<void>
  /** wcat's `models speech show`: the one transcription engine every tool uses; `old` when wcat does not list it. */
  speechStatus(): Promise<Speech>
  /**
   * The owner chose in Settings (`models speech set … --from-app`); wcat answers the whole new setting. Refusals the
   * page words come back as their reason: `ai.owner-only`, `model.address-refused`, `ai.setting-invalid`,
   * `local-only.refused`; any other as wcat's message.
   */
  speechSet(choice: SpeechChoice): Promise<SpeechSetting>
  speechUnset(): Promise<SpeechSetting>
  /** `models ai keys set <origin>` with the key on stdin; a refusal is only ever a reason, never wcat's words. */
  speechKeySet(origin: string, key: string): Promise<SpeechKey>
  speechKeyRemove(origin: string): Promise<SpeechKeyRemoved>
  /** wcat's `recordings status`, or `old` when wcat does not list `recordings rules`. */
  recordingsStatus(): Promise<RecordingsState>
  /** `recordings start|stop`: processing in the background every 15 minutes; answers the whole status. */
  recordingsSwitch(on: boolean): Promise<Runner>
  /** `recordings list --limit --page`, newest first; `hasMore` is wcat's own. */
  recordingsList(page: number, limit: number): Promise<RecordingRuns>
  /** One recording's run log: per rule each step and delivery with its state and failure. */
  recordingsShow(ref: string): Promise<RecordingShown>
  /** `recordings retry <ref> [place]`: failed writes again, as a new attempt. */
  recordingsRetry(ref: string, place: string | null): Promise<unknown>
  /** `recordings confirm|reject <id>` on a proposal of a rule that asks first; `text` sends the owner's edit instead. */
  recordingsDecide(id: number, send: boolean, text: string | null): Promise<Decided>
  recordingRules(): Promise<Rule[]>
  recordingRuleShow(name: string): Promise<RuleShown>
  /** `rules create` (no `original`) or `rules update <original>`, the whole rule on stdin; wcat checks it first. */
  recordingRuleSave(original: string | null, name: string, body: RuleBody, enabled: boolean): Promise<RuleSaved>
  recordingRuleEnable(name: string, enabled: boolean): Promise<RuleSaved>
  recordingRuleDelete(name: string): Promise<unknown>
  /** `rules test`: saves and sends nothing; `draft` (one recording only) asks the model, after the owner agreed. */
  recordingRuleTest(name: string, meeting: string | null, draft: boolean): Promise<RuleTest>
  /** The prompts recording rules use: `templates list channel:ai`. */
  recordingPrompts(): Promise<Prompt[]>
  recordingPromptShow(name: string): Promise<PromptShown>
  recordingPromptSave(name: string, text: string, create: boolean): Promise<PromptSaved>
  /** memo's mail agent schedule (`mailAgent` in the catalog): on or off, its last run and the day's spend. */
  mailAgentStatus(id: string): Promise<MailAgent>
  /** memo's own `schedule agent` at `every` (the catalog's default when left out) or `schedule remove`; rejects
   * with memo's words, masked. On again with another interval replaces the schedule. `agent` is the owner's pick for
   * this job; without it the agent for background jobs runs it. */
  mailAgentSet(id: string, on: boolean, every?: string, agent?: string): Promise<MailAgent>
  /** Every agent found: whether it can run background jobs, the owner's pick and the one a job starts. */
  backgroundAgents(): Promise<BackgroundAgents>
  backgroundAgentChoose(id: string): Promise<BackgroundAgents>
  /** The owner confirmed the warning of an agent memo cannot limit; asked once per agent, and chooses nothing. */
  backgroundAgentAcknowledge(id: string): Promise<BackgroundAgents>
  /** How many proposals wait for the owner's decision, from memo's `review status`; null when memo does not say. */
  mailAgentWaiting(id: string): Promise<number | null>
  /** memo's `models consents show` (`enrichment` in the catalog): whether a hosted model rewrites records for search. */
  enrichmentStatus(id: string): Promise<Enrichment>
  /**
   * What turning it on with one of memo's offers, or a model at an address, sends and costs (`consents set` without
   * `--yes`); changes nothing. memo's refusal of the address comes back as `model.address-refused` or `local-only.refused`.
   */
  enrichmentPreview(id: string, choice: EnrichmentChoice): Promise<EnrichmentStatus>
  /** Turns it on with that choice; only after the owner agreed in the consent step. Rust refuses a pair memo does not offer. */
  enrichmentOn(id: string, choice: EnrichmentChoice): Promise<EnrichmentStatus>
  /**
   * memo's `models keys set`: Rust hands the key to memo on stdin, and memo keeps it in the system keyring (a private file
   * when none answers). The app never stores it; the answer says only whether a key is found and where.
   */
  enrichmentKeySet(id: string, provider: string, key: string): Promise<EnrichmentStatus>
  /** memo's `models keys remove`; a key in an environment variable stays. */
  enrichmentKeyRemove(id: string, provider: string): Promise<EnrichmentStatus>
  /** Turns it off; memo deletes what the model wrote. */
  enrichmentOff(id: string): Promise<EnrichmentStatus>
  /**
   * memo's `models search-consents show` (`searchHarder` in the catalog): whether a hosted model may reorder a search's
   * first hits. `old` below the catalog's `minVersion`, and always while it is null (no such memo released yet).
   */
  searchHarderStatus(id: string): Promise<SearchHarder>
  /** What allowing it with this choice sends and where (`set` without `--yes`); changes nothing. A null model is memo's default. */
  searchHarderPreview(id: string, choice: HarderChoice): Promise<HarderStatus>
  /** Allows it; only after the owner agreed in the consent step. Rust checks the provider, model and address. */
  searchHarderOn(id: string, choice: HarderChoice): Promise<HarderStatus>
  /** memo's `search-consents revoke`: nothing is sent again until the owner allows it again. */
  searchHarderOff(id: string): Promise<HarderStatus>
  /** One search the owner asked to search harder: its question and first hits go to the model he allowed. */
  searchHarderRun(id: string, query: string, limit: number): Promise<HarderAnswer>
  /** memo's first run (`notesSetup` in the catalog): its notes folders on this computer and the search model. */
  notesSetupStatus(id: string): Promise<NotesSetup>
  /** The system's own folder window; the chosen path, or null when the owner closes it. */
  notesPickFolder(): Promise<string | null>
  /**
   * memo's `folders add` for a path the window or Obsidian's list returned; Rust checks it first. Without `plain`, a
   * folder that is no vault but holds vaults is not added and its vaults come back. Failures are a closed problem.
   */
  notesFolderAdd(id: string, path: string, plain: boolean): Promise<NotesFolderAdded>
  /** memo's `folders remove`; with `deleteNotes` also that folder's notes in memo's store (never files on disk). */
  notesFolderRemove(id: string, folder: string, deleteNotes: boolean): Promise<NotesFolderRemoved>
  /** memo's `sync --only notes`; the same events as `syncRun`, stopped with `syncStop(id, null)`. */
  notesSync(id: string, onEvent: (e: SyncEvent) => void): Promise<void>
  /** Downloads the catalog's search model; a memo that prints no progress lines sends only the end. */
  notesModelDownload(id: string, model: string, onEvent: (e: NotesModelEvent) => void): Promise<void>
  /** memo's `models set` for a downloaded model the card shows; what memo will embed again, or a closed problem. */
  notesModelUse(id: string, model: string): Promise<NotesModelUsed>
  notesModelStop(id: string): Promise<void>
  /** What a bug report carries about this computer, masked, including recent failed runs (private). */
  reportContext(): Promise<ReportContext>
  sendReport(draft: ReportDraft, context: ReportContext): Promise<ReportSent>
  /** News from WireCat for this version and OS. The request carries nothing about the owner; rejects when offline. */
  notifications(): Promise<Notification[]>
  /** The bell's unread count on the app icon in the dock; 0 takes the badge away. Nothing on Windows. */
  dockBadge(count: number): Promise<void>
  /** `query` is the CLI's own filter (exact `field:value` terms); `page` starts at 1. */
  listRuns(id: string, query: string | null, limit: number, page: number): Promise<RunsPage>
  showRun(id: string, run: string): Promise<RunDetail>
  /**
   * The tool's own search of what it stored on this computer, for the profile the owner chose (null for a tool
   * without profiles). Never asks the provider. A query the tool refuses is an answer, not a rejection.
   */
  searchStore(id: string, profile: string | null, query: string, limit: number, page: number): Promise<SearchAnswer>
  /**
   * memo's `search all`: every kind of every source at once, best first, for the quick search window. `typing` adds
   * the catalog's typing flag (`quickSearch.typing`, none yet) for the answers while the owner types.
   */
  quickSearch(query: string, limit: number, typing: boolean): Promise<SearchAnswer>
  /** memo's `search people` from one character: the people group of the quick search window. */
  quickPeople(query: string, limit: number): Promise<SearchAnswer>
  /** Called each time the system-wide shortcut (or a launch with `--quick-search`) asks for the quick search. */
  listenQuickSearch(onOpen: () => void): Promise<void>
  /** Replaces the app's system-wide shortcut, such as `CommandOrControl+Alt+Shift+Space`; null turns it off. */
  globalShortcutSet(shortcut: string | null): Promise<ShortcutAnswer>
  /**
   * A messenger's own count of what it stored for one profile in the period, by day, hour, sender (`me` is the owner)
   * or chat, of all messages or one kind. Local store only. Names are the owner's own data: shown on the page, never logged or reported.
   */
  messageStats(id: string, profile: string, ask: Ask, timezone: string): Promise<MessageCounts>
  /** One of the tool's own aggregates for the period (`aggregates` in the catalog); `old` until the tool has it. */
  analyticsAggregate(
    id: string,
    which: Which,
    profile: string | null,
    period: Period,
    timezone: string,
    /** Calendar days in place of the period, for a count with a date field. */
    range?: { from: string; to: string },
  ): Promise<Aggregate>
  /** What no tool counts yet: always null in the real app, sample data in the browser build. */
  analyticsPreview(period: Period): Promise<AnalyticsPreview | null>
  /** The values one of the tool's own read-only lists names (`search.values` in the catalog), such as chat titles. */
  searchValues(id: string, profile: string | null, source: string): Promise<ValueItem[]>
  /** What surrounds one hit in the local store (`search.context` in the catalog), by the ref the hit carries. */
  searchContext(id: string, profile: string | null, reference: string): Promise<SearchContext>
  /**
   * The owner's words as the tool's query, written by the agent or key the owner set up; never run by itself. Only
   * the browser build has it so far: the tool command it needs is planned, not built.
   */
  searchDraft(id: string, request: string): Promise<QueryDraft>
  /** `profile: null` is the defaults every profile gets, or the one file a tool without per-profile settings keeps. */
  settingsShow(id: string, profile: string | null): Promise<Settings>
  /** `defaults` changes what every profile gets instead of one profile. Rejects with the tool's own message. */
  settingsSet(id: string, profile: string | null, defaults: boolean, setting: string, value: string): Promise<void>
  settingsUnset(id: string, profile: string | null, defaults: boolean, setting: string): Promise<void>
  /** Levels the owner set, plus per-command access when the tool reports it. Saved with `settingsSet`. */
  permissionsShow(id: string, profile: string | null): Promise<Permissions>
  /** The tool's "Allow changes" switch and the one for every tool, each null when the installed version has none. */
  writesShow(id: string): Promise<Writes>
  /** `all` changes the switch for every WireCat tool through this tool. Rejects with the tool's own message. */
  writesSet(id: string, all: boolean, on: boolean): Promise<void>
  /** Null when this is the newest release. */
  checkUpdate(): Promise<AppUpdate | null>
  /** Downloads and installs the update `checkUpdate` found; the app keeps running until `restart`. */
  installUpdate(onProgress: (p: UpdateProgress) => void): Promise<void>
  /** A .deb or .rpm copy: downloads that version's package, signature checked, into Downloads and opens it. */
  downloadPackageUpdate(version: string, onProgress: (p: UpdateProgress) => void): Promise<PackageOutcome>
  /** An `apt` copy: PackageKit installs that version from the repository; the app keeps running until `restart`. */
  installAptUpdate(version: string, onProgress: (p: AptProgress) => void): Promise<void>
  /** Opens the user's terminal with the install command for the package just saved; they type their password there. */
  openPackageTerminal(): Promise<TerminalRun>
  restart(): Promise<void>
  /**
   * wirecat:// links the system hands the app, the one that started it first; `null` for a link Rust refused, whose
   * text never reaches the interface. One listener for the app's life.
   */
  listenLinks(onLink: (target: DeepLinkTarget | null) => void): Promise<void>
  /** A digest's runs, one per day, newest first, from the files its schedule keeps; no name is the morning digest. */
  digestList(digest?: string): Promise<DigestDay[]>
  digestShow(date: string, digest?: string): Promise<Digest>
  /** A system notification for a new digest; on Linux a click opens that day (`digest/<date>`). */
  digestNotify(date: string, title: string, body: string, open: string): Promise<void>
  /** The tools' notifications (wcat's `notifications list read:false`), or `old` below the wcat that has them. */
  toolNotificationsUnread(limit: number): Promise<Unread>
  /** `notifications list`, newest first, read ones too; `cursor` is the page before's `nextCursor`. */
  toolNotificationsList(cursor: string | null, limit: number): Promise<NotificationPage>
  /** `notifications mark-read <ids…|all> --from-app`: only from the owner's click; `null` marks them all. */
  toolNotificationsMarkRead(ids: number[] | null): Promise<unknown>
  /** `notifications retry <id> --from-app`: sent again on the routes where it failed. */
  toolNotificationsRetry(id: number): Promise<unknown>
  /** This computer's notice for a notification kept for WireCat Desktop; `onClick` gets its id when it is clicked. */
  toolNotificationNotify(
    id: number,
    title: string,
    body: string,
    open: string,
    onClick: (id: number) => void,
  ): Promise<void>
  toolNotificationRules(): Promise<NotificationRule[]>
  toolNotificationRuleShow(name: string): Promise<NotificationRule>
  /** `rules create` when `create`, else `rules update`, the rule on stdin and its state as `--status`. */
  toolNotificationRuleSave(
    name: string,
    body: NotificationRuleBody,
    create: boolean,
    enabled: boolean,
  ): Promise<NotificationRule>
  toolNotificationRuleEnable(name: string, enabled: boolean): Promise<NotificationRule>
  toolNotificationRuleDelete(name: string): Promise<RuleDeleted>
  /** `rules test`: which of the newest stored events the saved rule would tell about; sends and saves nothing. */
  toolNotificationRuleTest(name: string): Promise<NotificationRuleTest>
  /**
   * memo's `digest list`, every digest by name, and its other schedules, read only. A memo without `digest list`
   * answers with its morning digest as the one row (`named: false`).
   */
  digestBook(): Promise<DigestBook>
  /** memo's `digest add` (`create`) or `digest edit`; rejects with memo's words, or before memo for a bad value. */
  digestSave(spec: DigestSpec, create: boolean): Promise<DigestBook>
  /** memo's `digest run`: one paid run now, sent as `to` says; answers once it ends. */
  digestRun(digest: string, to: SendTo): Promise<DigestBook>
  /** memo's `digest pause|resume`; every setting stays. */
  digestSetScheduled(digest: string, on: boolean): Promise<DigestBook>
  /** memo's `digest remove`: the settings and schedule go, the past days stay. */
  digestRemove(digest: string): Promise<DigestBook>
  /** The bots, own Telegram users and mailboxes a route can name, from `tg` and `mail`; none for a missing tool. */
  digestRouteChoices(): Promise<RouteChoices>
  /** memo's `digest backfill`: without `yes` the price only, with it the days built (never delivered). */
  digestBackfill(from: string, to: string, yes: boolean, digest?: string): Promise<Backfill>
  /** memo's `digest brief show`: the owner's own words on what the digest collects. */
  digestBrief(digest?: string): Promise<Brief>
  /** memo's `digest brief edit --file -`, the text on stdin; rejects with memo's words (too long, not the owner). */
  digestBriefSave(body: string, digest?: string): Promise<Brief>
  /** memo's `digest brief edit --undo`: the body the last change replaced comes back. */
  digestBriefUndo(digest?: string): Promise<Brief>
  /** memo's `digest brief reset`: the digest follows its skill alone; undo brings the brief back. */
  digestBriefReset(digest?: string): Promise<Brief>
  /** memo's `templates show report/<digest>` for one channel and language. */
  digestTemplate(channel: TemplateChannel, locale: TemplateLocale, digest?: string): Promise<DigestTemplate>
  /** memo's `templates edit`, the body on stdin; memo checks it first and rejects with why. */
  digestTemplateSave(
    channel: TemplateChannel,
    locale: TemplateLocale,
    body: string,
    digest?: string,
  ): Promise<DigestTemplate>
  digestTemplateUndo(channel: TemplateChannel, locale: TemplateLocale, digest?: string): Promise<DigestTemplate>
  /** memo's `templates reset`: the shipped template applies again; undo brings the owner's back. */
  digestTemplateReset(channel: TemplateChannel, locale: TemplateLocale, digest?: string): Promise<DigestTemplate>
  /** memo's `templates preview`: what would be sent with `draft`, or with the template that applies when null. */
  digestTemplatePreview(
    channel: TemplateChannel,
    locale: TemplateLocale,
    draft: string | null,
    digest?: string,
  ): Promise<TemplatePreview>
  openUrl(url: string): Promise<void>
  window(action: WindowAction): Promise<void>
}

/** What the last sync applied (`item.scope` of a CRM sync, cli-core #2695); a CRM that cannot limit reports `all`. */
export type CrmAppliedScope = { mode: "mine"; also: string[] } | { mode: "all" }

/** `scope` is the setting `crm.<provider>:<account>.scope`: what the next sync copies, not what the board shows. */
export type CrmScope =
  | { kind: "settable"; scope: "mine" | "all"; applied: CrmAppliedScope | null }
  | {
      kind: "unavailable"
      scope: "mine" | "all" | null
      applied: null
      /** No CLI here writes this CRM or has the setting yet, it is not installed, too old, or no profile is chosen. */
      why: "crmCli" | "crmCliMissing" | "crmCliOld" | "profile"
    }
