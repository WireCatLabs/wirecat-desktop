use serde::Deserialize;
use std::sync::{OnceLock, RwLock};

const CATALOG_JSON: &str = include_str!("../../catalog/tools.json");

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    pub tools: Vec<Tool>,
    pub shared_storage: Storage,
    /// Community tools added from `community.rs`, as written, and the entries it left out.
    #[serde(skip)]
    pub extra: crate::community::Extra,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tool {
    pub id: String,
    pub bin: String,
    pub package: String,
    /// The package this one took over, whose program the owner may still have: the switch removes it (`install.rs`).
    #[serde(default)]
    pub replaces: Option<Replaced>,
    /// The name its MCP server is registered under in an agent, when it is not `bin` (`mcp.rs`).
    #[serde(default)]
    pub mcp_name: Option<String>,
    /// The GitHub repository whose release workflow must have built the npm package (`provenance.rs`); empty only for
    /// an own tool whose repository is private or outside GitHub.
    #[serde(default, deserialize_with = "null_as_empty")]
    pub repo: String,
    /// An own tool's record from its review and first add (`own_tools.rs`).
    #[serde(default)]
    pub own: Option<OwnRecord>,
    /// Compiled in, the signed list, or the owner's own file; set by `community.rs`, never read from an entry.
    #[serde(skip)]
    pub source: crate::community::Source,
    /// Added from the signed list, official or community: an own entry that takes its name is told it is now listed.
    #[serde(skip)]
    pub listed: bool,
    /// Installed by a feature and never listed: `WireCat`'s own Tailscale connection.
    #[serde(default)]
    pub helper: bool,
    pub profiles: Option<ProfileSource>,
    pub doctor: Vec<String>,
    pub runs: Option<RunsSource>,
    /// The tool's own Lucene search of its local store for one profile (`search.rs`).
    pub search: Option<SearchSource>,
    /// The messengers' own counts of what they stored, for the Analytics page (`analytics.rs`).
    #[serde(default)]
    pub stats: Option<StatsSource>,
    /// Aggregates for the Analytics page by name (`responses`, `meetings`, `mail`…); a tool too old for one answers
    /// "unknown command" and the page says which update brings it.
    #[serde(default)]
    pub aggregates: std::collections::BTreeMap<String, AggregateSource>,
    pub setup: Option<Vec<String>>,
    pub sign_in: Option<SignInSource>,
    /// A bot of the messenger's own Bot API beside the personal account, connected with its token (`bots.rs`).
    #[serde(default)]
    pub bot: Option<crate::bots::BotSource>,
    pub storage: Storage,
    pub settings: Option<SettingsSource>,
    /// Only for tools whose `config show` reports `permissions` levels.
    pub permissions: Option<PermissionsSource>,
    pub skill: Option<SkillSource>,
    /// The HTTP MCP server for browser apps, run in the background by the tool itself; zoom serves none.
    pub mcp_server: Option<McpServerSource>,
    /// Only memo: the version its Memory page commands (`memory.rs`) need.
    pub memory: Option<MemorySource>,
    pub tasks: Option<TasksSource>,
    /// The Tasks page's lowest memo: below it the page offers the update instead of a read.
    #[serde(default)]
    pub task_board: Option<TaskBoardSource>,
    /// The Clients page's lowest memo, the first whose `pipelines show` sums each stage per currency.
    #[serde(default)]
    pub crm_board: Option<CrmBoardSource>,
    /// A CRM's own CLI: the Clients board moves that CRM's cards and switches its sync scope through it.
    #[serde(default)]
    pub crm: Option<CrmSource>,
    /// A tool that records calls or meetings: a client's call opens here, by cli-core's provider name (`calls.rs`).
    #[serde(default)]
    pub meetings: Option<MeetingsSource>,
    /// Only memo: the People page's lowest memo (`people.rs`); below it the page offers the update instead of a read.
    #[serde(default)]
    pub people: Option<PeopleSource>,
    /// Only memo: the Documents page's lowest memo (`documents.rs`); below it the page offers the update.
    #[serde(default)]
    pub documents: Option<crate::documents::DocumentsSource>,
    /// Only memo: the Meetings page's lowest memo (`meetings.rs`), the first with `meetings list --order`.
    #[serde(default)]
    pub meetings_page: Option<crate::meetings::MeetingsPageSource>,
    /// Only memo: the first-run card's notes folders, notes sync and search model (`notes_setup.rs`).
    #[serde(default)]
    pub notes_setup: Option<crate::notes_setup::NotesSetupSource>,
    /// Only memo: what its `digest add|edit` take from which version on (`digest_book.rs`).
    #[serde(default)]
    pub digests: Option<crate::digest_book::DigestsSource>,
    /// Only memo: its own `models consents`, which turn search rewriting by a hosted model on and off (`enrichment.rs`).
    #[serde(default)]
    pub enrichment: Option<crate::enrichment::EnrichmentSource>,
    /// Only memo: its own `models search-consents` and `search all --harder`, a hosted model reordering one search's
    /// first hits (`search_harder.rs`).
    #[serde(default)]
    pub search_harder: Option<crate::search_harder::SearchHarderSource>,
    /// Only memo: its `search all` over every kind at once, for the quick search window (`quick_search.rs`).
    #[serde(default)]
    pub quick_search: Option<crate::quick_search::QuickSearchSource>,
    /// Only memo: its own `models local-only`, one switch that keeps every model call on this computer
    /// (`local_only.rs`).
    #[serde(default)]
    pub local_only: Option<crate::local_only::LocalOnlySource>,
    /// Only memo: its own `models picture-reading`, whether the owner's coding agent may read a picture's text
    /// (`picture_reading.rs`).
    #[serde(default)]
    pub picture_reading: Option<crate::picture_reading::PictureReadingSource>,
    /// The messengers: `images read`, one picture of a message read by that agent (`attachments.rs`).
    #[serde(default)]
    pub images_read: Option<crate::attachments::ImagesReadSource>,
    /// drive, notion and ydisk: the tool's own listing of folders or pages, to choose the ones it imports
    /// (`drive_folders.rs`).
    #[serde(default)]
    pub folder_picker: Option<crate::drive_folders::FolderPickerSource>,
    /// Only email: mail-cli's own `rules list` for one mailbox, shown read only (`mail_rules.rs`).
    #[serde(default)]
    pub mail_rules: Option<crate::mail_rules::MailRulesSource>,
    /// Only email: mail-cli's own `inbox`, new mail sorted by the AI model, read and run per account and on a timer
    /// (`mail_inbox.rs`, `sync_schedule.rs`).
    #[serde(default)]
    pub mail_inbox: Option<crate::mail_inbox::MailInboxSource>,
    /// The tool's own sync and where it says when the last one ended; `run` is `None` when it has none to start.
    pub sync: Option<crate::sync::SyncSource>,
    /// The messengers' `serve` in the background, which keeps the archive current between syncs.
    #[serde(default)]
    pub background: Option<crate::background::BackgroundSource>,
    /// Only email: memo's scheduled agent that reads new mail and proposes tasks, invoices and facts.
    #[serde(default)]
    pub mail_agent: Option<crate::mail_agent::MailAgentSource>,
    /// Another tool's id when this one is a part of its package: same `bin`, `package` and `storage`.
    pub part_of: Option<String>,
    pub name: String,
    /// Read-only listings of one profile's stored chats and contacts, without connecting (`--offline`); their titles
    /// and names are masked in doctor output and bug reports (`names.rs`). Only the messengers keep such names.
    #[serde(default)]
    pub names: Option<Vec<Vec<String>>>,
    /// `store info` of the shared store. tg, max and wa answer it; zm, drive and memo from their release on cli-core
    /// with WireCatLabs/cli-core#1973, and an older one says "unknown command".
    pub store_info: Option<Vec<String>>,
    /// `store tables list`: every table with its kind and rows; `store_table_sizes` adds sizes and reads the whole file.
    pub store_tables: Option<Vec<String>>,
    pub store_table_sizes: Option<Vec<String>>,
    /// `store check`: integrity and the other health checks; a minute or more on a large archive.
    pub store_check: Option<Vec<String>>,
    /// `store backup {file}`: a consistent copy of the store into a new file, while it is in use.
    pub store_backup: Option<Vec<String>>,
    /// `store backup --encrypt {file}`: the copy compressed and sealed with a password the tool reads from stdin.
    pub store_backup_encrypted: Option<Vec<String>>,
    /// `store reset --dry-run`: every table a reset would empty; a tool older than it answers without `tables`.
    pub store_reset_preview: Option<Vec<String>>,
    /// `store reset` with no backup beside the store: the app makes its own first, when the owner keeps it.
    pub store_reset: Option<Vec<String>>,
    /// `config repair`: the tool mends a settings file whose JSON is broken only in its syntax, after a backup, or
    /// refuses. Offered only where `doctor` names it as the fix, which it does only when the repair would succeed.
    #[serde(default)]
    pub config_repair: Option<Vec<String>>,
    /// `store recover`: what is damaged in the shared store and the steps that recover it; changes nothing.
    #[serde(default)]
    pub store_recover: Option<Vec<String>>,
    /// Removing one account with the tool's own commands (`account.rs`); none for a tool that has no sign-out.
    #[serde(default)]
    pub account_remove: Option<crate::account::AccountRemoveSource>,
}

/// npm refuses a program another package installed, and the old program would keep running beside the new one.
#[derive(Debug, Deserialize)]
pub struct Replaced {
    pub package: String,
    pub bin: String,
}

/// Only `preexisting` is read here: the data folders that existed before the app added the tool, keyed by path, which
/// Delete data never touches (`storage.rs`).
#[derive(Debug, Deserialize, Default)]
pub struct OwnRecord {
    #[serde(default)]
    pub preexisting: std::collections::BTreeMap<String, bool>,
}

/// The rest of `signIn` is text for the interface.
#[derive(Debug, Deserialize)]
pub struct SignInSource {
    /// Only zm: the tool's own description of the Zoom app the owner makes first (`zoom_app.rs`); no profile.
    #[serde(default, rename = "appSetup")]
    pub app_setup: Option<Vec<String>>,
    /// Sign-ins the app runs in its own window: off a terminal the tool prints each step as a JSON line on stderr
    /// (`qr`, `open_url`, `pairing_code`, `needs`, `progress`) and, with `--answer-stdin`, reads each answer on stdin.
    #[serde(default)]
    pub methods: Vec<SignInMethod>,
    /// The tool's `session status`. b24's says which portal each profile is signed in to, so a second profile with the
    /// same webhook is refused before it runs (never the address itself); drive's and gcal's say whether the sign-in
    /// reads only (gcal's through its scopes, `signin::calendar_access`).
    #[serde(default)]
    pub identity: Option<Vec<String>>,
    /// The flag that makes `identity` ask the portal whose webhook it is.
    #[serde(default, rename = "identityCheck")]
    pub identity_check: Option<String>,
}

/// What the owner types before the run starts goes in as the flag or variable named here, never through a shell.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SignInMethod {
    pub id: String,
    pub label: String,
    pub words: Vec<String>,
    /// The flag that takes the mail address of a new profile (mail's `--address`).
    #[serde(default)]
    pub address: Option<String>,
    /// The variable the tool reads an app password from; a flag would show it in the process list.
    #[serde(default)]
    pub password: Option<String>,
    /// The flag that takes the owner's own OAuth client JSON (WC-SECR-25), written to a private file for the run.
    #[serde(default)]
    pub client_file: Option<String>,
    /// The words that make a new profile sign in by OAuth with the tool's own app (mail's `--method oauth`).
    #[serde(default)]
    pub oauth: Option<Vec<String>>,
    /// The words that make the sign-in ask the provider for reading only (drive's and gcal's `--access read`), from
    /// `readOnlyMinVersion`; without them the tool asks for changes too.
    #[serde(default)]
    pub read_only: Option<Vec<String>>,
    #[serde(default)]
    pub read_only_min_version: Option<String>,
    /// The typed secret is the tool's whole stdin, closed after it: b24 reads its webhook address, or its local
    /// application's key, until EOF; pbx reads a CDR database's password.
    #[serde(default)]
    pub stdin: bool,
    /// The flag that takes the portal a local application signs in to (b24's `--portal`).
    #[serde(default)]
    pub portal: Option<String>,
    /// The flag that takes that application's id (b24's `--client-id`); its key goes on stdin, never as a flag.
    #[serde(default)]
    pub app_id: Option<String>,
    /// The flags for the site and the user name of a sign-in with an application password (cli-core's `app-password`
    /// preset: `--site`, `--login`); the password itself goes on stdin.
    #[serde(default)]
    pub site: Option<String>,
    #[serde(default)]
    pub login: Option<String>,
    /// The flag that takes the user or organization the sign-in reads (cli-core's token `owner`, `--owner`): required
    /// unless the method is a device sign-in, whose tool lists the owners to choose from when it needs one.
    #[serde(default)]
    pub owner: Option<String>,
    /// `device`: the tool shows a one-time code and the page to enter it on (cli-core's device flow).
    #[serde(default)]
    pub kind: Option<String>,
}

impl SignInMethod {
    pub fn is_device(&self) -> bool {
        self.kind.as_deref() == Some("device")
    }
}

/// `commands` lists every command with its effects and, from cli-core 0.408, whether the profile may run it.
#[derive(Debug, Deserialize)]
pub struct PermissionsSource {
    pub commands: Vec<String>,
}

/// The tool's own skill commands; `{target}` is a validated install place.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillSource {
    pub status: Vec<String>,
    pub install: Vec<String>,
    /// A doctor whose JSON lists `item.skills[]`, asked when the CLI has no `skill status` yet.
    pub doctor_skills: Option<Vec<String>>,
    /// The SKILL.md this version ships, as `{name, content}`.
    pub show: Vec<String>,
}

/// `{port}` and `{url}` are filled only after `mcp_server.rs` validated them.
#[derive(Debug, Deserialize)]
pub struct McpServerSource {
    /// The port the guide offers; one per tool, so two servers never collide (`community.rs` checks it).
    #[serde(default)]
    pub port: Option<u64>,
    pub start: Vec<String>,
    pub stop: Vec<String>,
    pub status: Vec<String>,
    pub revoke: Vec<String>,
    /// `mcp config`, the entry a desktop app pastes; only the messenger CLIs print one.
    pub config: Option<Vec<String>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemorySource {
    pub min_version: String,
    /// The first memo with `facts revoke`; below it an accepted fact that is not a decision has no way back.
    #[serde(default)]
    pub revoke_min_version: Option<String>,
    /// `actions edit`: the owner changes a waiting finding before deciding it.
    #[serde(default)]
    pub findings_edit: Option<crate::enrichment::Gate>,
}

/// `{task}` is a validated task id or key; `release` names the owner as holder, who may release any claim.
#[derive(Debug, Deserialize)]
pub struct TasksSource {
    pub list: Vec<String>,
    pub release: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskBoardSource {
    pub min_version: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrmBoardSource {
    pub min_version: String,
    /// `tasks list 'related:"deal:<id>"'` (also `lead:` and `organization:`): a deal's and a company's own tasks.
    #[serde(default)]
    pub related_tasks: Option<crate::enrichment::Gate>,
}

/// `{profile}` is the one the owner chose, `{id}` the stored meeting's number as cli-core's `meeting_id` gives it.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MeetingsSource {
    /// cli-core's provider name on the meetings this tool saves (`zoom`, `asterisk`).
    pub provider: String,
    pub show: Vec<String>,
    pub transcript: Vec<String>,
}

/// `{profile}` is the one the owner chose, `{ref}` a validated `deal:<id>` or `lead:<id>`, `{stage}` a validated stage
/// name of the card's own pipeline.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrmSource {
    /// The `provider` memo names on the CRM's accounts and on `writes_with`.
    pub provider: String,
    /// The first release that ships `contracts/wirecat.json`; below it the board keeps this CRM's cards read only.
    pub min_version: String,
    /// Absent for a CRM its CLI only reads (Attio): the board keeps its cards read only.
    #[serde(default)]
    pub move_deal: Option<Vec<String>>,
    /// Absent for a CRM with no leads apart from its deals (amoCRM).
    #[serde(default)]
    pub move_lead: Option<Vec<String>>,
    /// One card with its people's calls (`meetings`, cli-core 0.650.0 and later); `{ref}` as for a move.
    #[serde(default)]
    pub show_deal: Option<Vec<String>>,
    #[serde(default)]
    pub show_lead: Option<Vec<String>>,
    pub scope: CrmScopeSource,
    /// A CRM whose key belongs to the account, not a user (`HubSpot`): who in it the owner is (`crm_owner.rs`).
    #[serde(default)]
    pub owner: Option<crate::crm_owner::CrmOwnerSource>,
}

/// `{setting}` is `crm.<provider>:<account>` and `.scope`, built from a validated account; `{value}` is `mine` or `all`.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrmScopeSource {
    /// The first release with the `scope` setting; absent until one is released, and the switch stays off.
    #[serde(default)]
    pub min_version: Option<String>,
    pub show: Vec<String>,
    pub set: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PeopleSource {
    pub min_version: String,
    /// `people resolve <id> company --mailbox <address>`: a company's address on a match that is not about a shared
    /// mailbox, such as one by name.
    #[serde(default)]
    pub company_mailbox: Option<crate::enrichment::Gate>,
    /// `people resolve <id> organization`: the people of a match are one company's own mailboxes.
    #[serde(default)]
    pub one_company: Option<crate::enrichment::Gate>,
    /// Agents merge on strong evidence: `people review --brief` carries each match's strength, `--kind merged` lists them.
    #[serde(default)]
    pub agent_merges: Option<crate::enrichment::Gate>,
    /// `bots list` and `bots show`: bots apart from people (cli-core #3356, cli-memo #899).
    #[serde(default)]
    pub sender_bots: Option<crate::enrichment::Gate>,
}

/// The tool's own run-log commands; `{run}` is a validated run id.
#[derive(Debug, Deserialize)]
pub struct RunsSource {
    pub list: Vec<String>,
    pub show: Vec<String>,
}

/// `{profile}`, `{query}`, `{limit}` and `{page}` are filled in `search.rs`; a template without `{page}` does not page.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchSource {
    pub args: Vec<String>,
    /// Before this version the tool's search by meaning ignored field filters, so `--exact` keeps it off (BUG-35).
    pub exact_below: Option<String>,
    pub shape: SearchShape,
    /// Read-only lists whose items name a field's values, such as chats for `chat:`; `key` is the item's field.
    #[serde(default)]
    pub values: std::collections::BTreeMap<String, ValuesSource>,
    /// What surrounds one hit, read from the local store: `{ref}` is the hit's ref, `{refId}` its last part.
    pub context: Option<ContextSource>,
    /// `messages`, `meetings`, `documents`, `notes` or `mail`.
    pub what: String,
    /// The keys a query may use; what an agent is told when it writes a query from the owner's words.
    #[serde(default)]
    pub fields: Vec<SearchField>,
}

/// `{profile}`, `{by}`, `{timezone}`, `{limit}` and `{query}` are filled by `analytics.rs` from validated values.
#[derive(Debug, Deserialize)]
pub struct StatsSource {
    pub messages: Vec<String>,
}

/// `date` is the query field the period applies to; `None` when the command takes no period.
#[derive(Debug, Deserialize)]
pub struct AggregateSource {
    pub args: Vec<String>,
    pub date: Option<String>,
    /// The tool's first version with this command; below it the page says which update brings it.
    #[serde(default, rename = "minVersion")]
    pub min_version: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct SearchField {
    pub name: String,
    pub example: String,
    /// A closed list of values, or the name of a list read from the store (`chats`), which never leaves the computer.
    pub values: Option<serde_json::Value>,
}

#[derive(Debug, Deserialize)]
pub struct ContextSource {
    pub args: Vec<String>,
}

/// `key` is the item field a query names the value by (a chat's id names exactly one chat); `label` and `detail`
/// (JSON pointers) are what the row shows, such as the chat's title and @username.
#[derive(Debug, Deserialize)]
pub struct ValuesSource {
    pub args: Vec<String>,
    pub key: String,
    pub label: Option<String>,
    pub detail: Option<String>,
}

#[derive(Debug, Deserialize, Clone, Copy, PartialEq, Eq)]
pub enum SearchShape {
    #[serde(rename = "items")]
    Items,
    /// drive: `item.hits`, and no word on further pages.
    #[serde(rename = "item.hits")]
    ItemHits,
}

/// The tool's own settings commands; saving always goes through `set`/`unset` so the CLI validates each value.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsSource {
    pub show: Vec<String>,
    pub set: Vec<String>,
    pub unset: Option<Vec<String>>,
    pub shape: SettingsShape,
    /// False when one file holds the settings for every profile, so no profile is chosen.
    pub per_profile: bool,
    /// Whether `set --defaults` changes what every profile gets.
    pub defaults: bool,
    /// For a flat `show`: its key → the key `set` takes. Only these are settings.
    pub keys: Option<std::collections::BTreeMap<String, String>>,
    /// Shown, but `config set` refuses them or they are not settings.
    pub read_only: Vec<String>,
}

#[derive(Debug, Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum SettingsShape {
    /// `item.settings[]` and `item.store_settings[]`, each with `setting`, `value`, `from`.
    Rows,
    /// `item.<key>` for the keys the catalog lists.
    Flat,
    /// The file itself: `item.defaults` and `item.profiles.<name>`.
    Profiles,
}

/// The folder name and environment prefix a tool passes to cli-base's `resolvePaths`.
#[derive(Debug, Deserialize, PartialEq, Eq)]
pub struct Storage {
    pub app: String,
    pub env: String,
}

#[derive(Debug, Deserialize)]
pub struct ProfileSource {
    pub args: Vec<String>,
    pub shape: String,
}

/// An own entry writes `"repo": null` (the interface needs every key); Rust reads it as no repository.
fn null_as_empty<'de, D: serde::Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    Ok(Option::<String>::deserialize(d)?.unwrap_or_default())
}

/// Each load is leaked rather than replaced in place: a `&'static Tool` handed out before a reload (a running install,
/// a sync) must stay valid, and a reload happens only when the owner adds or removes a tool.
static CATALOG: OnceLock<RwLock<&'static Catalog>> = OnceLock::new();

fn load() -> &'static Catalog {
    let mut raw: serde_json::Value = serde_json::from_str(CATALOG_JSON).expect("catalog/tools.json is valid");
    let described = raw["tools"].as_array_mut().map_or_else(Vec::new, |t| crate::described::apply_kept(t));
    let mut catalog: Catalog = serde_json::from_value(raw).expect("catalog/tools.json is valid");
    if let Some((tools, extra)) = crate::community::load(&catalog) {
        catalog.tools.extend(tools);
        catalog.extra = extra;
    }
    let source = crate::community::Source::Official;
    catalog.extra.tools.extend(described.into_iter().map(|entry| crate::community::ExtraTool { source, entry }));
    Box::leak(Box::new(catalog))
}

pub fn catalog() -> &'static Catalog {
    *CATALOG.get_or_init(|| RwLock::new(load())).read().unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// Reads the community and own tools and the official tools' own descriptions again, so a tool the owner added,
/// removed or updated is there without a restart.
/// The write lock is taken before the files are read, so two reloads cannot finish in the wrong order.
pub fn reload() {
    let lock = CATALOG.get_or_init(|| RwLock::new(load()));
    let mut current = lock.write().unwrap_or_else(std::sync::PoisonError::into_inner);
    *current = load();
}

pub fn tool(id: &str) -> Result<&'static Tool, String> {
    catalog().tools.iter().find(|t| t.id == id).ok_or_else(|| format!("unknown tool: {id}"))
}

/// The tool that owns the package: installing, updating and uninstalling act on it once for all its parts.
pub fn owner(tool: &'static Tool) -> &'static Tool {
    tool.part_of.as_deref().and_then(|id| self::tool(id).ok()).unwrap_or(tool)
}

/// Profiles come from the user and end up as process arguments, so only plain names pass.
pub fn validate_profile(profile: &str) -> Result<(), String> {
    let ok = !profile.is_empty()
        && profile.len() <= 64
        && !profile.starts_with('-')
        // `.` and `..` are folder names to anything that builds a path from the profile.
        && !profile.starts_with('.')
        && profile.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'));
    if ok { Ok(()) } else { Err(format!("not a valid profile name: {profile}")) }
}

pub fn with_profile(args: &[String], profile: Option<&str>) -> Result<Vec<String>, String> {
    args.iter()
        .map(|a| match (a.as_str(), profile) {
            ("{profile}", Some(p)) => {
                validate_profile(p)?;
                Ok(p.to_string())
            }
            ("{profile}", None) => Err("this command needs a profile".to_string()),
            _ => Ok(a.clone()),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_catalog_entry_parses() {
        assert_eq!(catalog().tools.len(), 20);
    }

    #[test]
    fn every_package_is_built_in_a_wirecat_repository() {
        for t in &catalog().tools {
            let name = t.repo.strip_prefix("https://github.com/WireCatLabs/").unwrap_or_default();
            assert!(!name.is_empty() && !name.contains(['/', '@']), "{}: {}", t.id, t.repo);
        }
    }

    #[test]
    fn a_part_shares_its_owners_package() {
        for part in catalog().tools.iter().filter(|t| t.part_of.is_some()) {
            let owner = owner(part);
            assert_ne!(owner.id, part.id, "{} names an unknown owner", part.id);
            assert!(owner.part_of.is_none(), "{} is part of a part", part.id);
            assert_eq!((&owner.bin, &owner.package, &owner.storage), (&part.bin, &part.package, &part.storage));
        }
        assert_eq!(owner(tool("tg").unwrap()).id, "tg");
    }

    #[test]
    fn rejects_flag_like_and_shell_profiles() {
        assert!(validate_profile("personal").is_ok());
        assert!(validate_profile("--help").is_err());
        assert!(validate_profile("a;rm").is_err());
        assert!(validate_profile("").is_err());
        for dotted in [".", "..", ".hidden"] {
            assert!(validate_profile(dotted).is_err(), "{dotted}");
        }
        assert!(validate_profile("work.2").is_ok());
    }

    #[test]
    fn substitutes_profile() {
        let args = vec!["{profile}".to_string(), "doctor".to_string()];
        assert_eq!(with_profile(&args, Some("work")).unwrap(), vec!["work", "doctor"]);
        assert!(with_profile(&args, None).is_err());
    }

    /// Desktop's runs keep only failures, so a probe the app repeats on every page would fill the owner's run history
    /// with the same failure (59 `mcp server status` in tg's). What the owner starts stays recorded.
    #[test]
    fn every_read_the_app_asks_on_its_own_is_left_out_of_the_run_history() {
        for t in &catalog().tools {
            let mut reads: Vec<&Vec<String>> = Vec::new();
            reads.extend(t.profiles.as_ref().map(|p| &p.args));
            reads.extend(t.runs.as_ref().into_iter().flat_map(|r| [&r.list, &r.show]));
            reads.extend(t.skill.as_ref().into_iter().flat_map(|s| [&s.status, &s.show]));
            reads.extend(t.skill.as_ref().and_then(|s| s.doctor_skills.as_ref()));
            reads.extend(t.mcp_server.as_ref().map(|m| &m.status));
            reads.extend(t.mcp_server.as_ref().and_then(|m| m.config.as_ref()));
            reads.extend(t.tasks.as_ref().map(|s| &s.list));
            reads.extend(t.background.as_ref().map(|b| &b.status));
            reads.extend(t.sync.as_ref().and_then(|s| s.last.as_ref()));
            reads.extend(t.settings.as_ref().map(|s| &s.show));
            reads.extend(t.permissions.as_ref().map(|p| &p.commands));
            reads.extend(
                [&t.store_info, &t.store_tables, &t.store_table_sizes, &t.store_reset_preview, &t.store_recover]
                    .into_iter()
                    .flatten(),
            );
            for args in reads {
                assert!(args.iter().any(|a| a == "--no-record"), "{}: {args:?}", t.id);
            }
        }
    }

    /// The app runs tools with `WIRECAT_CALLER=desktop`, and cli-core then keeps a run that succeeded only when the
    /// command says `--record`; without it the owner's Logs page showed only the failures of what he started.
    #[test]
    fn what_the_owner_starts_is_recorded() {
        for t in &catalog().tools {
            let starts = [
                Some(&t.doctor),
                t.sync.as_ref().and_then(|s| s.run.as_ref()),
                t.store_check.as_ref(),
                t.store_backup.as_ref(),
                t.store_backup_encrypted.as_ref(),
                t.store_reset.as_ref(),
                t.config_repair.as_ref(),
            ];
            // A helper has no doctor: an empty list is no command.
            for args in starts.into_iter().flatten().filter(|a| !a.is_empty()) {
                assert!(args.iter().any(|a| a == "--record"), "{}: {args:?}", t.id);
            }
        }
    }
}
