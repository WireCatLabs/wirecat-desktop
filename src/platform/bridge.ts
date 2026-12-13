import { Channel, type InvokeArgs, invoke as tauriInvoke } from "@tauri-apps/api/core"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { relaunch } from "@tauri-apps/plugin-process"
import { check, type Update } from "@tauri-apps/plugin-updater"
import * as v from "valibot"
import { DamageReportSchema } from "@/domain/store-damage"
import { errorText } from "@/shared/errors"
import {
  AgentRunSchema,
  AgentsSchema,
  ChatsSchema,
  ClaimsSchema,
  PathFixSchema,
  RegistrationsSchema,
  ShellChoicesSchema,
  SkillReportSchema,
  SkillTextSchema,
  SkillWrittenSchema,
  TerminalReachSchema,
  TerminalRunSchema,
} from "./agents-schemas"
import {
  AiCheckedSchema,
  AiModelListSchema,
  AiModelSchema,
  AiOffSchema,
  LocalOnlySchema,
  LocalOnlyStatusSchema,
  PictureReadingSchema,
  PictureReadingSettingSchema,
  PictureReadSchema,
} from "./ai-model-schemas"
import { AggregateSchema, MessageCountsSchema } from "./analytics-schemas"
import { StoreCheckSchema, StoreCompatSchema, StoreInfoSchema, TableListSchema } from "./archive-schemas"
import { BackgroundAgentsSchema } from "./background-agent-schemas"
import type { BackupEvent } from "./backup-schemas"
import type { NotesModelEvent } from "./bindings"
import { boxPlatform } from "./box"
import { commandError } from "./command-error"
import { DigestDaySchema, DigestSchema } from "./digest-schemas"
import { GroupsReadSchema } from "./groups-schemas"
import { OpenedSchema } from "./link-schemas"
import {
  AddedSourceSchema,
  FilePreviewSchema,
  LinkPreviewSchema,
  MentionsSchema,
  ReaderSchema,
  StoredSourceSchema,
  SuggestedSchema,
} from "./memory-add-schemas"
import {
  ForgotSchema,
  MemoryEntrySchema,
  MemoryReadSchema,
  MemorySourceSchema,
  RelationDecidedSchema,
  RelationEditedSchema,
  RoleSchema,
  SourceContextSchema,
  SourceReviewSchema,
} from "./memory-schemas"
import { NotificationsSchema } from "./notifications-schemas"
import {
  DoubtsSchema,
  KindCountsSchema,
  MergedSchema,
  PeoplePageSchema,
  PeopleReadSchema,
  PersonDetailSchema,
  ResolvedSchema,
  SimilarSchema,
  TestPeopleSchema,
  UnlinkedSchema,
} from "./people-schemas"
import { PermissionsSchema } from "./permissions-schemas"
import { OrganizationCardSchema, PersonProfileSchema } from "./person-profile-schemas"
import { ShortcutAnswerSchema } from "./quick-search-schemas"
import {
  DecidedSchema,
  PromptSavedSchema,
  PromptShownSchema,
  PromptsSchema,
  RecordingRunsSchema,
  RecordingShownSchema,
  RecordingsSchema,
  RetriedSchema,
  RuleSavedSchema,
  RuleShownSchema,
  RulesSchema,
  RuleTestSchema,
  RunnerSchema,
  SpeechKeyRemovedSchema,
  SpeechKeySchema,
  SpeechSchema,
  SpeechSettingSchema,
} from "./recordings-schemas"
import { ImportOutcomeSchema, RecordTypesSchema } from "./records-schemas"
import { ReportContextSchema, ReportSentSchema } from "./report-schemas"
import { RunDetailSchema, RunsPageSchema } from "./runs-schemas"
import type { InstallEvent, NodeEvent } from "./schemas"
import {
  HarderAnswerSchema,
  QueryDraftSchema,
  SearchAnswerSchema,
  SearchContextSchema,
  ValueItemSchema,
} from "./search-schemas"
import { SettingsSchema } from "./settings-schemas"
import { type SignInEvent, SignInEventSchema } from "./signin-schemas"
import type { SyncEvent } from "./sync-schemas"
import {
  FunnelHelperStatusSchema,
  FunnelStateSchema,
  PageEventSchema,
  TailscaleDownloadSchema,
  TailscaleStatusSchema,
} from "./tailscale-schemas"
import {
  ChatTasksSchema,
  PersonSchema,
  ProjectSchema,
  TaskCommentSchema,
  TaskCountsSchema,
  TaskEventSchema,
  TaskReadSchema,
  TaskSchema,
  TaskWriteSchema,
} from "./task-schemas"
import {
  MarkedSchema,
  NotificationPageSchema,
  RetriedSchema as NotificationRetriedSchema,
  NotificationRuleSchema,
  NotificationRulesSchema,
  RuleTestSchema as NotificationRuleTestSchema,
  RuleDeletedSchema,
  UnreadSchema,
} from "./tool-notifications-schemas"
import type { Platform } from "./types"
import { plainNotes } from "./update-notes"
import type { AptProgress, UpdateKind, UpdateProgress } from "./update-schemas"

/** A page event that does not parse is dropped: the browser has the page open anyway. */
function pages(onPage: (url: string) => void) {
  const channel = new Channel<unknown>()
  channel.onmessage = (raw) => {
    const parsed = v.safeParse(PageEventSchema, raw)
    if (parsed.success) onPage(parsed.output.url)
  }
  return channel
}

/** An event that does not parse is never thrown: the error would carry the code into the window's error list. */
function signInChannel(onEvent: (e: SignInEvent) => void) {
  const channel = new Channel<unknown>()
  channel.onmessage = (raw) => {
    const parsed = v.safeParse(SignInEventSchema, raw)
    onEvent(
      parsed.success
        ? parsed.output
        : { event: "failed", message: "The app could not read the sign-in's last step.", code: null },
    )
  }
  return channel
}

async function invoke<T>(cmd: string, args?: InvokeArgs): Promise<T> {
  try {
    return await tauriInvoke<T>(cmd, args)
  } catch (e) {
    throw commandError(e)
  }
}

const call = async <S extends v.GenericSchema>(schema: S, cmd: string, args?: Record<string, unknown>) =>
  v.parse(schema, await invoke(cmd, args))

function events(onEvent: (e: InstallEvent) => void) {
  const channel = new Channel<InstallEvent>()
  channel.onmessage = onEvent
  return channel
}

/** The update the last check found; installing needs the plugin's own object, not the copy the interface holds. */
let found: Update | null = null

function detectOs(): Platform["os"] {
  const ua = navigator.userAgent.toLowerCase()
  if (ua.includes("mac")) return "macos"
  if (ua.includes("win")) return "windows"
  return "linux"
}

function createTauri(): Platform {
  return {
    kind: "tauri",
    os: detectOs(),
    readiness: () => invoke("readiness"),
    sandbox: () => invoke("sandbox"),
    extraTools: () => invoke("extra_tools"),
    describedTools: () => invoke("described_tools"),
    communityStatus: () => invoke("community_status"),
    setCommunityShown: (show) => invoke("set_community_shown", { show }),
    ownToolsStatus: () => invoke("own_tools_status"),
    setOwnToolsAllowed: (allow) => invoke("set_own_tools_allowed", { allow }),
    ownToolDiscover: (pkg, desktop) => invoke("own_tool_discover", { package: pkg, desktop }),
    ownToolRisks: (token) => invoke("own_tool_risks", { token }),
    ownToolAdd: (token, onEvent) => invoke("own_tool_add", { token, onEvent: events(onEvent) }),
    ownToolUninstall: (token, onEvent) => invoke("own_tool_uninstall", { token, onEvent: events(onEvent) }),
    ownToolRemove: (id) => invoke("own_tool_remove", { id }),
    nodeOffer: () => invoke("node_offer"),
    setupNode: (onEvent) => {
      const channel = new Channel<NodeEvent>()
      channel.onmessage = onEvent
      return invoke("setup_node", { onEvent: channel })
    },
    cancelNodeSetup: () => invoke("cancel_node_setup"),
    removeNode: () => invoke("remove_node"),
    nodePath: () => invoke("node_path"),
    setNodePath: (add) => invoke("set_node_path", { add }),
    detectTools: (fresh = false) => invoke("detect_tools", { fresh }),
    latestVersions: (fresh = false) => invoke("latest_versions", { fresh }),
    deprecatedTools: () => invoke("deprecated_tools"),
    listProfiles: (id) => invoke("list_profiles", { id }),
    diagnose: (id, profile) => invoke("diagnose", { id, profile }),
    remoteInvoke: (host, cmd, args, onEvent) => {
      const channel = new Channel<unknown>()
      channel.onmessage = onEvent
      return invoke("remote_invoke", { host, cmd, args, onEvent: channel })
    },
    install: (id, onEvent) => invoke("install_tool", { id, onEvent: events(onEvent) }),
    uninstall: (id, onEvent) => invoke("uninstall_tool", { id, onEvent: events(onEvent) }),
    removeCopy: (id, path) => invoke("remove_copy", { id, path }),
    storage: () => invoke("storage_report"),
    clearStorage: (id) => invoke("clear_storage", { id }),
    openFolder: (id, kind, entry) => invoke("open_folder", { id, kind, entry: entry ?? null }),
    configRepair: (id, profile) => invoke("config_repair", { id, profile }),
    accountSignOut: (id, profile) => invoke("account_sign_out", { id, profile }),
    accountRemoveSupported: (id) => invoke("account_remove_supported", { id }),
    toolNetwork: (id) => invoke("tool_network", { id }),
    accountRemovePlan: (id, profile, deleteData) => invoke("account_remove_plan", { id, profile, deleteData }),
    accountRemove: (id, profile, deleteData) => invoke("account_remove", { id, profile, deleteData }),
    accountRenameSupported: (id) => invoke("account_rename_supported", { id }),
    accountRename: (id, profile, newName) => invoke("account_rename", { id, profile, newName }),
    storeInfo: () => call(StoreInfoSchema, "store_info"),
    storeCompat: () => call(StoreCompatSchema, "store_compat"),
    storePreflight: (id) => invoke("store_preflight", { id }),
    storeTables: (sizes) => call(TableListSchema, "store_tables", { sizes }),
    storeCheck: () => call(StoreCheckSchema, "store_check"),
    storeRecover: (id) => call(v.nullable(DamageReportSchema), "store_recover", { id }),
    storeRecoverStep: (id, index) => invoke("store_recover_step", { id, index }),
    storeBackup: (onEvent, password) => {
      const channel = new Channel<BackupEvent>()
      channel.onmessage = onEvent
      return invoke("store_backup", { password: password ?? null, onEvent: channel })
    },
    cancelStoreBackup: () => invoke("cancel_store_backup"),
    listBackups: () => invoke("list_backups"),
    openBackups: (name) => invoke("open_backups", { name }),
    storeResetPreview: () => invoke("store_reset_preview"),
    storeReset: () => invoke("store_reset"),
    detectAgents: () => call(AgentsSchema, "detect_agents"),
    skillStatus: (id) => call(SkillReportSchema, "skill_status", { id }),
    skillInstall: (id, target) => call(SkillWrittenSchema, "skill_install", { id, target }),
    skillShow: (id) => call(SkillTextSchema, "skill_show", { id }),
    terminalReach: (agent) => call(TerminalReachSchema, "terminal_reach", agent ? { agent } : {}),
    fixTerminalPath: (ids) => call(PathFixSchema, "fix_terminal_path", { ids }),
    terminalShells: () => call(ShellChoicesSchema, "terminal_shells"),
    useTerminalShell: (shell, ids) => call(PathFixSchema, "use_terminal_shell", { shell, ids }),
    runAgent: (agent, prompt) => call(AgentRunSchema, "run_agent", { agent, prompt }),
    agentChats: (agent) => call(ChatsSchema, "agent_chats", { agent }),
    mcpRegistrations: (agent) => call(RegistrationsSchema, "mcp_registrations", { agent }),
    mcpRemove: (id, profile, agent) => invoke("mcp_remove", { id, profile, agent }),
    mcpServerStatus: (id) => invoke("mcp_server_status", { id }),
    mcpServerStart: (id, port, url) => invoke("mcp_server_start", { id, port, url }),
    mcpServerStop: (id) => invoke("mcp_server_stop", { id }),
    mcpServerRevoke: (id) => invoke("mcp_server_revoke", { id }),
    mcpServerConfig: (id) => call(v.string(), "mcp_server_config", { id }),
    mcpServerOAuth: (id) => invoke("mcp_server_oauth", { id }),
    mcpServerPublic: (id) => invoke("mcp_server_public", { id }),
    tailscaleStatus: () => call(TailscaleStatusSchema, "tailscale_status"),
    tailscaleDownload: (kind) => call(TailscaleDownloadSchema, "tailscale_download", { kind }),
    tailscaleTerminal: (what) => call(TerminalRunSchema, "tailscale_terminal", { what }),
    tailscaleLogin: (onPage) => invoke("tailscale_login", { onEvent: pages(onPage) }),
    tailscaleStop: () => invoke("tailscale_stop"),
    tailscaleFunnelOpen: (id, port, onPage) =>
      call(v.string(), "tailscale_funnel_open", { id, port, onEvent: pages(onPage) }),
    tailscaleFunnelClose: (id) => invoke("tailscale_funnel_close", { id }),
    tailscaleFunnels: () => call(v.array(FunnelStateSchema), "tailscale_funnels"),
    funnelHelperStatus: () => call(FunnelHelperStatusSchema, "funnel_helper_status"),
    funnelHelperStart: (onPage) => call(FunnelHelperStatusSchema, "funnel_helper_start", { onEvent: pages(onPage) }),
    funnelHelperOpen: (id, port) => call(v.string(), "funnel_helper_open", { id, port }),
    cloudflareStatus: () => invoke("cloudflare_status"),
    cloudflareInstall: () => call(v.string(), "cloudflare_install"),
    cloudflareLogin: (onPage) => invoke("cloudflare_login", { onEvent: pages(onPage) }),
    cloudflareStop: () => invoke("cloudflare_stop"),
    cloudflareCreate: (hostname) => call(v.string(), "cloudflare_create", { hostname }),
    cloudflareTunnelOpen: (id, port) => call(v.string(), "cloudflare_tunnel_open", { id, port }),
    cloudflareTunnelClose: (id) => invoke("cloudflare_tunnel_close", { id }),
    cloudflareRoutes: () => invoke("cloudflare_routes"),
    groupsRead: () => call(GroupsReadSchema, "groups_read"),
    groupsAdd: (group, source) => call(GroupsReadSchema, "groups_add", { group, source }),
    groupsRemove: (group, source) => call(GroupsReadSchema, "groups_remove", { group, source }),
    groupsMove: (source, from, to) => call(GroupsReadSchema, "groups_move", { source, from, to }),
    groupsScope: (source, scope) => call(GroupsReadSchema, "groups_scope", { source, scope }),
    memoryRead: (page = 1) => call(MemoryReadSchema, "memory_read", { page }),
    memorySources: (ref) => call(v.array(MemorySourceSchema), "memory_sources", { reference: ref }),
    memoryConfirm: (ref, accept) =>
      call(MemoryEntrySchema, "memory_confirm", { reference: ref, accept: accept ?? null }),
    memoryFindingEdit: (ref, finding, fingerprint, changes) =>
      call(MemoryEntrySchema, "memory_finding_edit", { reference: ref, finding, fingerprint, changes }),
    memoryDiscard: (ref) => call(MemoryEntrySchema, "memory_discard", { reference: ref }),
    memorySourceContext: (ref) => call(SourceContextSchema, "memory_source_context", { reference: ref }),
    conversationRead: (place, ask) => invoke("conversation_read", { place, ask }),
    memoryOpenSource: (ref) => invoke("memory_open_source", { reference: ref }),
    memoryCorrect: (ref, text, change) =>
      call(MemoryEntrySchema, "memory_correct", { reference: ref, text, change: change ?? null }),
    memoryRelationEdit: (ref, role) => call(RelationEditedSchema, "memory_relation_edit", { reference: ref, role }),
    memoryRelationRemove: (ref) => invoke("memory_relation_remove", { reference: ref }),
    memoryRoleAdd: (list, id, label) => call(v.array(RoleSchema), "memory_role_add", { list, id, label }),
    memoryRelationsDecide: (refs, approve) =>
      call(v.array(RelationDecidedSchema), "memory_relations_decide", { references: refs, approve }),
    memoryFilePreview: () => call(v.nullable(FilePreviewSchema), "memory_file_preview"),
    memoryLinkPreview: (url) => call(v.nullable(LinkPreviewSchema), "memory_link_preview", { url }),
    memoryForget: (ref) => call(ForgotSchema, "memory_forget", { reference: ref }),
    clientsRead: (kind) => invoke("clients_read", { kind }),
    clientsMove: (kind, ref, stage, via) => invoke("clients_move", { kind, reference: ref, stage, via }),
    clientsCalls: (kind, ref, via) => invoke("clients_calls", { kind, reference: ref, via }),
    callOpen: (tool, profile, meeting, transcript) => invoke("call_open", { tool, profile, meeting, transcript }),
    clientsScope: (account, profile) => invoke("clients_scope", { account, profile }),
    clientsScopeSet: (account, profile, scope) => invoke("clients_scope_set", { account, profile, scope }),
    clientsMapSet: (stage, base) => invoke("clients_map_set", { stage, base }),
    clientsMapConfirm: (kind, pipeline) => invoke("clients_map_confirm", { kind, pipeline }),
    clientsMapSuggest: (kind) => invoke("clients_map_suggest", { kind }),
    clientsBaseEdit: (kind, edit) => invoke("clients_base_edit", { kind, edit }),
    documentsRead: () => invoke("documents_read"),
    documentsList: (query, page, limit) => invoke("documents_list", { query, page, limit }),
    documentsShow: (ref, cursor) => invoke("documents_show", { reference: ref, cursor }),
    documentsReveal: (ref) => invoke("documents_reveal", { reference: ref }),
    meetingsList: (query, window, page, limit) =>
      invoke("meetings_list", { query, from: window?.from ?? null, to: window?.to ?? null, page, limit }),
    meetingsShow: (ref, cursor) => invoke("meetings_show", { reference: ref, cursor }),
    meetingFind: (provider, profile, meeting) => invoke("meeting_find", { provider, profile, meeting }),
    meetingRecordingRead: (provider, profile, meeting) =>
      invoke("meeting_recording_read", { provider, profile, meeting }),
    meetingRecordingOpen: (provider, profile, meeting) =>
      invoke("meeting_recording_open", { provider, profile, meeting }),
    peopleRead: (kind) => call(PeopleReadSchema, "people_read", { kind: kind ?? null }),
    peopleKinds: () => call(KindCountsSchema, "people_kinds"),
    peoplePage: ({ kind, page, size, query, sort }) =>
      call(PeoplePageSchema, "people_page", { kind, page, size, query, sort }),
    senderBotsPage: ({ page, size, query }) => call(PeoplePageSchema, "sender_bots_page", { page, size, query }),
    senderBotShow: (ref) => invoke("sender_bot_show", { reference: ref }),
    peopleShow: (ref) => call(PersonDetailSchema, "people_show", { reference: ref }),
    peopleDecide: (ref, id, answer, reason) =>
      call(PersonDetailSchema, "people_decide", { reference: ref, id, answer, reason: reason ?? null }),
    peopleResolve: (ref, id, to) =>
      call(ResolvedSchema, "people_resolve", {
        reference: ref,
        id,
        organization: to.organization ?? null,
        name: to.name ?? null,
        mailbox: to.mailbox ?? null,
      }),
    peopleOneCompany: (id, to) =>
      call(ResolvedSchema, "people_one_company", {
        id,
        organization: to.organization ?? null,
        name: to.name ?? null,
      }),
    peopleSplitDecide: (ref, id, answer, reason) =>
      call(PersonDetailSchema, "people_split_decide", { reference: ref, id, answer, reason: reason ?? null }),
    peopleDoubts: (page, size) => call(DoubtsSchema, "people_doubts", { page, size }),
    peopleKeep: async (reference) => {
      await invoke("people_keep", { reference })
    },
    peopleTestData: async (reference) => {
      await invoke("people_test_data", { reference })
    },
    peopleTestPeople: () => call(TestPeopleSchema, "people_test_people"),
    peopleContact: async (reference, organization) => {
      await invoke("people_contact", { reference, organization })
    },
    peopleMerge: (refs) => call(MergedSchema, "people_merge", { references: refs }),
    peopleUnlink: (ref, identities) => call(UnlinkedSchema, "people_unlink", { reference: ref, identities }),
    peopleCheck: (name) => call(v.array(SimilarSchema), "people_check", { name }),
    peopleAdd: (name) => call(v.string(), "people_add", { name }),
    peopleFind: (account) => call(v.nullable(PersonDetailSchema), "people_find", { account }),
    peopleUnmerge: (ref, merge) => call(PersonDetailSchema, "people_unmerge", { reference: ref, merge }),
    peopleProfile: (ref) => call(PersonProfileSchema, "people_profile", { reference: ref }),
    organizationCard: (ref) => call(OrganizationCardSchema, "organization_card", { reference: ref }),
    ownerRead: () => invoke("owner_read"),
    companiesList: (query, filter, page) => invoke("companies_list", { query, filter, page }),
    companyPage: (ref) => invoke("company_page", { reference: ref }),
    companyUnmerge: (merged) => invoke("company_unmerge", { merged }),
    personBusiness: (ref) => invoke("person_business", { reference: ref }),
    relationAct: (ref, action) => invoke("relation_act", { reference: ref, action }),
    ownerUpdate: ({ name, text, revision }) =>
      invoke("owner_update", { name: name ?? null, text: text ?? null, revision: revision ?? null }),
    ownerCompanyAdd: (company, domain) => invoke("owner_company_add", { company, domain: domain ?? null }),
    ownerCompanyUpdate: (ref, change) => invoke("owner_company_update", { reference: ref, change }),
    ownerCompanyRename: (ref, name) => invoke("owner_company_rename", { reference: ref, name }),
    ownerOrganizationsFind: (typed) => invoke("owner_organizations_find", { typed }),
    ownerFilesAdd: (subject) => invoke("owner_files_add", { subject }),
    ownerFileRemove: (ref) => invoke("owner_file_remove", { reference: ref }),
    ownerFolderAdd: (subject) => invoke("owner_folder_add", { subject }),
    ownerFolderRead: (subject, source) => invoke("owner_folder_read", { subject, source }),
    memoryShow: (ref) => call(MemoryEntrySchema, "memory_show", { reference: ref }),
    memoryReviewShow: (ref, id) => call(SourceReviewSchema, "memory_review_show", { reference: ref, id }),
    memoryReviewDecide: (ref, id, answer, reason) =>
      call(MemoryEntrySchema, "memory_review_decide", { reference: ref, id, answer, reason: reason ?? null }),
    memoryPickFile: () => call(v.nullable(v.string()), "memory_pick_file"),
    memorySourceAdd: (source) => call(AddedSourceSchema, "memory_source_add", { source }),
    recordTypes: () => call(RecordTypesSchema, "records_types"),
    recordTemplateSave: (kind, format, locale, account) =>
      call(v.nullable(v.string()), "records_template_save", { kind, format, locale, account: account ?? null }),
    recordPickFile: () => call(v.nullable(v.string()), "records_pick_file"),
    recordRun: (kind, account, dryRun) => call(ImportOutcomeSchema, "records_run", { kind, account, dryRun }),
    recordPickExport: (folder) => call(v.nullable(v.string()), "records_pick_export", { folder }),
    recordRunExport: (account, dryRun, { me, dateOrder, region }) =>
      call(ImportOutcomeSchema, "records_run_export", {
        account,
        dryRun,
        me: me ?? null,
        dateOrder: dateOrder ?? null,
        region: region ?? null,
      }),
    memorySourceShow: (ref) => call(StoredSourceSchema, "memory_source_show", { reference: ref }),
    memoryMentions: (ref) => call(MentionsSchema, "memory_mentions", { reference: ref }),
    memorySourceSuggest: (ref, reader, subjects, again) =>
      call(SuggestedSchema, "memory_source_suggest", { reference: ref, reader, subjects, again }),
    memoryReaders: () => call(v.array(ReaderSchema), "memory_readers"),
    memoryReaderChoose: (id) => call(v.array(ReaderSchema), "memory_reader_choose", { id }),
    aiModelShow: () => call(AiModelSchema, "ai_model_show"),
    aiModelSet: (choice) => call(AiModelSchema, "ai_model_set", { choice }),
    aiModelOff: () => call(AiOffSchema, "ai_model_off"),
    aiModelCheck: () => call(AiCheckedSchema, "ai_model_check"),
    aiModelList: (source) => call(AiModelListSchema, "ai_model_list", { source }),
    localOnlyStatus: () => call(LocalOnlySchema, "local_only_status"),
    localOnlySet: (on) => call(LocalOnlyStatusSchema, "local_only_set", { on }),
    pictureReadingStatus: () => call(PictureReadingSchema, "picture_reading_status"),
    pictureReadingSet: (mode, agent, model) =>
      call(PictureReadingSettingSchema, "picture_reading_set", { mode, agent, model }),
    pictureRead: (ref, attachment) => call(PictureReadSchema, "picture_read", { reference: ref, attachment }),
    attachmentOpen: (ref, attachment) => invoke("attachment_open", { reference: ref, attachment }),
    speechStatus: () => call(SpeechSchema, "speech_status"),
    speechSet: (choice) => call(SpeechSettingSchema, "speech_set", { choice }),
    speechUnset: () => call(SpeechSettingSchema, "speech_unset"),
    speechKeySet: (origin, key) => call(SpeechKeySchema, "speech_key_set", { origin, key }),
    speechKeyRemove: (origin) => call(SpeechKeyRemovedSchema, "speech_key_remove", { origin }),
    recordingsStatus: () => call(RecordingsSchema, "recordings_status"),
    recordingsSwitch: (on) => call(RunnerSchema, "recordings_switch", { on }),
    recordingsList: (page, limit) => call(RecordingRunsSchema, "recordings_list", { page, limit }),
    recordingsShow: (ref) => call(RecordingShownSchema, "recordings_show", { reference: ref }),
    recordingsRetry: (ref, place) => call(RetriedSchema, "recordings_retry", { reference: ref, place }),
    recordingsDecide: (id, send, text) => call(DecidedSchema, "recordings_decide", { id, send, text }),
    recordingRules: () => call(RulesSchema, "recording_rules"),
    recordingRuleShow: (name) => call(RuleShownSchema, "recording_rule_show", { name }),
    recordingRuleSave: (original, name, body, enabled) =>
      call(RuleSavedSchema, "recording_rule_save", { original, name, body, enabled }),
    recordingRuleEnable: (name, enabled) => call(RuleSavedSchema, "recording_rule_enable", { name, enabled }),
    recordingRuleDelete: (name) => call(RetriedSchema, "recording_rule_delete", { name }),
    recordingRuleTest: (name, meeting, draft) => call(RuleTestSchema, "recording_rule_test", { name, meeting, draft }),
    recordingPrompts: () => call(PromptsSchema, "recording_prompts"),
    recordingPromptShow: (name) => call(PromptShownSchema, "recording_prompt_show", { name }),
    recordingPromptSave: (name, text, create) =>
      call(PromptSavedSchema, "recording_prompt_save", { name, text, new: create }),
    taskList: (query) => call(TaskReadSchema, "task_list", { query }),
    taskChats: () => call(ChatTasksSchema, "task_chats"),
    taskCounts: (query) => call(TaskCountsSchema, "task_counts", { query }),
    taskShow: (key, account) => call(TaskSchema, "task_show", { key, account: account ?? null }),
    taskHistory: (key) => call(v.array(TaskEventSchema), "task_history", { key }),
    taskCreate: (task) => call(TaskWriteSchema, "task_create", { task }),
    taskUpdate: (key, revision, edit) => call(TaskWriteSchema, "task_update", { key, revision, edit }),
    taskMove: (key, revision, place, account) =>
      call(TaskWriteSchema, "task_move", { key, revision, place, account: account ?? null }),
    taskAssign: (key, revision, person, account) =>
      call(TaskWriteSchema, "task_assign", { key, revision, person, account: account ?? null }),
    taskComments: (key) => call(v.array(TaskCommentSchema), "task_comments", { key }),
    taskCommentAdd: (key, text) => call(TaskCommentSchema, "task_comment_add", { key, text }),
    peopleNamed: (refs) => call(v.array(PersonSchema), "people_named", { refs }),
    peopleSearch: (query) => call(v.array(PersonSchema), "people_search", { query }),
    personAdd: (name) => call(PersonSchema, "person_add", { name }),
    projectList: () => call(v.array(ProjectSchema), "project_list"),
    taskClaims: (id, profile) => call(ClaimsSchema, "task_claims", { id, profile }),
    taskRelease: (id, profile, task) => invoke("task_release", { id, profile, task }),
    cancelInstall: (id) => invoke("cancel_install", { id }),
    openSetup: (id, profile) => call(TerminalRunSchema, "open_setup", { id, profile }),
    signIn: (id, method, profile, onEvent, inputs) =>
      invoke("sign_in", { id, method, profile, inputs: inputs ?? null, onEvent: signInChannel(onEvent) }),
    signInAnswer: (id, value) => invoke("sign_in_answer", { id, value }),
    signInOnPortal: (id, host) => invoke("sign_in_on_portal", { id, host }),
    signInAccess: (id, profile) => invoke("sign_in_access", { id, profile }),
    signInStop: (id) => invoke("sign_in_stop", { id }),
    setupShow: (id, profile) => invoke("setup_show", { id, profile }),
    setupCheck: (id, profile, answers) => invoke("setup_check", { id, profile, answers }),
    setupApply: (id, profile, answers, onEvent) =>
      invoke("setup_apply", { id, profile, answers, onEvent: signInChannel(onEvent) }),
    setupPickPath: (folder, accept) => invoke("setup_pick_path", { folder, accept }),
    zoomAppSetup: (id) => invoke("zoom_app_setup", { id }),
    driveFoldersBrowse: (id, profile, parent, cursor) =>
      invoke("drive_folders_browse", { id, profile, parent, cursor }),
    driveFolderAdd: (id, profile, folder) => invoke("drive_folder_add", { id, profile, folder }),
    driveFoldersChosen: (id, profile) => invoke("drive_folders_chosen", { id, profile }),
    driveFolderRemove: (id, profile, folder) => invoke("drive_folder_remove", { id, profile, folder }),
    driveTranscriptsFind: (id, profile) => invoke("drive_transcripts_find", { id, profile }),
    crmOwnersList: (id, profile) => invoke("crm_owners_list", { id, profile }),
    crmOwnerShow: (id, profile) => invoke("crm_owner_show", { id, profile }),
    crmOwnerSet: (id, profile, owner) => invoke("crm_owner_set", { id, profile, owner }),
    mailRulesList: (id, profile, page, limit, query) =>
      invoke("mail_rules_list", { id, profile, page, limit, query: query ?? null }),
    mailInboxList: (id, profiles, filter, page, limit) =>
      invoke("mail_inbox_list", { id, profiles, filter, page, limit }),
    mailInboxRun: (id, profile, yes) => invoke("mail_inbox_run", { id, profile, yes }),
    mailInboxScheduleStatus: (id, profile) => invoke("mail_inbox_schedule_status", { id, profile }),
    mailInboxScheduleSet: (id, profile, every) => invoke("mail_inbox_schedule_set", { id, profile, every }),
    botSignIn: (id, profile, token, fields) => invoke("bot_sign_in", { id, profile, token, fields }),
    listBots: (id) => invoke("list_bots", { id }),
    checkBots: (id) => invoke("check_bots", { id }),
    removeBot: (id, profile) => invoke("remove_bot", { id, profile }),
    syncRun: (id, profile, onEvent) => {
      const channel = new Channel<SyncEvent>()
      channel.onmessage = onEvent
      return invoke("sync_run", { id, profile, onEvent: channel })
    },
    syncStop: (id, profile) => invoke("sync_stop", { id, profile }),
    syncLast: (id, profile) => invoke("sync_last", { id, profile }),
    syncScheduleStatus: (id, profile) => invoke("sync_schedule_status", { id, profile }),
    syncScheduleSet: (id, profile, every, at) => invoke("sync_schedule_set", { id, profile, every, at: at ?? null }),
    syncScheduleTest: (id, profile) => invoke("sync_schedule_test", { id, profile }),
    autostartStatus: () => invoke("autostart_status"),
    autostartSet: (on) => invoke("autostart_set", { on }),
    backgroundStatus: (id, profile) => invoke("background_status", { id, profile }),
    backgroundRun: (id, profile, action) => invoke("background_run", { id, profile, action }),
    mailAgentStatus: (id) => invoke("mail_agent_status", { id }),
    mailAgentSet: (id, on, every, agent) =>
      invoke("mail_agent_set", { id, on, every: every ?? null, agent: agent ?? null }),
    backgroundAgents: () => call(BackgroundAgentsSchema, "background_agents"),
    backgroundAgentChoose: (id) => call(BackgroundAgentsSchema, "background_agent_choose", { id }),
    backgroundAgentAcknowledge: (id) => call(BackgroundAgentsSchema, "background_agent_acknowledge", { id }),
    mailAgentWaiting: (id) => invoke("mail_agent_waiting", { id }),
    enrichmentStatus: (id) => invoke("enrichment_status", { id }),
    enrichmentPreview: (id, choice) => invoke("enrichment_preview", { id, choice }),
    enrichmentOn: (id, choice) => invoke("enrichment_on", { id, choice }),
    enrichmentOff: (id) => invoke("enrichment_off", { id }),
    enrichmentKeySet: (id, provider, key) => invoke("enrichment_key_set", { id, provider, key }),
    enrichmentKeyRemove: (id, provider) => invoke("enrichment_key_remove", { id, provider }),
    searchHarderStatus: (id) => invoke("search_harder_status", { id }),
    searchHarderPreview: (id, choice) => invoke("search_harder_preview", { id, choice }),
    searchHarderOn: (id, choice) => invoke("search_harder_on", { id, choice }),
    searchHarderOff: (id) => invoke("search_harder_off", { id }),
    searchHarderRun: (id, query, limit) => call(HarderAnswerSchema, "search_harder_run", { id, query, limit }),
    notesSetupStatus: (id) => invoke("notes_setup_status", { id }),
    notesPickFolder: () => invoke("notes_pick_folder"),
    notesFolderAdd: (id, path, plain) => invoke("notes_folder_add", { id, path, plain }),
    notesFolderRemove: (id, folder, deleteNotes) => invoke("notes_folder_remove", { id, folder, deleteNotes }),
    notesSync: (id, onEvent) => {
      const channel = new Channel<SyncEvent>()
      channel.onmessage = onEvent
      return invoke("notes_sync", { id, onEvent: channel })
    },
    notesModelDownload: (id, model, onEvent) => {
      const channel = new Channel<NotesModelEvent>()
      channel.onmessage = onEvent
      return invoke("notes_model_download", { id, model, onEvent: channel })
    },
    notesModelUse: (id, model) => invoke("notes_model_use", { id, model }),
    notesModelStop: (id) => invoke("notes_model_stop", { id }),
    listRuns: (id, query, limit, page) => call(RunsPageSchema, "list_runs", { id, query, limit, page }),
    searchStore: (id, profile, query, limit, page) =>
      call(SearchAnswerSchema, "search_store", { id, profile, query, limit, page }),
    quickSearch: (query, limit, typing) => call(SearchAnswerSchema, "quick_search", { query, limit, typing }),
    quickPeople: (query, limit) => call(SearchAnswerSchema, "quick_people", { query, limit }),
    listenQuickSearch: async (onOpen) => {
      const channel = new Channel<unknown>()
      channel.onmessage = () => onOpen()
      await invoke("quick_search_listen", { onOpen: channel })
    },
    globalShortcutSet: (shortcut) => call(ShortcutAnswerSchema, "global_shortcut_set", { shortcut }),
    searchValues: (id, profile, source) => call(v.array(ValueItemSchema), "search_values", { id, profile, source }),
    messageStats: (id, profile, ask, timezone) =>
      call(MessageCountsSchema, "message_stats", { id, profile, ask, timezone }),
    analyticsAggregate: (id, which, profile, period, timezone, range) =>
      call(AggregateSchema, "analytics_aggregate", { id, which, profile, period, timezone, range: range ?? null }),
    analyticsPreview: async () => null,
    searchDraft: (id, request) => call(QueryDraftSchema, "search_draft", { id, request }),
    searchContext: (id, profile, reference) => call(SearchContextSchema, "search_context", { id, profile, reference }),
    showRun: (id, run) => call(RunDetailSchema, "show_run", { id, run }),
    reportContext: () => call(ReportContextSchema, "report_context"),
    sendReport: (draft, context) => call(ReportSentSchema, "send_report", { draft, context }),
    notifications: () => call(NotificationsSchema, "notifications"),
    dockBadge: (count) => invoke("dock_badge", { count }),
    settingsShow: (id, profile) => call(SettingsSchema, "settings_show", { id, profile }),
    settingsSet: (id, profile, defaults, setting, value) =>
      invoke("settings_set", { id, profile, defaults, setting, value }),
    settingsUnset: (id, profile, defaults, setting) => invoke("settings_unset", { id, profile, defaults, setting }),
    permissionsShow: (id, profile) => call(PermissionsSchema, "permissions_show", { id, profile }),
    writesShow: (id) => invoke("writes_show", { id }),
    writesSet: (id, all, on) => invoke("writes_set", { id, all, on }),
    checkUpdate: async () => {
      // A later check that finds nothing keeps the update already offered installable.
      const next = await check()
      if (!next) return null
      found = next
      const kind = await invoke<UpdateKind>("update_kind")
      return { version: found.version, notes: plainNotes(found.body), kind }
    },
    installUpdate: async (onProgress) => {
      if (!found) throw new Error("No update was found to install.")
      let downloaded = 0
      let total: number | null = null
      await found.downloadAndInstall((e) => {
        if (e.event === "Started") total = e.data.contentLength ?? null
        else if (e.event === "Progress") downloaded += e.data.chunkLength
        onProgress({ downloaded, total })
      })
    },
    downloadPackageUpdate: (version, onProgress) => {
      const channel = new Channel<UpdateProgress>()
      channel.onmessage = onProgress
      return invoke("update_download_package", { version, onEvent: channel })
    },
    installAptUpdate: (version, onProgress) => {
      const channel = new Channel<AptProgress>()
      channel.onmessage = onProgress
      return invoke("update_apt", { version, onEvent: channel })
    },
    openPackageTerminal: () => call(TerminalRunSchema, "update_package_terminal"),
    restart: () => relaunch(),
    listenLinks: async (onLink) => {
      const channel = new Channel<unknown>()
      channel.onmessage = (raw) => {
        const parsed = v.safeParse(OpenedSchema, raw)
        onLink(parsed.success ? parsed.output.target : null)
      }
      await invoke("deep_link_listen", { onLink: channel })
    },
    digestList: (digest) => call(v.array(DigestDaySchema), "digest_list", { digest: digest ?? null }),
    digestShow: (date, digest) => call(DigestSchema, "digest_show", { date, digest: digest ?? null }),
    digestNotify: (date, title, body, open) => invoke("digest_notify", { date, title, body, open }),
    toolNotificationsUnread: (limit) => call(UnreadSchema, "tool_notifications_unread", { limit }),
    toolNotificationsList: (cursor, limit) =>
      call(NotificationPageSchema, "tool_notifications_list", { cursor, limit }),
    toolNotificationsMarkRead: (ids) => call(MarkedSchema, "tool_notifications_mark_read", { ids }),
    toolNotificationsRetry: (id) => call(NotificationRetriedSchema, "tool_notifications_retry", { id }),
    toolNotificationNotify: (id, title, body, open, onClick) => {
      const channel = new Channel<number>()
      channel.onmessage = onClick
      return invoke("tool_notification_notify", { id, title, body, open, onClick: channel })
    },
    toolNotificationRules: () => call(NotificationRulesSchema, "tool_notification_rules"),
    toolNotificationRuleShow: (name) => call(NotificationRuleSchema, "tool_notification_rule_show", { name }),
    toolNotificationRuleSave: (name, body, create, enabled) =>
      call(NotificationRuleSchema, "tool_notification_rule_save", { name, body, new: create, enabled }),
    toolNotificationRuleEnable: (name, enabled) =>
      call(NotificationRuleSchema, "tool_notification_rule_enable", { name, enabled }),
    toolNotificationRuleDelete: (name) => call(RuleDeletedSchema, "tool_notification_rule_delete", { name }),
    toolNotificationRuleTest: (name) => call(NotificationRuleTestSchema, "tool_notification_rule_test", { name }),
    digestBook: () => invoke("digest_book"),
    digestSave: (spec, create) => invoke("digest_save", { spec, create }),
    digestRun: (digest, to) => invoke("digest_run", { digest, delivery: to }),
    digestSetScheduled: (digest, on) => invoke("digest_set_scheduled", { digest, on }),
    digestRemove: (digest) => invoke("digest_remove", { digest }),
    digestRouteChoices: () => invoke("digest_route_choices"),
    digestBackfill: (from, to, yes, digest) => invoke("digest_backfill", { from, to, yes, digest: digest ?? null }),
    digestBrief: (digest) => invoke("digest_brief", { digest: digest ?? null }),
    digestBriefSave: (body, digest) => invoke("digest_brief_save", { body, digest: digest ?? null }),
    digestBriefUndo: (digest) => invoke("digest_brief_undo", { digest: digest ?? null }),
    digestBriefReset: (digest) => invoke("digest_brief_reset", { digest: digest ?? null }),
    digestTemplate: (channel, locale, digest) => invoke("digest_template", { channel, locale, digest: digest ?? null }),
    digestTemplateSave: (channel, locale, body, digest) =>
      invoke("digest_template_save", { channel, locale, body, digest: digest ?? null }),
    digestTemplateUndo: (channel, locale, digest) =>
      invoke("digest_template_undo", { channel, locale, digest: digest ?? null }),
    digestTemplateReset: (channel, locale, digest) =>
      invoke("digest_template_reset", { channel, locale, digest: digest ?? null }),
    digestTemplatePreview: (channel, locale, draft, digest) =>
      invoke("digest_template_preview", { channel, locale, draft, digest: digest ?? null }),
    openUrl: (url) => invoke("open_url", { url }),
    window: async (action) => {
      const w = getCurrentWindow()
      if (action === "minimize") await w.minimize()
      else if (action === "toggleMaximize") await w.toggleMaximize()
      else await w.close()
    },
  }
}

const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window

export type { Platform, WindowAction } from "./types"

export let platform: Platform

export type OpenFailure = { url: string; error: string }

let openFailed: (failure: OpenFailure) => void = () => undefined

/** The app shows a link that did not open, with its address to copy; `platform/` imports nothing above it. */
export const onOpenUrlFailure = (show: (failure: OpenFailure) => void) => {
  openFailed = show
  return () => {
    if (openFailed === show) openFailed = () => undefined
  }
}

/** Every caller fires and forgets `openUrl`, so a failure is caught here once instead of vanishing at each call. */
export const withOpenFailure = (p: Platform): Platform => ({
  ...p,
  openUrl: (url) => p.openUrl(url).catch((e: unknown) => openFailed({ url, error: errorText(e) })),
})

/** This computer's platform, kept while the window shows a WireCat Box. */
let own: Platform

/**
 * Points every page at a WireCat Box over SSH, or back at this computer with null. Callers reset what they cached from
 * the other computer (`features/tools/box-store.ts`).
 */
export function showComputer(host: string | null) {
  platform = host ? boxPlatform(host, own) : own
}

/** Must settle before anything reads `platform`. The mock is a dynamic import so a Tauri build never carries it. */
export async function initPlatform() {
  if (inTauri) own = withOpenFailure(createTauri())
  else if (__WITH_MOCK__) own = withOpenFailure((await import("./mock")).createMock(detectOs()))
  else throw new Error("The browser mock is not part of this build")
  platform = own
}
