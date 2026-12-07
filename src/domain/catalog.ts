import * as v from "valibot"
import raw from "../../catalog/tools.json"

/** What a tool's sign-out takes away: its sign-in here, and the session the service keeps for this computer. */
export const ACCOUNT_REMOVES = ["signIn", "serverSession", "deviceKeys", "linkedDevice"] as const
/** What stays after it: the app keys, settings, chosen folders, the copied data, the name in the list, the access. */
export const ACCOUNT_KEEPS = [
  "appKeys",
  "settings",
  "folders",
  "data",
  "mail",
  "listed",
  "googleAccess",
  "providerAccess",
] as const

/** The texts an official tool's list entry may give in one language. */
const ListedTexts = v.partial(
  v.object({
    name: v.string(),
    tagline: v.pipe(v.string(), v.maxLength(55)),
    summary: v.string(),
    gives: v.string(),
    asks: v.string(),
    syncNote: v.string(),
  }),
)

const ToolSchema = v.object({
  id: v.pipe(v.string(), v.regex(/^[a-z]+$/)),
  name: v.string(),
  /** Another tool's id: this one ships in that tool's package and has no install of its own. */
  partOf: v.optional(v.pipe(v.string(), v.regex(/^[a-z]+$/))),
  /** Installed and run by the app for a feature and never listed as a tool: WireCat's own Tailscale connection. */
  helper: v.optional(v.boolean(), false),
  /** The owner's command group that is this part, such as memo's `mail …`: its run logs are filed under the part. */
  commandPrefix: v.optional(v.string()),
  tagline: v.pipe(v.string(), v.maxLength(55)),
  bin: v.string(),
  /** What a person types, when it is not `bin`: `wcat` runs `wcat-wirecat`, and files-cli also installs `files`. */
  command: v.optional(v.string()),
  package: v.string(),
  /** Made outside WireCatLabs and added at start from Rust's `extra_tools`; never set in tools.json. */
  community: v.optional(v.literal(true)),
  summary: v.string(),
  docs: v.pipe(v.string(), v.url()),
  /** Null only for an own tool whose repository is private or outside GitHub. */
  repo: v.nullable(v.pipe(v.string(), v.url())),
  profiles: v.nullable(v.object({ args: v.array(v.string()), shape: v.string() })),
  doctor: v.array(v.string()),
  runs: v.nullable(v.object({ list: v.array(v.string()), show: v.array(v.string()) })),
  /**
   * The tool's own Lucene search of its local store; Rust fills the slots. `fields` are what the query bar suggests:
   * `top` ones first, the rest behind "More fields"; `values` is a fixed list, or the name of a `values` list that the
   * tool's own read-only command gives.
   */
  search: v.nullable(
    v.object({
      /** The tool whose search harder this search offers, when another program keeps the search models. */
      harderBy: v.optional(v.string()),
      args: v.array(v.string()),
      shape: v.picklist(["items", "item.hits"]),
      what: v.picklist(["messages", "meetings", "documents", "notes", "mail"]),
      fields: v.array(
        v.object({
          name: v.string(),
          group: v.picklist(["who", "where", "when", "what", "files"]),
          example: v.string(),
          top: v.boolean(),
          values: v.nullable(v.union([v.string(), v.array(v.string())])),
        }),
      ),
      values: v.record(v.string(), v.object({ args: v.array(v.string()), key: v.string() })),
      /** What surrounds a hit: the messages around it, its mail thread, or a meeting's transcript. */
      context: v.optional(v.object({ args: v.array(v.string()) })),
    }),
  ),
  setup: v.nullable(v.array(v.string())),
  signIn: v.nullable(
    v.object({
      gives: v.string(),
      asks: v.string(),
      guide: v.optional(v.pipe(v.string(), v.url())),
      /** Shown for the owner to run when the tool has no interactive `setup`; the app never runs it. */
      command: v.optional(v.string()),
      /** The methods are the owner's first choice, such as the mail provider, rather than another way to sign in. */
      pick: v.optional(v.boolean()),
      /** zm's `app --json`: what to enter when making the Zoom app, read by `zoom_app_setup` (zoom-cli PR #337). */
      appSetup: v.optional(v.array(v.string())),
      /**
       * The first version of the tool that describes its own flow (`setup show`). Only then does the sign-in ask it, so
       * no other tool starts a process for nothing.
       */
      setupFrom: v.optional(v.pipe(v.string(), v.regex(/^\d+\.\d+\.\d+$/))),
      /**
       * Domains a built-in tool's setup flow may link to, besides WireCat's; any other link is shown as text. A community
       * or own entry's list is ignored: a domain is trusted only through Desktop's review.
       */
      links: v.optional(v.array(v.pipe(v.string(), v.regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/)))),
      /** The tool's `session status`: b24's portal per profile (`signInOnPortal`), drive's and gcal's access (`signInAccess`). */
      identity: v.optional(v.array(v.string())),
      identityCheck: v.optional(v.string()),
      /**
       * Sign-ins the app runs in its own window instead of a terminal, the first one by default. `address`, `password`
       * and `clientFile` name where Rust passes what the owner typed; `clientId` is the setting that names the owner's
       * own app, saved before the run (WC-SECR-25). `oauth`: the words for the browser with the tool's own app, from `oauthMinVersion`.
       */
      methods: v.optional(
        v.array(
          v.object({
            id: v.string(),
            label: v.string(),
            words: v.array(v.string()),
            address: v.optional(v.string()),
            password: v.optional(v.string()),
            clientFile: v.optional(v.string()),
            clientId: v.optional(v.string()),
            oauth: v.optional(v.array(v.string())),
            oauthMinVersion: v.optional(v.string()),
            /** The words that ask the provider for reading only (`--access read`), from `readOnlyMinVersion`. */
            readOnly: v.optional(v.array(v.string())),
            readOnlyMinVersion: v.optional(v.string()),
            /** The typed secret is the tool's whole stdin (b24's webhook or app key, a CDR password), in `password`. */
            stdin: v.optional(v.boolean()),
            /** The flags for a local application's portal and id (b24's `--portal`, `--client-id`). */
            portal: v.optional(v.string()),
            appId: v.optional(v.string()),
            /** The flags for the site and user name of an application password sign-in (cli-core's `--site`, `--login`). */
            site: v.optional(v.string()),
            login: v.optional(v.string()),
            /** cli-core's `--owner`: the account or organization the sign-in reads; optional on a device sign-in. */
            owner: v.optional(v.string()),
            /** `device`: the tool shows a one-time code and the page to enter it on. */
            kind: v.optional(v.literal("device")),
            /** The first release of the tool with this way in; an older one is asked to update before the steps. */
            minVersion: v.optional(v.string()),
          }),
        ),
      ),
    }),
  ),
  /**
   * A bot of the messenger's own Bot API beside the personal account: `set` reads the token on stdin, `fields` are the
   * settings it needs first (WhatsApp's ids), `create` is where the owner makes the bot.
   */
  bot: v.optional(
    v.nullable(
      v.object({
        set: v.array(v.string()),
        list: v.array(v.string()),
        check: v.array(v.string()),
        remove: v.array(v.string()),
        token: v.picklist(["telegram", "opaque"]),
        create: v.pipe(v.string(), v.url()),
        docs: v.pipe(v.string(), v.url()),
        fields: v.array(v.object({ key: v.pipe(v.string(), v.regex(/^[a-z_]+$/)), words: v.array(v.string()) })),
      }),
    ),
    null,
  ),
  skill: v.nullable(
    v.object({
      status: v.array(v.string()),
      install: v.array(v.string()),
      doctorSkills: v.optional(v.array(v.string())),
      show: v.array(v.string()),
    }),
  ),
  /** The HTTP MCP server for browser apps, run in the background by the tool; `{port}` and `{url}` are filled in Rust. */
  mcpServer: v.nullable(
    v.object({
      /** The port the guide offers; a different one per tool, so two tools' servers do not collide. */
      port: v.number(),
      start: v.array(v.string()),
      stop: v.array(v.string()),
      status: v.array(v.string()),
      revoke: v.array(v.string()),
      config: v.nullable(v.array(v.string())),
    }),
  ),
  /** The Memory page: memo from this version on lists, corrects and forgets memories, facts and proposed actions. */
  memory: v.optional(v.nullable(v.object({ minVersion: v.string() })), null),
  /** Open tasks with their claim holders, and releasing a claim as the owner. */
  tasks: v.nullable(v.object({ list: v.array(v.string()), release: v.array(v.string()) })),
  /** The Tasks page's lowest version of the tool; only memo keeps project tasks. */
  taskBoard: v.optional(v.nullable(v.object({ minVersion: v.string() })), null),
  crmBoard: v.optional(v.nullable(v.object({ minVersion: v.string() })), null),
  /**
   * A CRM's own CLI, for memo's `provider` of its accounts: Rust moves that CRM's cards and switches its sync scope
   * with these words from `minVersion` on; `scope.minVersion` is absent until a release has the setting.
   */
  crm: v.optional(
    v.nullable(
      v.object({
        provider: v.string(),
        minVersion: v.string(),
        /** Absent for a CRM its CLI only reads (Attio): the board keeps its cards read only. */
        moveDeal: v.optional(v.array(v.string())),
        /** Absent for a CRM with no leads apart from its deals (amoCRM). */
        moveLead: v.optional(v.array(v.string())),
        scope: v.object({ minVersion: v.optional(v.string()), show: v.array(v.string()), set: v.array(v.string()) }),
        /**
         * A CRM whose key belongs to the account, not a user (HubSpot): the owner says which of its owners is them, and
         * its sync keeps that owner's deals. Rust runs the commands (`crm_owner.rs`).
         */
        owner: v.optional(
          v.object({
            minVersion: v.string(),
            list: v.array(v.string()),
            show: v.array(v.string()),
            set: v.array(v.string()),
          }),
        ),
      }),
    ),
    null,
  ),
  people: v.optional(v.nullable(v.object({ minVersion: v.string() })), null),
  /** Only memo: the Documents page's lowest memo, the first with `documents tree|list|show`. */
  documents: v.optional(v.nullable(v.object({ minVersion: v.string() })), null),
  /** Only memo: the Meetings page's lowest memo, the first with `meetings list --order` and `meetings show --cursor`. */
  meetingsPage: v.optional(v.nullable(v.object({ minVersion: v.string() })), null),
  /**
   * Only memo: the first with digests by name (`digest list|add|edit`). The page finds out by asking memo; this is
   * the version an older memo is told to update to.
   */
  digests: v.optional(v.nullable(v.object({ minVersion: v.string() })), null),
  /** Only memo: the first-run card's folder, notes sync and search model; Rust runs the commands. */
  notesSetup: v.optional(v.nullable(v.object({ minVersion: v.string(), recommended: v.string() })), null),
  /** Only memo: a hosted model rewrites records for search once the owner agrees; memo lists what it offers. */
  enrichment: v.optional(v.nullable(v.object({ show: v.array(v.string()) })), null),
  /** Only memo: a hosted model reorders one search's first hits once the owner agrees; null `minVersion`: not released. */
  searchHarder: v.optional(v.nullable(v.object({ minVersion: v.nullable(v.string()) })), null),
  /** Only memo: one switch that keeps every model call on this computer; null `minVersion`: not released. */
  localOnly: v.optional(v.nullable(v.object({ minVersion: v.nullable(v.string()) })), null),
  /** Only memo: whether the owner's coding agent may read a picture they choose; null `minVersion`: not released. */
  pictureReading: v.optional(v.nullable(v.object({ minVersion: v.nullable(v.string()) })), null),
  /** The messengers: `images read`, one picture's text read by that agent; null `minVersion`: not released. */
  imagesRead: v.optional(v.nullable(v.object({ minVersion: v.nullable(v.string()) })), null),
  /**
   * drive, notion and ydisk: `folders browse` and `folders add` after sign-in, run by `drive_folders_browse` and
   * `drive_folder_add`; Rust alone reads `by` (ydisk browses and adds by path). `whole` is the id `folders list` gives while nothing is chosen and the whole account is
   * copied; `transcripts` is only drive's.
   */
  folderPicker: v.optional(
    v.nullable(
      v.object({
        parent: v.string(),
        whole: v.optional(v.nullable(v.string()), null),
        transcripts: v.optional(v.nullable(v.object({})), null),
      }),
    ),
    null,
  ),
  /** Only email: mail-cli's own `rules list` for one mailbox, read only, run by `mail_rules_list`. */
  mailRules: v.optional(v.nullable(v.object({})), null),
  /**
   * Only email: mail-cli's own `inbox`, new mail sorted by the AI model, on the Inbox tab of Digests from `minVersion`
   * on; Rust reads every account, runs Sort now and the timer (`every` is the interval a new one starts with).
   */
  mailInbox: v.optional(
    v.nullable(
      v.object({
        minVersion: v.string(),
        schedule: v.object({ every: v.string(), choices: v.array(v.string()) }),
      }),
    ),
    null,
  ),
  /**
   * Removing one account with the tool's own words. `remove` is cli-core's `account remove`, run by Rust from
   * `minVersion` on (null: not released yet); before it, `signOut` is the fallback, and `removes` and `keeps` say what
   * that sign-out takes away and what stays, read from each CLI's source.
   */
  accountRemove: v.optional(
    v.nullable(
      v.object({
        signOut: v.nullable(v.array(v.string())),
        remove: v.optional(
          v.nullable(
            v.object({
              minVersion: v.nullable(v.string()),
              keepData: v.array(v.string()),
              deleteData: v.array(v.string()),
              dryRun: v.string(),
              confirm: v.string(),
            }),
          ),
          null,
        ),
        removes: v.array(v.picklist(ACCOUNT_REMOVES)),
        keeps: v.array(v.picklist(ACCOUNT_KEEPS)),
      }),
    ),
    null,
  ),
  /** The messengers' own `serve` in the background, per profile: `server status`, `install`, `start`, `stop` and `uninstall`. */
  background: v.optional(
    v.nullable(
      v.object({
        status: v.array(v.string()),
        install: v.array(v.string()),
        start: v.array(v.string()),
        stop: v.array(v.string()),
        uninstall: v.array(v.string()),
      }),
    ),
    null,
  ),
  /** Only email: memo's scheduled agent that reads new mail and proposes; Rust runs its commands. */
  mailAgent: v.optional(
    v.nullable(
      v.object({
        via: v.string(),
        name: v.string(),
        every: v.optional(v.string(), "30m"),
        choices: v.optional(v.array(v.string()), []),
      }),
    ),
    null,
  ),
  /** The tool's own sync; `run` is null when there is none to start and `note` says how it syncs instead. */
  sync: v.nullable(
    v.object({
      run: v.nullable(v.array(v.string())),
      last: v.nullable(v.array(v.string())),
      lastShape: v.picklist(["runs", "driveStatus", "serverStatus"]),
      what: v.picklist([
        "messages",
        "files",
        "meetings",
        "calls",
        "notes and mail",
        "notes",
        "mail",
        "records",
        "tracker",
        "events",
        "content",
      ]),
      note: v.nullable(v.string()),
      /** The sync on a timer per account, through the tool's own `schedule command`; Rust holds the words. */
      schedule: v.optional(v.nullable(v.object({ every: v.string(), choices: v.array(v.string()) })), null),
    }),
  ),
  storeInfo: v.nullable(v.array(v.string())),
  storeTables: v.nullable(v.array(v.string())),
  storeTableSizes: v.nullable(v.array(v.string())),
  storeCheck: v.nullable(v.array(v.string())),
  configRepair: v.optional(v.nullable(v.array(v.string())), null),
  storeRecover: v.optional(v.nullable(v.array(v.string())), null),
  storeBackup: v.nullable(v.array(v.string())),
  storeBackupEncrypted: v.nullable(v.array(v.string())),
  storeResetPreview: v.nullable(v.array(v.string())),
  storeReset: v.nullable(v.array(v.string())),
  storage: v.object({ app: v.string(), env: v.string() }),
  settings: v.nullable(
    v.object({
      show: v.array(v.string()),
      set: v.array(v.string()),
      unset: v.nullable(v.array(v.string())),
      shape: v.picklist(["rows", "flat", "profiles"]),
      perProfile: v.boolean(),
      defaults: v.boolean(),
      jsonValues: v.boolean(),
      keys: v.nullable(v.record(v.string(), v.string())),
      readOnly: v.array(v.string()),
      /** Values a setting offers as a list to pick from; any other value the tool takes is still typed in. */
      choices: v.optional(v.record(v.string(), v.array(v.string())), {}),
    }),
  ),
  /** Each group is a top-level command word that is also a permission key `config set` accepts. */
  permissions: v.optional(
    v.object({
      commands: v.array(v.string()),
      groups: v.array(v.object({ key: v.pipe(v.string(), v.regex(/^[a-z][a-z-]*$/)), label: v.string() })),
    }),
  ),
  /** The signed list's texts by language (`official.rs`); they come before the app's own translations. */
  i18n: v.optional(v.partial(v.object({ en: ListedTexts, ru: ListedTexts, es: ListedTexts }))),
  /** The site's summaries by language, for an official tool from the list that the app has no words for. */
  summaries: v.optional(v.record(v.string(), v.string())),
  /** One SVG path on a 24 x 24 box from the signed list, drawn in the app's colour; checked again in Rust. */
  icon: v.optional(v.pipe(v.string(), v.maxLength(2048), v.regex(/^[MmLlHhVvCcSsQqTtAaZz0-9 ,.eE-]+$/))),
  /** The tool whose own sign-in screens this one uses (`screenOf`). */
  screen: v.optional(v.pipe(v.string(), v.regex(/^[a-z]+$/))),
})

const BuiltInSchema = v.pipe(
  ToolSchema,
  v.check((t) => !t.community && t.package.startsWith("@wirecat/"), "a built-in tool is a @wirecat package"),
)

/** One of WireCat's own tools that this release does not have, from the signed list (`official.rs`). */
const OfficialSchema = BuiltInSchema

/** Rust already refused anything unsafe (`community.rs`); this only keeps the interface's own types honest. */
const OwnSchema = v.pipe(
  ToolSchema,
  v.check((t) => t.community === true && !t.partOf, "an added tool is no part of ours"),
)

/** The signed list comes from outside WireCatLabs; an own tool may be a `@wirecat` package we have not built in. */
const CommunitySchema = v.pipe(
  OwnSchema,
  v.check((t) => !t.package.startsWith("@wirecat/"), "a community tool has its own npm scope"),
)

const CatalogSchema = v.object({
  requirements: v.object({ nodeLabel: v.string(), nodeDownload: v.pipe(v.string(), v.url()) }),
  tools: v.array(BuiltInSchema),
  sharedStorage: v.object({ app: v.string(), env: v.string(), label: v.string() }),
})

/** Where a tool came from: compiled in, the signed list, or the owner's own file. Rust sets it, never the entry. */
export type ToolSource = "official" | "community" | "own"
export type CatalogTool = v.InferOutput<typeof ToolSchema> & { source?: ToolSource }

const catalog = v.parse(CatalogSchema, raw)

/** The tools the pages list; a helper (WireCat's own Tailscale connection) is installed by a feature and never listed. */
const all: CatalogTool[] = catalog.tools.filter((t) => !t.helper)
const helpers: readonly CatalogTool[] = catalog.tools.filter((t) => t.helper)
export const tools: readonly CatalogTool[] = all
export const requirements = catalog.requirements

export const isCommunity = (t: CatalogTool) => t.community === true
/** Added by the owner without WireCat's review: the **Not verified** badge. */
export const isOwn = (t: CatalogTool) => t.source === "own"

type Rejection = { source: ToolSource; text: string }

/**
 * Appends the community tools Rust accepted; returns a sentence for each entry left out. Called once before the
 * interface loads, because pages build their lists (Storage areas, Search sources) when their module loads.
 */
export function addCommunityTools(entries: readonly { source: ToolSource; entry: unknown }[]): Rejection[] {
  const rejected: Rejection[] = []
  for (const { source, entry } of entries) {
    if (source === "official" && typeof entry === "object" && entry !== null && "described" in entry) {
      const why = addDescribed(entry)
      if (why) rejected.push({ source, text: `${describe(entry)}: ${why}` })
      continue
    }
    if (source === "official") {
      const why = addOfficial(entry)
      if (why) rejected.push({ source, text: `${describe(entry)}: ${why}` })
      continue
    }
    const parsed = v.safeParse(source === "own" ? OwnSchema : CommunitySchema, entry)
    if (!parsed.success) {
      rejected.push({ source, text: `${describe(entry)}: ${v.summarize(parsed.issues)}` })
    } else if (findTool(parsed.output.id)) {
      rejected.push({ source, text: `${parsed.output.id}: the id is taken` })
    } else {
      all.push({ ...parsed.output, source })
    }
  }
  return rejected
}

/**
 * The community and own tools again, after Rust reloaded its catalog: an own tool added or removed while the app runs.
 * Pages that keep a list of tools ask for it when they render, so they see the new one.
 */
export function replaceAddedTools(entries: readonly { source: ToolSource; entry: unknown }[]): Rejection[] {
  for (let i = all.length - 1; i >= 0; i--) if (isCommunity(all[i] as CatalogTool)) all.splice(i, 1)
  for (const [i, tool] of all.entries()) {
    const commands = compiledCommands.get(tool.id)
    if (commands && tool.source === undefined) all[i] = { ...tool, ...commands }
  }
  return addCommunityTools(entries)
}

/**
 * The keys that hold a built-in tool's commands. Rust takes the installed CLI's own commands from its
 * `--wcat-describe` (`described.rs`) and hands the interface the result, so both run and show the same words.
 */
const COMMAND_KEYS = [
  "profiles",
  "doctor",
  "runs",
  "setup",
  "skill",
  "mcpServer",
  "accountRemove",
  "sync",
  "signIn",
  "settings",
  "search",
  "storeInfo",
  "bot",
  "background",
  "mailInbox",
] as const
const Described = v.object({ id: v.string(), described: v.partial(v.pick(ToolSchema, COMMAND_KEYS)) })
const pickCommands = (t: CatalogTool) => Object.fromEntries(COMMAND_KEYS.map((k) => [k, t[k]]))
/** As compiled, so a tool removed or back on its old version returns to these on the next read. */
const compiledCommands = new Map(all.map((t) => [t.id, pickCommands(t)]))

function addDescribed(entry: object): string | null {
  const parsed = v.safeParse(Described, entry)
  if (!parsed.success) return v.summarize(parsed.issues)
  const at = all.findIndex((t) => t.id === parsed.output.id && t.source === undefined)
  if (at < 0) return "the app has no such tool"
  // JSON has no `undefined`: a key the answer left out is absent, not undefined.
  const described = parsed.output.described as Partial<Pick<CatalogTool, (typeof COMMAND_KEYS)[number]>>
  all[at] = { ...(all[at] as CatalogTool), ...described }
  return null
}

/** Keys the interface needs on every entry, `null` when unused: Rust leaves out what a manifest does not have. */
const NULLS = Object.fromEntries(
  Object.entries(ToolSchema.entries).flatMap(([key, schema]) => (schema.type === "nullable" ? [[key, null]] : [])),
)

/**
 * An official tool from the signed list. A built-in one arrives as its presentation only (no `doctor`): the list's
 * texts, icon and sign-in screen replace the compiled ones. A new one arrives whole and is added, or replaced when the
 * catalog is read again. Returns why it was left out.
 */
function addOfficial(entry: unknown): string | null {
  if (typeof entry !== "object" || entry === null || !("id" in entry)) return "not an entry"
  const at = all.findIndex((t) => t.id === entry.id)
  if (!("doctor" in entry)) {
    const shown = v.safeParse(v.pick(ToolSchema, ["i18n", "icon", "screen"]), entry)
    if (!shown.success) return v.summarize(shown.issues)
    if (at < 0) return "the app has no such tool"
    all[at] = { ...(all[at] as CatalogTool), ...shown.output }
    return null
  }
  const parsed = v.safeParse(OfficialSchema, { ...NULLS, ...entry })
  if (!parsed.success) return v.summarize(parsed.issues)
  const tool: CatalogTool = { ...parsed.output, source: "official" }
  if (at < 0) all.push(tool)
  else if (all[at]?.source === "official") all[at] = tool
  else return "the id is taken"
  return null
}

/** The tool whose sign-in screens a tool uses: its own, or a built-in one's the signed list points it at. */
export const screenOf = (id: string | null): string | null => (id ? (findTool(id)?.screen ?? id) : null)

/** The interface's own check of an entry Rust built for review, so a tool it would not show is never added. */
export function entryProblem(entry: unknown): string | null {
  const parsed = v.safeParse(OwnSchema, entry)
  return parsed.success ? null : v.summarize(parsed.issues)
}

const describe = (entry: unknown) =>
  typeof entry === "object" && entry !== null && "id" in entry ? String(entry.id) : "an entry"

/** The GitHub owner a community tool's npm release must be built by, shown in its trust note. */
export const maker = (t: CatalogTool) =>
  t.repo
    ? (t.repo.replace(/^https:\/\/github\.com\//, "").split("/")[0] ?? t.repo)
    : (t.package.split("/")[0] ?? t.package)

/** Only WireCat publishes under `@wirecat`, so an own tool from that scope is ours, just not built into this release. */
export const isWirecatPackage = (t: { package: string }) => t.package.startsWith("@wirecat/")

/** The catalog tool that writes a CRM's accounts, by memo's `provider`; none for a CRM WireCat has no CLI for. */
export const crmToolOf = (provider: string): CatalogTool | undefined => tools.find((t) => t.crm?.provider === provider)

export function findTool(id: string): CatalogTool | undefined {
  return all.find((t) => t.id === id) ?? helpers.find((t) => t.id === id)
}

/** The tool that searches harder for this tool's search, if any. */
export function harderTool(id: string): CatalogTool | undefined {
  const tool = findTool(id)
  const by = tool?.search?.harderBy ? findTool(tool.search.harderBy) : tool
  return by?.searchHarder ? by : undefined
}

/** WireCat's own Tailscale connection (`wirecat-funnel`), installed from the connect guide. */
export const FUNNEL_HELPER = "funnel"

/** The tool whose package is installed for `id`: installs, updates and uninstalls run once, under this id. */
export const ownerId = (id: string) => findTool(id)?.partOf ?? id

/** The command a tool's sync records in its runs: the words before the first flag (`messages sync`, not `120m`). */
export function syncCommand(tool: CatalogTool): string {
  const words = (tool.sync?.run ?? []).filter((w) => w !== "{profile}")
  const flag = words.findIndex((w) => w.startsWith("-"))
  return (flag < 0 ? words : words.slice(0, flag)).join(" ")
}

/** Every tool that one install brings, the owner first. */
export const samePackage = (id: string) => tools.filter((t) => ownerId(t.id) === ownerId(id))

/** The tool a run belongs to: the owner's, or a part's when the run's command is in the part's command group. */
export function runTool(owner: string, command: string): string {
  // memo puts `mcp` before the command words of a run an agent started through its MCP server.
  const words = command.split(" ")
  const word = words[0] === "mcp" && words.length > 1 ? words[1] : words[0]
  return tools.find((t) => t.partOf === owner && t.commandPrefix === word)?.id ?? owner
}

/** "Memo and Email" for a shared package, the tool's own name otherwise. */
export const installCommand = (t: CatalogTool) => `npm install -g ${t.package}`

/** The app's own pnpm folder (`own_pnpm.rs`), from one of its tools' programs. */
const OWN_PNPM = /^(.*[\\/]dev\.wirecat\.desktop[\\/]pnpm)[\\/]home[\\/]bin[\\/][^\\/]+$/

/** The user has no pnpm of their own, and theirs would look in another folder: the app's, pointed at its home. */
function ownPnpmRemove(root: string, pkg: string) {
  const at = root.replace(/^~(?=[\\/])/, "$HOME")
  return at.includes("\\")
    ? `$env:PNPM_HOME="${at}\\home"; & "${at}\\program\\pnpm.cmd" remove --global ${pkg}`
    : `PNPM_HOME="${at}/home" "${at}/program/bin/pnpm" remove --global ${pkg}`
}

/** Removes one copy with the program that installed it; `install.rs` uninstall_steps maps the same managers. */
export function removeCommand(manager: string, pkg: string, path: string) {
  const own = path.match(OWN_PNPM)?.[1]
  if (own) return ownPnpmRemove(own, pkg)
  if (manager === "pnpm") return `pnpm remove --global ${pkg}`
  if (manager === "bun") return `bun remove --global ${pkg}`
  if (manager === "volta") return `volta uninstall ${pkg}`
  // An nvm copy belongs to the npm of its own Node version, which may not be the one a terminal has active.
  const nvm = path.match(/[\\/]\.nvm[\\/]versions[\\/]node[\\/](v[^\\/]+)[\\/]/)?.[1]
  return nvm ? `nvm exec ${nvm} npm uninstall --global ${pkg}` : `npm uninstall --global ${pkg}`
}

export const usesProfiles = (t: CatalogTool) => t.profiles !== null

/** Whether the app can sign this tool in inside its own window (`sign_in`), with no terminal. */
export const signsInHere = (t: CatalogTool) => (t.signIn?.methods?.length ?? 0) > 0

/** Whether the app can start this tool's sync; a profile is then needed when its words name one. */
export const syncsHere = (t: CatalogTool) => (t.sync?.run?.length ?? 0) > 0
/** A tool with no sync to start that still says how fresh an account's data is: wa, through its serve. */
export const freshHere = (t: CatalogTool) =>
  !syncsHere(t) && t.sync?.lastShape === "serverStatus" && t.sync.last !== null
/** Whether an account's sync can run on a timer from here. */
export const syncSchedules = (t: CatalogTool) => (t.sync?.schedule ?? null) !== null && syncNeedsProfile(t)
export const syncNeedsProfile = (t: CatalogTool) => t.sync?.run?.includes("{profile}") ?? false

export const signInMethods = (t: CatalogTool) => t.signIn?.methods ?? []

export type BotSource = NonNullable<CatalogTool["bot"]>

export function setupCommand(t: CatalogTool, profile: string | null): string | null {
  if (!t.setup) return null
  const args = t.setup.map((a) => (a === "{profile}" ? (profile ?? "<profile>") : a))
  return [commandOf(t), ...args].join(" ")
}

export function doctorCommand(t: CatalogTool, profile: string | null): string {
  const args = t.doctor.map((a) => (a === "{profile}" ? (profile ?? "<profile>") : a))
  return [commandOf(t), ...args].join(" ")
}

export type SettingsSource = NonNullable<CatalogTool["settings"]>
export type PermissionGroup = NonNullable<CatalogTool["permissions"]>["groups"][number]

export const doctorNeedsProfile = (t: CatalogTool) => t.doctor.includes("{profile}")

const PROFILE_NAME = /^[A-Za-z0-9._-]{1,64}$/
export const isValidProfile = (name: string) =>
  PROFILE_NAME.test(name) && !name.startsWith("-") && !name.startsWith(".")

/** The command line a catalog template runs, for showing before the owner confirms it. */
export function catalogCommand(t: CatalogTool, args: readonly string[], fill: Record<string, string>): string {
  return [commandOf(t), ...args.map((a) => (/^\{\w+\}$/.test(a) ? (fill[a.slice(1, -1)] ?? a) : a))].join(" ")
}

/** The command a person types for a tool; `bin` stays the program the app runs and registers. */
export const commandOf = (tool: { bin: string; command?: string | undefined }) => tool.command ?? tool.bin

/** The command for a tool id, or the id itself for a tool this app does not list. */
export const commandOfId = (id: string) => {
  const tool = findTool(id)
  return tool ? commandOf(tool) : id
}

/** The command for a program name a tool reported, such as `wcat-files` in a store check. */
export const commandOfBin = (bin: string) => {
  const tool = toolByBin(bin)
  return tool ? commandOf(tool) : bin
}

/** The tool a profile's app word names (`tg` in `tg work`): Memo records profiles by the program's name. */
export const toolByBin = (bin: string) => tools.find((t) => t.bin === bin && !t.partOf)
