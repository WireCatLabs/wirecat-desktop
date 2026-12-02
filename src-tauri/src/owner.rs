//! Settings "Your data" and the Clients card "Which company is yours?" (cli-private#565 §4.4): wcat's `owner show`,
//! `owner update` and `owner organizations add|update` (`owner companies` before wcat 3.10.9), `organizations rename`
//! and `list`, and the files CLI's `sources add|remove` and `import --subject` for the files and folders about the
//! owner or a company. Every write passes `--from-app`: the owner clicked, so wcat records it as his. The about texts go
//! on stdin, never on the command line. A file or folder path comes only from the system's own window or from wcat's
//! answer, never from the interface.

use crate::catalog::Tool;
use crate::skills::{body, call, call_with_input, failure, reason};
use crate::{run, tools};
use serde::Serialize;
use serde_json::Value;
use std::path::Path;
use std::time::Duration;

const READ: Duration = Duration::from_secs(30);
const WRITE: Duration = Duration::from_secs(60);
/// A folder of PDFs and Word files is read on this computer, which takes minutes for a large one.
const IMPORT: Duration = Duration::from_mins(15);
const QUIET: [&str; 2] = ["--json", "--no-record"];
const FROM_APP: &str = "--from-app";
/// The first files CLI whose `import` takes `--subject` (files-cli#37).
const FILES_SUBJECT: &str = "0.6.2";
/// The first wcat with `owner organizations`, whose `update` takes `--remove-domain`; before it the group was
/// `owner companies`, which that wcat still takes, hidden.
const WCAT_ORGANIZATIONS: &str = "3.10.9";
const MAX_NAME: usize = 200;
const MAX_TEXT: usize = 200_000;
const MAX_DOMAIN: usize = 253;
const MAX_POSITION: usize = 120;
const MAX_FOUND: usize = 20;
const MAX_SEARCH: usize = 100;
const ROLES: [&str; 3] = ["owner", "founder", "employee"];

/// wcat's and files' refusals the page words itself; anything else reaches it in the tool's words, masked.
const WORDED: [&str; 4] =
    ["organization.domain-free-mail", "organization.domain-held", "organization.ambiguous", "organization.not-found"];
/// `--revision` no longer names the text's revision: someone changed it since the page read it.
pub const STALE: &str = "owner.stale";
/// The folder `files import` was given is gone from this computer.
pub const FOLDER_GONE: &str = "owner.folder-gone";

#[derive(specta::Type, Serialize, Debug, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OwnerText {
    #[serde(rename = "ref")]
    pub reference: String,
    pub text: String,
    pub revision: u32,
    /// wcat cut a text over 20 000 characters; saving the cut one would lose the rest, so the page does not offer it.
    pub truncated: bool,
}

#[derive(specta::Type, Serialize, Debug, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OwnerFile {
    #[serde(rename = "ref")]
    pub reference: String,
    pub title: Option<String>,
    /// `copy` when files keeps a copy of the file, `text` when only its text.
    pub kept: String,
}

#[derive(specta::Type, Serialize, Debug, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OwnerFolder {
    /// `import:<name>`, the account files keeps the folder's documents under.
    pub source: String,
    pub path: Option<String>,
    pub documents: u32,
    pub imported_at: Option<String>,
}

#[derive(specta::Type, Serialize, Debug, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OwnCompany {
    #[serde(rename = "ref")]
    pub reference: String,
    pub name: String,
    /// `owner` when the owner said it, `crm` when a CRM reported it.
    pub own_by: Option<String>,
    pub domains: Vec<String>,
    pub role: Option<String>,
    pub position: Option<String>,
    pub about: Option<OwnerText>,
    pub files: Vec<OwnerFile>,
    pub folders: Vec<OwnerFolder>,
}

#[derive(specta::Type, Serialize, Debug, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OwnerProfile {
    /// `person:<id>`, the owner's own row.
    #[serde(rename = "ref")]
    pub reference: String,
    pub name: Option<String>,
    pub about: Option<OwnerText>,
    pub files: Vec<OwnerFile>,
    pub folders: Vec<OwnerFolder>,
    /// By id; the page edits the first and lists the others.
    pub companies: Vec<OwnCompany>,
}

/// Whether the files CLI is here to add files and read folders, and new enough to tie a folder to someone.
#[derive(specta::Type, Serialize, Debug, PartialEq, Clone)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum FilesTool {
    Missing,
    Old { version: Option<String> },
    Ready,
}

#[derive(specta::Type, Serialize, Debug, PartialEq, Clone)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum OwnerRead {
    Missing,
    /// The installed wcat has no `owner` command yet.
    Old {
        version: Option<String>,
    },
    Ready {
        profile: Box<OwnerProfile>,
        files: FilesTool,
        /// The installed wcat takes a domain back (`owner organizations update --remove-domain`).
        #[serde(rename = "domainsRemovable")]
        domains_removable: bool,
    },
}

#[derive(specta::Type, Serialize, Debug, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct FoundOrganization {
    #[serde(rename = "ref")]
    pub reference: String,
    pub name: String,
}

#[derive(specta::Type, Serialize, Debug, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct FoundOrganizations {
    pub items: Vec<FoundOrganization>,
    /// More matched than the list shows: the owner types more of the name.
    pub more: bool,
}

/// What the page asks to change about one of the owner's companies; `None` leaves it as it is.
#[derive(specta::Type, serde::Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct CompanyChange {
    #[serde(default)]
    pub domains: Vec<String>,
    /// Domains to take back, as `owner show` listed them.
    #[serde(default)]
    pub removed_domains: Vec<String>,
    pub role: Option<String>,
    pub position: Option<String>,
    pub text: Option<String>,
    pub revision: Option<u32>,
}

/// One run of a CLI: its JSON answer, or its refusal as the page reads it.
type Runner<'a> = dyn Fn(&[String], Option<&str>) -> Result<Value, String> + Sync + 'a;

fn run_tool(tool: &Tool, args: &[String], input: Option<&str>, timeout: Duration) -> Result<Value, String> {
    let (out, json) = match input {
        Some(text) => call_with_input(tool, args, text, timeout)?,
        None => call(tool, args, timeout)?,
    };
    answer(&out, json.as_ref())
}

fn answer(out: &run::Output, json: Option<&Value>) -> Result<Value, String> {
    match json {
        Some(v) if crate::skills::ok(out, v) => Ok(v.clone()),
        j => Err(refusal(out, j)),
    }
}

/// A refusal the page words by its id; any other in the tool's words. A run fed on stdin reaches here too, and wcat's
/// stale-revision message quotes no text, only revision numbers.
fn refusal(out: &run::Output, json: Option<&Value>) -> String {
    let error = json.map(|v| &v["error"]);
    let param = error.and_then(|e| e["param"].as_str().or_else(|| e["details"]["param"].as_str()));
    match reason(json) {
        Some("input.invalid") if param == Some("--revision") => STALE.into(),
        Some("item.not-found") if error.is_some_and(|e| e["details"]["path"].is_string()) => FOLDER_GONE.into(),
        Some(r) if WORDED.contains(&r) => r.to_string(),
        _ => failure(out, json),
    }
}

fn words(parts: &[&str]) -> Vec<String> {
    parts.iter().chain(QUIET.iter()).map(|s| (*s).to_string()).collect()
}

fn write_words(parts: &[&str]) -> Vec<String> {
    parts.iter().chain(std::iter::once(&FROM_APP)).chain(QUIET.iter()).map(|s| (*s).to_string()).collect()
}

fn text(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string)
}

fn owner_text(v: &Value) -> Option<OwnerText> {
    Some(OwnerText {
        reference: text(v, "ref")?,
        text: v["text"].as_str()?.to_string(),
        revision: u32::try_from(v["revision"].as_u64()?).ok()?,
        truncated: v["truncated"].as_bool().unwrap_or(false),
    })
}

fn files_of(v: &Value) -> Vec<OwnerFile> {
    v.as_array()
        .into_iter()
        .flatten()
        .filter_map(|f| {
            Some(OwnerFile {
                reference: text(f, "ref").filter(|r| r.starts_with("document:"))?,
                title: text(f, "title"),
                kept: text(f, "kept").unwrap_or_else(|| "text".into()),
            })
        })
        .collect()
}

fn folders_of(v: &Value) -> Vec<OwnerFolder> {
    v.as_array()
        .into_iter()
        .flatten()
        .filter_map(|f| {
            Some(OwnerFolder {
                source: text(f, "source")?,
                path: text(f, "path"),
                documents: f["documents"].as_u64().and_then(|n| u32::try_from(n).ok()).unwrap_or(0),
                imported_at: text(f, "imported_at"),
            })
        })
        .collect()
}

fn company(v: &Value) -> Option<OwnCompany> {
    Some(OwnCompany {
        reference: text(v, "ref").filter(|r| r.starts_with("organization:"))?,
        name: text(v, "name")?,
        own_by: text(v, "own_by"),
        domains: v["domains"].as_array().into_iter().flatten().filter_map(|d| d.as_str().map(str::to_string)).collect(),
        role: text(v, "role"),
        position: text(v, "position"),
        about: owner_text(&v["about"]),
        files: files_of(&v["files"]),
        folders: folders_of(&v["folders"]),
    })
}

fn profile(v: &Value) -> Option<OwnerProfile> {
    let item = body(v);
    Some(OwnerProfile {
        reference: text(&item["person"], "ref").filter(|r| r.starts_with("person:"))?,
        name: text(&item["person"], "name"),
        about: owner_text(&item["about"]),
        files: files_of(&item["files"]),
        folders: folders_of(&item["folders"]),
        companies: item["companies"].as_array().into_iter().flatten().filter_map(company).collect(),
    })
}

fn shown(v: &Value) -> Result<OwnerProfile, String> {
    profile(v).ok_or_else(|| "wcat's answer about you could not be read.".into())
}

fn single_line(what: &str, s: &str, most: usize) -> Result<String, String> {
    let t = s.trim();
    if t.is_empty() || t.chars().count() > most || t.chars().any(char::is_control) {
        return Err(format!("not a {what}"));
    }
    Ok(t.to_string())
}

fn numbered<'a>(s: &'a str, kind: &str) -> Option<&'a str> {
    let id = s.strip_prefix(kind)?.strip_prefix(':')?;
    let ok = !id.is_empty() && id.len() <= 15 && !id.starts_with('0') && id.bytes().all(|b| b.is_ascii_digit());
    ok.then_some(s)
}

pub fn organization(s: &str) -> Result<&str, String> {
    numbered(s, "organization").ok_or_else(|| format!("not an organization: {s}"))
}

/// Whom a file or folder tells about: the owner or one of his companies.
pub fn subject(s: &str) -> Result<&str, String> {
    numbered(s, "person").or_else(|| numbered(s, "organization")).ok_or_else(|| format!("not a subject: {s}"))
}

fn document(s: &str) -> Result<&str, String> {
    numbered(s, "document").ok_or_else(|| format!("not a document: {s}"))
}

fn domain(s: &str) -> Result<String, String> {
    let d = s.trim().trim_end_matches('.').to_lowercase();
    let ok = d.len() <= MAX_DOMAIN
        && d.contains('.')
        && d.split('.').all(|l| {
            !l.is_empty()
                && !l.starts_with('-')
                && !l.ends_with('-')
                && l.chars().all(|c| c.is_alphanumeric() || c == '-')
        });
    if ok { Ok(d) } else { Err(format!("not a domain: {s}")) }
}

/// The folder's own name as an account word: `import:organization-12-northwind-docs`. The subject keeps two folders
/// of one name apart when they are about different people or companies.
fn folder_account(subject: &str, folder: &Path) -> String {
    let base: String = folder
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or_default()
        .to_lowercase()
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { '-' })
        .collect();
    let slug: String =
        base.split('-').filter(|p| !p.is_empty()).collect::<Vec<_>>().join("-").chars().take(40).collect();
    let slug = slug.trim_end_matches('-');
    let who = subject.replace(':', "-");
    if slug.is_empty() { format!("import:{who}-docs") } else { format!("import:{who}-{slug}") }
}

fn path_word(path: &Path) -> Result<String, String> {
    path.to_str()
        .filter(|p| path.is_absolute() && !p.chars().any(char::is_control))
        .map(str::to_string)
        .ok_or_else(|| "This folder's name cannot be read. Rename it, then choose it again.".into())
}

fn memo() -> Result<&'static Tool, String> {
    crate::catalog::tool("memo")
}

fn files() -> Result<&'static Tool, String> {
    crate::catalog::tool("files")
}

fn with_tool<T>(tool: &Tool, timeout: Duration, f: impl FnOnce(&Runner) -> Result<T, String>) -> Result<T, String> {
    f(&|args: &[String], input: Option<&str>| run_tool(tool, args, input, timeout))
}

fn with_wcat<T>(timeout: Duration, f: impl FnOnce(&Runner) -> Result<T, String>) -> Result<T, String> {
    with_tool(memo()?, timeout, f)
}

fn with_files<T>(timeout: Duration, f: impl FnOnce(&Runner) -> Result<T, String>) -> Result<T, String> {
    crate::memory::files_bin()?;
    with_tool(files()?, timeout, f)
}

fn files_state() -> FilesTool {
    let Ok(tool) = files() else { return FilesTool::Missing };
    let state = tools::detect(tool, false);
    let Some(first) = state.installs.first() else { return FilesTool::Missing };
    if tools::older(first.version.as_deref(), FILES_SUBJECT) {
        FilesTool::Old { version: first.version.clone() }
    } else {
        FilesTool::Ready
    }
}

fn read_with(wcat: &Runner) -> Result<Option<OwnerProfile>, String> {
    match wcat(&words(&["owner", "show"]), None) {
        Ok(v) => shown(&v).map(Some),
        // wcat before `owner` says `"owner": unknown command or group`, which commander's words cover.
        Err(e) if crate::memo_cli::unknown_to_cli(&e) => Ok(None),
        Err(e) => Err(e),
    }
}

pub fn read() -> Result<OwnerRead, String> {
    let tool = memo()?;
    let state = tools::detect(tool, false);
    let Some(first) = state.installs.first() else { return Ok(OwnerRead::Missing) };
    let version = first.version.clone();
    let found = with_wcat(READ, read_with)?;
    Ok(match found {
        None => OwnerRead::Old { version },
        Some(profile) => OwnerRead::Ready {
            profile: Box::new(profile),
            files: files_state(),
            domains_removable: !tools::older(version.as_deref(), WCAT_ORGANIZATIONS),
        },
    })
}

fn update_with(wcat: &Runner, name: Option<&str>, about: Option<&str>, revision: Option<u32>) -> Result<(), String> {
    let mut parts: Vec<String> = vec!["owner".into(), "update".into()];
    if let Some(n) = name {
        parts.push(format!("--name={}", single_line("name", n, MAX_NAME)?));
    }
    let input = match about {
        Some(t) if t.chars().count() > MAX_TEXT => return Err("The text is too long.".into()),
        Some(t) => {
            parts.push("--text-file=-".into());
            Some(t)
        }
        None => None,
    };
    if let Some(r) = revision.filter(|_| input.is_some()) {
        parts.push(format!("--revision={r}"));
    }
    if parts.len() == 2 {
        return Err("Nothing to change.".into());
    }
    let refs: Vec<&str> = parts.iter().map(String::as_str).collect();
    wcat(&write_words(&refs), input).map(|_| ())
}

/// The owner's name, or the text about him that agents read.
pub fn update(name: Option<&str>, about: Option<&str>, revision: Option<u32>) -> Result<(), String> {
    with_wcat(WRITE, |w| update_with(w, name, about, revision))
}

/// The owner's group of companies as the installed wcat names it.
fn group() -> &'static str {
    let version = memo().ok().and_then(tools::installed_version);
    if tools::older(version.as_deref(), WCAT_ORGANIZATIONS) { "companies" } else { "organizations" }
}

fn add_company_with(wcat: &Runner, group: &str, company: &str, domain_text: Option<&str>) -> Result<(), String> {
    let company = if company.starts_with("organization:") {
        organization(company)?.to_string()
    } else {
        single_line("company name", company, MAX_NAME)?
    };
    let domain_word = domain_text.map(str::trim).filter(|d| !d.is_empty()).map(domain).transpose()?;
    let mut parts = vec!["owner".to_string(), group.into(), "add".into()];
    parts.extend(domain_word.map(|d| format!("--domain={d}")));
    let mut args = write_words(&parts.iter().map(String::as_str).collect::<Vec<_>>());
    args.extend(["--".into(), company]);
    wcat(&args, None).map(|_| ())
}

/// Marks a company as the owner's own: `organization:<id>`, or a name wcat looks up by domain and name before it makes
/// a new one.
pub fn add_company(company: &str, domain_text: Option<&str>) -> Result<(), String> {
    with_wcat(WRITE, |w| add_company_with(w, group(), company, domain_text))
}

fn update_company_with(wcat: &Runner, group: &str, reference: &str, change: &CompanyChange) -> Result<(), String> {
    let mut parts = vec!["owner".to_string(), group.into(), "update".into(), organization(reference)?.into()];
    for d in &change.domains {
        parts.push(format!("--domain={}", domain(d)?));
    }
    for d in &change.removed_domains {
        parts.push(format!("--remove-domain={}", domain(d)?));
    }
    if let Some(r) = &change.role {
        if !ROLES.contains(&r.as_str()) {
            return Err(format!("not a role: {r}"));
        }
        parts.push(format!("--role={r}"));
    }
    if let Some(p) = &change.position {
        parts.push(format!("--position={}", single_line("position", p, MAX_POSITION)?));
    }
    let input = match change.text.as_deref() {
        Some(t) if t.chars().count() > MAX_TEXT => return Err("The text is too long.".into()),
        Some(t) => {
            parts.push("--text-file=-".into());
            Some(t)
        }
        None => None,
    };
    if let Some(r) = change.revision.filter(|_| input.is_some()) {
        parts.push(format!("--revision={r}"));
    }
    if parts.len() == 4 {
        return Err("Nothing to change.".into());
    }
    let refs: Vec<&str> = parts.iter().map(String::as_str).collect();
    wcat(&write_words(&refs), input).map(|_| ())
}

pub fn update_company(reference: &str, change: &CompanyChange) -> Result<(), String> {
    with_wcat(WRITE, |w| update_company_with(w, group(), reference, change))
}

/// `organizations rename` takes no `--from-app`: wcat writes a rename at once, whoever runs it.
fn rename_with(wcat: &Runner, reference: &str, name: &str) -> Result<(), String> {
    let name = single_line("company name", name, MAX_NAME)?;
    let mut args = words(&["organizations", "rename"]);
    args.extend(["--".into(), organization(reference)?.into(), name]);
    wcat(&args, None).map(|_| ())
}

pub fn rename(reference: &str, name: &str) -> Result<(), String> {
    with_wcat(WRITE, |w| rename_with(w, reference, name))
}

/// Each word of the owner's search as `name:*word*`: letters and digits only, so nothing he types is query syntax.
fn name_query(typed: &str) -> Vec<String> {
    let terms: Vec<String> = typed
        .chars()
        .take(MAX_SEARCH)
        .collect::<String>()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .take(5)
        .map(|w| format!("name:*{w}*"))
        .collect();
    terms
        .iter()
        .enumerate()
        .flat_map(|(i, t)| if i == 0 { vec![t.clone()] } else { vec!["AND".into(), t.clone()] })
        .collect()
}

fn find_with(wcat: &Runner, typed: &str) -> Result<FoundOrganizations, String> {
    let terms = name_query(typed);
    if terms.is_empty() {
        return Ok(FoundOrganizations { items: vec![], more: false });
    }
    // `organizations list` takes no --limit: the query keeps companies only, and the list is cut here.
    let mut args = words(&["organizations", "list"]);
    args.extend(["--".into(), "kind:company".into(), "AND".into()]);
    args.extend(terms);
    let v = wcat(&args, None)?;
    let all: Vec<FoundOrganization> = v["items"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|o| {
            Some(FoundOrganization {
                reference: text(o, "ref").filter(|r| r.starts_with("organization:"))?,
                name: text(o, "name")?,
            })
        })
        .collect();
    let more = all.len() > MAX_FOUND;
    Ok(FoundOrganizations { items: all.into_iter().take(MAX_FOUND).collect(), more })
}

/// Companies whose name holds every word typed, for the Clients card's search.
pub fn find(typed: &str) -> Result<FoundOrganizations, String> {
    with_wcat(READ, |w| find_with(w, typed))
}

fn add_files_with(files: &Runner, subject_ref: &str, paths: &[String]) -> Result<u32, String> {
    let who = subject(subject_ref)?;
    let mut added = 0;
    for path in paths {
        let mut args = write_words(&["sources", "add", "--subject", who, "--keep-copy"]);
        args.extend(["--".into(), path.clone()]);
        files(&args, None)?;
        added += 1;
    }
    Ok(added)
}

/// Files the owner chose in the system's window, kept with a copy and tied to him or his company.
/// Whom the profile names: the owner and his own companies. A file or folder about anyone else is refused, since the
/// interface could send any ref.
fn own_subject(profile: &OwnerProfile, subject_ref: &str) -> Result<(), String> {
    let known = profile.reference == subject_ref || profile.companies.iter().any(|c| c.reference == subject_ref);
    if known { Ok(()) } else { Err(format!("{subject_ref} is not you or one of your own companies")) }
}

fn own_file(profile: &OwnerProfile, reference: &str) -> Result<(), String> {
    let mut all = profile.files.iter().chain(profile.companies.iter().flat_map(|c| c.files.iter()));
    if all.any(|f| f.reference == reference) { Ok(()) } else { Err(format!("{reference} is not one of your files")) }
}

fn profile_now() -> Result<OwnerProfile, String> {
    with_wcat(READ, read_with)?.ok_or_else(|| "wcat is too old to say who you are".into())
}

/// Checked before the system's window opens, so the owner never picks files for a refused subject.
pub fn check_subject(subject_ref: &str) -> Result<(), String> {
    own_subject(&profile_now()?, subject(subject_ref)?)
}

pub fn add_files(subject_ref: &str, picked: &[std::path::PathBuf]) -> Result<u32, String> {
    let paths = picked
        .iter()
        .map(|p| {
            p.to_str()
                .filter(|s| !s.chars().any(char::is_control))
                .map(str::to_string)
                .ok_or_else(|| "This file's name cannot be read. Rename it, then choose it again.".to_string())
        })
        .collect::<Result<Vec<_>, _>>()?;
    with_files(WRITE, |f| add_files_with(f, subject_ref, &paths))
}

fn remove_file_with(files: &Runner, reference: &str) -> Result<(), String> {
    let mut args = write_words(&["sources", "remove"]);
    args.extend(["--".into(), document(reference)?.into()]);
    files(&args, None).map(|_| ())
}

pub fn remove_file(reference: &str) -> Result<(), String> {
    own_file(&profile_now()?, document(reference)?)?;
    with_files(WRITE, |f| remove_file_with(f, reference))
}

#[derive(specta::Type, Serialize, Debug, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct FolderRead {
    pub created: u32,
    pub updated: u32,
    pub unchanged: u32,
}

fn import_with(files: &Runner, subject_ref: &str, path: &str, account: &str) -> Result<FolderRead, String> {
    let who = subject(subject_ref)?;
    let mut args = write_words(&["import", "--account", account, "--subject", who]);
    args.extend(["--".into(), path.into()]);
    let v = files(&args, None)?;
    let item = body(&v);
    let count = |k: &str| item[k].as_u64().and_then(|n| u32::try_from(n).ok()).unwrap_or(0);
    Ok(FolderRead { created: count("created"), updated: count("updated"), unchanged: count("unchanged") })
}

/// Reads a folder the owner chose into files' store, tied to him or his company.
pub fn import_folder(subject_ref: &str, folder: &Path) -> Result<FolderRead, String> {
    let path = path_word(folder)?;
    let account = folder_account(subject(subject_ref)?, folder);
    with_files(IMPORT, |f| import_with(f, subject_ref, &path, &account))
}

fn folder_in<'a>(profile: &'a OwnerProfile, subject_ref: &str, source: &str) -> Option<&'a OwnerFolder> {
    let folders = if subject_ref == profile.reference {
        &profile.folders
    } else {
        &profile.companies.iter().find(|c| c.reference == subject_ref)?.folders
    };
    folders.iter().find(|f| f.source == source)
}

fn read_again_with(wcat: &Runner, files: &Runner, subject_ref: &str, source: &str) -> Result<FolderRead, String> {
    let who = subject(subject_ref)?;
    let profile = read_with(wcat)?.ok_or("wcat is too old to say who you are")?;
    let folder = folder_in(&profile, who, source).ok_or("This folder is not one of yours any more.")?;
    let path = folder.path.as_deref().ok_or("wcat does not know this folder's path. Choose it again.")?;
    import_with(files, who, &path_word(Path::new(path))?, &folder.source)
}

/// Reads a folder again from the path wcat keeps for it, under the account it already has.
pub fn read_folder_again(subject_ref: &str, source: &str) -> Result<FolderRead, String> {
    with_wcat(READ, |w| with_files(IMPORT, |f| read_again_with(w, f, subject_ref, source)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::Mutex;

    type Answer = Box<dyn Fn(&[String]) -> Result<Value, String> + Sync>;

    struct Fake {
        seen: Mutex<Vec<(Vec<String>, Option<String>)>>,
        answer: Answer,
    }

    impl Fake {
        fn new(answer: impl Fn(&[String]) -> Result<Value, String> + Sync + 'static) -> Fake {
            Fake { seen: Mutex::new(vec![]), answer: Box::new(answer) }
        }
        fn run(&self, args: &[String], input: Option<&str>) -> Result<Value, String> {
            self.seen.lock().unwrap().push((args.to_vec(), input.map(str::to_string)));
            (self.answer)(args)
        }
        fn line(&self, i: usize) -> String {
            self.seen.lock().unwrap()[i].0.join(" ")
        }
        fn input(&self, i: usize) -> Option<String> {
            self.seen.lock().unwrap()[i].1.clone()
        }
    }

    fn shown_answer() -> Value {
        json!({"item": {
            "person": {"ref": "person:1", "name": "Noor Haddad", "identities": []},
            "about": {"ref": "note:1", "text": "I build things.", "revision": 2, "updated_at": "2026-12-01T10:00:00Z"},
            "files": [{"ref": "document:1", "title": "CV", "kept": "copy"}],
            "folders": [],
            "companies": [{
                "ref": "organization:12", "name": "Northwind", "own_by": "owner", "domains": ["northwind.example"],
                "role": "founder", "position": "CEO",
                "about": {"ref": "note:2", "text": "We build widgets.", "revision": 1, "truncated": true},
                "files": [],
                "folders": [{"source": "import:organization-12-docs", "path": "/home/noor/Docs", "documents": 42,
                             "imported_at": "2026-12-01T10:20:00Z"}]
            }],
            "next": []
        }})
    }

    #[test]
    fn reads_the_owner_and_his_companies_as_wcat_shows_them() {
        let p = profile(&shown_answer()).unwrap();
        assert_eq!(p.reference, "person:1");
        assert_eq!(p.about.as_ref().unwrap().revision, 2);
        assert_eq!(p.files[0].kept, "copy");
        let c = &p.companies[0];
        assert_eq!(
            (c.name.as_str(), c.own_by.as_deref(), c.role.as_deref()),
            ("Northwind", Some("owner"), Some("founder"))
        );
        assert!(c.about.as_ref().unwrap().truncated);
        assert_eq!(c.folders[0].documents, 42);
    }

    #[test]
    fn files_and_folders_are_only_about_the_owner_and_his_companies() {
        let p = profile(&shown_answer()).unwrap();
        assert!(own_subject(&p, "person:1").is_ok() && own_subject(&p, "organization:12").is_ok());
        assert!(own_subject(&p, "organization:13").is_err() && own_subject(&p, "person:2").is_err());
        assert!(own_file(&p, "document:1").is_ok());
        assert!(own_file(&p, "document:2").is_err());
    }

    #[test]
    fn a_wcat_without_owner_reads_as_too_old() {
        let fake = Fake::new(|_| Err("\"owner\": unknown command or group — groups here: all".into()));
        assert_eq!(read_with(&|a: &[String], i: Option<&str>| fake.run(a, i)).unwrap(), None);
        assert_eq!(fake.line(0), "owner show --json --no-record");
    }

    #[test]
    fn the_about_text_goes_on_stdin_with_its_revision() {
        let fake = Fake::new(|_| Ok(shown_answer()));
        let run = |a: &[String], i: Option<&str>| fake.run(a, i);
        update_with(&run, Some("Noor"), Some("--name=evil\nline"), Some(2)).unwrap();
        assert_eq!(fake.line(0), "owner update --name=Noor --text-file=- --revision=2 --from-app --json --no-record");
        assert_eq!(fake.input(0).as_deref(), Some("--name=evil\nline"));
        assert!(update_with(&run, None, None, None).is_err());
        assert!(update_with(&run, Some("a\nb"), None, None).is_err());
    }

    #[test]
    fn a_company_is_added_by_name_or_ref_with_its_domain_checked() {
        let fake = Fake::new(|_| Ok(json!({"item": {}})));
        let run = |a: &[String], i: Option<&str>| fake.run(a, i);
        add_company_with(&run, "companies", "Northwind", Some("Northwind.Example.")).unwrap();
        assert_eq!(
            fake.line(0),
            "owner companies add --domain=northwind.example --from-app --json --no-record -- Northwind"
        );
        add_company_with(&run, "organizations", "organization:12", None).unwrap();
        assert_eq!(fake.line(1), "owner organizations add --from-app --json --no-record -- organization:12");
        assert!(add_company_with(&run, "organizations", "organization:x", None).is_err());
        assert!(add_company_with(&run, "organizations", "Northwind", Some("not a domain")).is_err());
    }

    #[test]
    fn a_company_change_names_only_what_changed() {
        let fake = Fake::new(|_| Ok(json!({"item": {}})));
        let run = |a: &[String], i: Option<&str>| fake.run(a, i);
        let change = CompanyChange {
            domains: vec!["acme.example".into()],
            removed_domains: vec!["Old-Acme.example".into()],
            role: Some("founder".into()),
            position: Some("CEO".into()),
            text: Some("We build.".into()),
            revision: Some(1),
        };
        update_company_with(&run, "organizations", "organization:12", &change).unwrap();
        assert_eq!(
            fake.line(0),
            "owner organizations update organization:12 --domain=acme.example --remove-domain=old-acme.example \
             --role=founder --position=CEO --text-file=- --revision=1 --from-app --json --no-record"
        );
        let removal = CompanyChange { removed_domains: vec!["acme.example".into()], ..CompanyChange::default() };
        update_company_with(&run, "organizations", "organization:12", &removal).unwrap();
        assert_eq!(
            fake.line(1),
            "owner organizations update organization:12 --remove-domain=acme.example --from-app --json --no-record"
        );
        let bad = CompanyChange { removed_domains: vec!["-x".into()], ..CompanyChange::default() };
        assert!(update_company_with(&run, "organizations", "organization:12", &bad).is_err());
        assert_eq!(fake.input(0).as_deref(), Some("We build."));
        let bad_role = CompanyChange { role: Some("admin".into()), ..CompanyChange::default() };
        assert!(update_company_with(&run, "organizations", "organization:12", &bad_role).is_err());
        assert!(update_company_with(&run, "organizations", "organization:12", &CompanyChange::default()).is_err());
    }

    #[test]
    fn a_rename_goes_without_from_app_which_rename_does_not_take() {
        let fake = Fake::new(|_| Ok(json!({"item": {}})));
        rename_with(&|a: &[String], i: Option<&str>| fake.run(a, i), "organization:12", " Northwind Ltd ").unwrap();
        assert_eq!(fake.line(0), "organizations rename --json --no-record -- organization:12 Northwind Ltd");
    }

    #[test]
    fn a_search_reaches_wcat_as_plain_words_only() {
        assert_eq!(name_query("North wind"), ["name:*North*", "AND", "name:*wind*"]);
        assert_eq!(name_query("a* OR (b\""), ["name:*a*", "AND", "name:*OR*", "AND", "name:*b*"]);
        assert_eq!(name_query(" *() "), Vec::<String>::new());
        let many: Vec<Value> = (1..=25).map(|i| json!({"ref": format!("organization:{i}"), "name": "Acme"})).collect();
        let fake = Fake::new(move |_| Ok(json!({"items": many.clone()})));
        let found = find_with(&|a: &[String], i: Option<&str>| fake.run(a, i), "acme").unwrap();
        assert_eq!((found.items.len(), found.more), (MAX_FOUND, true));
        assert_eq!(fake.line(0), "organizations list --json --no-record -- kind:company AND name:*acme*");
    }

    #[test]
    fn files_are_tied_to_the_subject_and_kept_as_a_copy() {
        let fake = Fake::new(|_| Ok(json!({"item": {"ref": "document:3"}})));
        let run = |a: &[String], i: Option<&str>| fake.run(a, i);
        assert_eq!(add_files_with(&run, "person:1", &["/home/noor/-cv.pdf".into()]).unwrap(), 1);
        assert_eq!(
            fake.line(0),
            "sources add --subject person:1 --keep-copy --from-app --json --no-record -- /home/noor/-cv.pdf"
        );
        assert!(add_files_with(&run, "task:1", &["/x".into()]).is_err());
        remove_file_with(&run, "document:3").unwrap();
        assert_eq!(fake.line(1), "sources remove --from-app --json --no-record -- document:3");
        assert!(remove_file_with(&run, "note:3").is_err());
    }

    #[test]
    fn a_folder_gets_an_account_of_its_subject_and_name() {
        assert_eq!(
            folder_account("organization:12", Path::new("/home/n/Docs/North Wind")),
            "import:organization-12-north-wind"
        );
        assert_eq!(folder_account("person:1", Path::new("/home/n/Документы")), "import:person-1-документы");
        assert_eq!(folder_account("person:1", Path::new("/")), "import:person-1-docs");
        let fake = Fake::new(|_| Ok(json!({"item": {"created": 3, "updated": 1, "unchanged": 0}})));
        let read = import_with(&|a: &[String], i: Option<&str>| fake.run(a, i), "person:1", "/d", "import:person-1-d");
        assert_eq!(read.unwrap(), FolderRead { created: 3, updated: 1, unchanged: 0 });
        assert_eq!(
            fake.line(0),
            "import --account import:person-1-d --subject person:1 --from-app --json --no-record -- /d"
        );
    }

    #[test]
    fn reading_a_folder_again_takes_its_path_from_wcat_not_the_page() {
        let wcat = Fake::new(|_| Ok(shown_answer()));
        let files = Fake::new(|_| Ok(json!({"item": {"created": 0, "updated": 2, "unchanged": 40}})));
        let w = |a: &[String], i: Option<&str>| wcat.run(a, i);
        let f = |a: &[String], i: Option<&str>| files.run(a, i);
        read_again_with(&w, &f, "organization:12", "import:organization-12-docs").unwrap();
        assert!(files.line(0).ends_with("-- /home/noor/Docs"));
        assert!(files.line(0).contains("--account import:organization-12-docs --subject organization:12"));
        assert!(read_again_with(&w, &f, "person:1", "import:organization-12-docs").is_err());
    }

    #[test]
    fn refusals_the_page_words_come_back_as_ids() {
        let out = |code| run::Output { code: Some(code), stdout: String::new(), stderr: String::new() };
        let stale = json!({"error": {"reason": "input.invalid", "param": "--revision", "message": "the text changed"}});
        assert_eq!(refusal(&out(1), Some(&stale)), STALE);
        let gone = json!({"error": {"reason": "item.not-found", "message": "no file", "details": {"path": "/x"}}});
        assert_eq!(refusal(&out(1), Some(&gone)), FOLDER_GONE);
        let held = json!({"error": {"reason": "organization.domain-held", "message": "organization:2 holds it"}});
        assert_eq!(refusal(&out(1), Some(&held)), "organization.domain-held");
        let other = json!({"error": {"reason": "store.busy", "message": "another process holds the store"}});
        assert_eq!(refusal(&out(1), Some(&other)), "another process holds the store");
    }
}
