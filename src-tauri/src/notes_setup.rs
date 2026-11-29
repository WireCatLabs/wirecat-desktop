//! memo's first run: which folders hold the owner's notes, the first read of them, and the search model. Every step is
//! memo's own command from the catalog's `notesSetup`; the interface sends only a folder the owner picked in the system
//! window (`commands/notes_setup.rs`), which is checked here before memo sees it.

use crate::catalog::Tool;
use crate::run::{self, Line, RunError};
use crate::sync::{CountUnit, counted_of, is_label};
use crate::{paths, tools};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::Path;
use std::time::Duration;

const CALL: Duration = Duration::from_secs(30);
/// 218 MB on a slow line still fits; memo's own timeout ends a stuck download first.
const DOWNLOAD_LIMIT: Duration = Duration::from_hours(1);
const GRACE: Duration = Duration::from_secs(5);

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotesSetupSource {
    pub min_version: String,
    pub folders: Vec<String>,
    /// `{path}` is filled only with a folder `checked_folder` accepted, `{format}` by `format_of` that folder.
    pub add: Vec<String>,
    /// `{id}` is filled only with an id `checked_folder_id` accepted. Keeps the folder's notes searchable.
    pub remove: Vec<String>,
    /// Like `remove`, and deletes that folder's notes from memo's store (never files on disk).
    pub remove_delete: Vec<String>,
    pub sync: Vec<String>,
    /// The catalog tool whose program runs `models`, `download` and `use`: the files CLI keeps no search models, wcat does.
    pub models_by: Option<String>,
    pub models: Vec<String>,
    /// The text models the card offers, best first; memo's list says which exist, which is downloaded and in use.
    pub choices: Vec<String>,
    /// The one shown as the best local model.
    pub recommended: String,
    pub download: Vec<String>,
    /// `models set {model}`: every embed and search by meaning uses it from now on.
    #[serde(rename = "use")]
    pub use_model: Vec<String>,
}

/// What went wrong, in a closed list: the interface has words and an action for each, and memo's own message (which can
/// name a folder) never leaves Rust.
#[derive(specta::Type, Debug, Serialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum NotesProblem {
    /// The folder is gone, is a file, or this app may not read it.
    FolderUnreadable,
    DiskFull,
    Offline,
    /// The installed memo does not know the command.
    TooOld,
    /// Another memo run (a sync, an import) holds the store.
    Busy,
    Other,
}

#[derive(specta::Type, Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NotesFolder {
    pub id: String,
    /// Its last path part; the owner's own words for it.
    pub name: String,
    /// On this computer, with the home folder as `~`. `None` for a folder another computer or Drive keeps.
    pub path: Option<String>,
    pub format: String,
}

/// A vault Obsidian itself lists on this computer that memo does not read yet.
#[derive(specta::Type, Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ObsidianVault {
    pub name: String,
    /// The real path, the one `notes_folder_add` takes.
    pub path: String,
    /// With the home folder as `~`.
    pub shown: String,
}

#[derive(specta::Type, Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NotesModel {
    pub id: String,
    pub title: String,
    pub size_bytes: u64,
    pub downloaded: bool,
    /// The one memo uses now for every embed and search by meaning.
    pub in_use: bool,
    pub role: NotesModelRole,
    /// The model's own terms of use, an https page; `None` for a model under a plain licence.
    pub terms: Option<String>,
}

/// How the card names a model: the recommended one only as the best local model, the catalog's other choice as the
/// lighter one, and a model in use chosen elsewhere by memo's own title.
#[derive(specta::Type, Debug, Serialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum NotesModelRole {
    Recommended,
    Alternative,
    Other,
}

/// After `models set`: what memo now reads again. The counts are `None` from a memo that does not report them.
#[derive(specta::Type, Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase", tag = "result")]
pub enum NotesModelUsed {
    #[serde(rename_all = "camelCase")]
    Used {
        previous: Option<String>,
        to_embed: Option<u64>,
        estimate_seconds: Option<u64>,
    },
    Failed {
        problem: NotesProblem,
    },
}

#[derive(specta::Type, Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase", tag = "state")]
pub enum NotesSetup {
    NoMemo,
    Old {
        version: Option<String>,
        need: String,
    },
    /// `models` is empty when memo's list names none of the catalog's choices.
    Ready {
        folders: Vec<NotesFolder>,
        models: Vec<NotesModel>,
        vaults: Vec<ObsidianVault>,
    },
}

#[derive(specta::Type, Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase", tag = "result")]
pub enum NotesFolderAdded {
    Added {
        folder: NotesFolder,
    },
    /// Not added: a plain folder with Obsidian vaults one or two levels down, which read better one by one. Adding it
    /// anyway is `add_folder` with `plain`.
    HoldsVaults {
        vaults: Vec<ObsidianVault>,
    },
    Failed {
        problem: NotesProblem,
    },
}

#[derive(specta::Type, Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase", tag = "result")]
pub enum NotesFolderRemoved {
    #[serde(rename_all = "camelCase")]
    Removed {
        notes_deleted: Option<u64>,
    },
    Failed {
        problem: NotesProblem,
    },
}

#[derive(specta::Type, Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase", tag = "event")]
pub enum NotesModelEvent {
    /// How far the download is, in bytes. `label` is the model's id.
    Counted {
        done: u64,
        total: u64,
        unit: CountUnit,
        label: Option<String>,
    },
    Done,
    Stopped,
    Failed {
        problem: NotesProblem,
    },
}

fn source(tool: &Tool) -> Result<&NotesSetupSource, String> {
    tool.notes_setup.as_ref().ok_or_else(|| format!("{} has no first-run setup", tool.name))
}

pub fn models_tool(tool: &'static Tool) -> Result<&'static Tool, String> {
    match &source(tool)?.models_by {
        Some(id) => crate::catalog::tool(id),
        None => Ok(tool),
    }
}

/// A folder the system window returned, or any path a caller sends: absolute, a real folder, readable. Absolute also
/// means it never starts with `-`, so memo cannot read it as an option.
pub fn checked_folder(path: &str) -> Result<String, NotesProblem> {
    let p = Path::new(path);
    if path.contains('\0') || !p.is_absolute() {
        return Err(NotesProblem::FolderUnreadable);
    }
    let real = p.canonicalize().map_err(|_| NotesProblem::FolderUnreadable)?;
    if !real.is_dir() || std::fs::read_dir(&real).is_err() {
        return Err(NotesProblem::FolderUnreadable);
    }
    real.to_str().map(paths::plain_windows).ok_or(NotesProblem::FolderUnreadable)
}

/// A folder id memo printed: letters, digits and `_.-`, never starting with `-`, so memo cannot read it as an option.
pub fn checked_folder_id(id: &str) -> Result<&str, NotesProblem> {
    if is_label(id) && !id.contains(':') { Ok(id) } else { Err(NotesProblem::Other) }
}

/// memo reads `#word` as a tag and `[[link]]` as a link only in `obsidian` folders, so a plain Markdown folder must say
/// `markdown`. A vault, or any folder inside one, has Obsidian's own `.obsidian` folder at its top. memo's own
/// `folders add` picks the same way when it is given no `--format`.
///
/// A `.obsidian` folder in the home folder (a vault opened at `~`) makes every folder under home `obsidian`. That is
/// how Obsidian itself reads them, so it is kept, not treated as a mistake.
pub fn format_of(dir: &Path) -> &'static str {
    if dir.ancestors().any(|a| a.join(".obsidian").is_dir()) { "obsidian" } else { "markdown" }
}

/// Where Obsidian keeps `obsidian.json`, its own list of vaults: its settings folder from obsidian.md/help/data-storage,
/// and the same folder inside a Flatpak or Snap install on Linux.
fn vault_lists() -> Vec<std::path::PathBuf> {
    let Some(home) = paths::home() else { return Vec::new() };
    let mut dirs = Vec::new();
    if cfg!(target_os = "macos") {
        dirs.push(home.join("Library/Application Support/obsidian"));
    } else if cfg!(windows) {
        dirs.extend(std::env::var_os("APPDATA").map(|a| std::path::PathBuf::from(a).join("obsidian")));
    } else {
        let config = std::env::var_os("XDG_CONFIG_HOME")
            .map(std::path::PathBuf::from)
            .filter(|p| p.is_absolute())
            .unwrap_or_else(|| home.join(".config"));
        dirs.push(config.join("obsidian"));
        dirs.push(home.join(".var/app/md.obsidian.Obsidian/config/obsidian"));
        dirs.push(home.join("snap/obsidian/current/.config/obsidian"));
    }
    dirs.into_iter().map(|d| d.join("obsidian.json")).collect()
}

/// The vault paths in one `obsidian.json`: `{"vaults": {"<id>": {"path": "/abs", "ts": …}}}`. Obsidian does not
/// document the file, so anything else reads as no vaults and the folder window still works.
fn vaults_in(json: &str) -> Vec<String> {
    let Ok(v) = serde_json::from_str::<Value>(json) else { return Vec::new() };
    v["vaults"].as_object().into_iter().flatten().filter_map(|(_, x)| x["path"].as_str().map(str::to_string)).collect()
}

fn vault(path: &Path) -> Option<ObsidianVault> {
    let name = path.file_name()?.to_string_lossy().into_owned();
    let path = path.to_string_lossy().into_owned();
    Some(ObsidianVault { name, shown: paths::tilde(&path), path })
}

/// A path as it is compared with another: links followed and Windows' `\\?\` form written plainly, so memo's
/// `\\?\C:\Notes` and Obsidian's `C:\Notes` are one folder. Only the path itself is resolved, nothing inside it.
fn normal(path: &Path) -> std::path::PathBuf {
    let real = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
    std::path::PathBuf::from(paths::plain_windows(&real.to_string_lossy()))
}

fn overlaps(seen: &[std::path::PathBuf], path: &Path) -> bool {
    seen.iter().any(|s| s.starts_with(path) || path.starts_with(s))
}

/// Every listed vault whose folder still exists and that overlaps no folder memo reads, by name. Nothing inside a vault
/// is read here, so macOS should ask no permission when the card opens; Connect checks the folder in full.
fn vaults_of(lists: &[std::path::PathBuf], added: &[std::path::PathBuf]) -> Vec<ObsidianVault> {
    let mut seen: Vec<std::path::PathBuf> = added.iter().map(|p| normal(p)).collect();
    let mut found = Vec::new();
    for list in lists {
        let Ok(meta) = std::fs::metadata(list) else { continue };
        if meta.len() > 1 << 20 {
            continue;
        }
        let Ok(text) = std::fs::read_to_string(list) else { continue };
        for listed in vaults_in(&text).into_iter().map(std::path::PathBuf::from) {
            if !listed.is_absolute() || !listed.is_dir() {
                continue;
            }
            let path = normal(&listed);
            if overlaps(&seen, &path) {
                continue;
            }
            if let Some(v) = vault(&path) {
                found.push(v);
                seen.push(path);
            }
        }
    }
    found.sort_by_key(|v| v.name.to_lowercase());
    found
}

/// Directories to look into per level, so a huge folder answers fast.
const SCAN_LIMIT: usize = 500;

/// System and tool folders no one keeps a vault in. Looking into some of them makes macOS ask for permission.
const NOT_SCANNED: [&str; 6] = ["Library", "AppData", "Applications", "System", "node_modules", "snap"];

/// Obsidian vaults one or two levels down in a folder the owner picked that memo does not read yet, by name. Hidden
/// and system folders are skipped. The home folder, or one above it, is not looked into at all: two levels from there
/// are Documents, Desktop and Downloads, which macOS guards with a prompt each.
fn vaults_inside(dir: &Path, home: Option<&Path>, added: &[std::path::PathBuf]) -> Vec<ObsidianVault> {
    if home.is_some_and(|h| normal(h).starts_with(normal(dir))) {
        return Vec::new();
    }
    let seen: Vec<std::path::PathBuf> = added.iter().map(|p| normal(p)).collect();
    let subdirs = |d: &Path| -> Vec<std::path::PathBuf> {
        std::fs::read_dir(d)
            .into_iter()
            .flatten()
            .flatten()
            .filter(|e| {
                let name = e.file_name().to_string_lossy().into_owned();
                !name.starts_with('.') && !NOT_SCANNED.contains(&name.as_str())
            })
            .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
            .take(SCAN_LIMIT)
            .map(|e| e.path())
            .collect()
    };
    let is_new_vault = |p: &Path| p.join(".obsidian").is_dir() && !overlaps(&seen, &normal(p));
    let mut found = Vec::new();
    for child in subdirs(dir) {
        if child.join(".obsidian").is_dir() {
            found.extend(vault(&child).filter(|_| is_new_vault(&child)));
            continue;
        }
        found.extend(subdirs(&child).iter().filter(|g| is_new_vault(g)).filter_map(|g| vault(g)));
    }
    found.sort_by_key(|v| v.name.to_lowercase());
    found
}

/// The folders memo reads on this computer, as real paths.
fn added_paths(list: &Value) -> Vec<std::path::PathBuf> {
    list["items"].as_array().into_iter().flatten().filter_map(|i| i["path"].as_str()).map(paths::untilde).collect()
}

fn with(words: &[String], key: &str, value: &str) -> Vec<String> {
    words.iter().map(|w| if w == key { value.to_string() } else { w.clone() }).collect()
}

/// The problem a memo failure means, from its error envelope. Text is read here and dropped.
pub fn problem_of(out: &run::Output, json: Option<&Value>) -> NotesProblem {
    let code = json.and_then(|v| v["error"]["code"].as_str()).unwrap_or_default();
    let reason = crate::skills::reason(json).unwrap_or_default();
    let text = json
        .and_then(|v| v["error"]["message"].as_str())
        .map_or_else(|| format!("{}\n{}", out.stderr, out.stdout), str::to_string)
        .to_lowercase();
    classify(code, reason, &text)
}

fn classify(code: &str, reason: &str, text: &str) -> NotesProblem {
    let has = |words: &[&str]| words.iter().any(|w| text.contains(w));
    if crate::memo_cli::unknown_to_cli(text) {
        NotesProblem::TooOld
    } else if has(&["enospc", "no space left", "disk full", "not enough space"]) {
        NotesProblem::DiskFull
    } else if reason == "profile.locked" || code == "conflict" || has(&["holds this", "is locked"]) {
        NotesProblem::Busy
    } else if code == "permission_error"
        || reason.starts_with("folder.")
        || has(&["is not a folder", "eacces", "eperm", "enoent", "permission denied", "no such file"])
    {
        NotesProblem::FolderUnreadable
    } else if matches!(code, "network_error" | "provider_unavailable" | "timeout")
        || has(&["enotfound", "eai_again", "econnrefused", "econnreset", "etimedout", "fetch failed", "offline"])
    {
        NotesProblem::Offline
    } else {
        NotesProblem::Other
    }
}

fn folder_of(v: &Value) -> Option<NotesFolder> {
    let id = v["id"].as_str()?.to_string();
    let path = v["path"].as_str().map(paths::tilde);
    let name = v["name"].as_str().map(str::to_string).or_else(|| {
        let last = Path::new(v["path"].as_str()?).file_name()?;
        Some(last.to_string_lossy().into_owned())
    })?;
    Some(NotesFolder { id, name, path, format: v["format"].as_str().unwrap_or("markdown").to_string() })
}

/// The folders on this computer. Those memo knows from another computer, or keeps for Drive, have no path here and
/// are left out: the card is about this computer's notes.
fn folders_of(v: &Value) -> Vec<NotesFolder> {
    v["items"].as_array().into_iter().flatten().filter(|i| i["path"].is_string()).filter_map(folder_of).collect()
}

fn model_of(m: &Value, src: &NotesSetupSource) -> Option<NotesModel> {
    let id = m["id"].as_str()?;
    Some(NotesModel {
        id: id.to_string(),
        title: m["title"].as_str()?.to_string(),
        size_bytes: m["size_bytes"].as_u64()?,
        downloaded: m["downloaded"].as_bool()?,
        in_use: m["default"].as_bool().unwrap_or(false),
        role: if id == src.recommended {
            NotesModelRole::Recommended
        } else if src.choices.iter().any(|c| c == id) {
            NotesModelRole::Alternative
        } else {
            NotesModelRole::Other
        },
        terms: m["terms"].as_str().filter(|u| u.starts_with("https://")).map(str::to_string),
    })
}

/// The catalog's choices in its order, then the text model in use when it is none of them (chosen in a terminal), so
/// the card never hides what search runs on.
fn models_of(v: &Value, src: &NotesSetupSource) -> Vec<NotesModel> {
    let text: Vec<&Value> = v["items"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|m| m["kind"].as_str().is_none_or(|k| k == "text"))
        .collect();
    let find = |id: &str| text.iter().find(|m| m["id"].as_str() == Some(id)).and_then(|m| model_of(m, src));
    let mut models: Vec<NotesModel> = src.choices.iter().filter_map(|id| find(id)).collect();
    if let Some(other) = text
        .iter()
        .filter(|m| m["default"].as_bool() == Some(true))
        .filter_map(|m| model_of(m, src))
        .find(|m| !src.choices.contains(&m.id))
    {
        models.push(other);
    }
    models
}

fn list_models(tool: &'static Tool, src: &NotesSetupSource) -> Result<Vec<NotesModel>, String> {
    let (out, json) = crate::skills::call(models_tool(tool)?, &src.models, CALL)?;
    match json {
        Some(v) if out.code == Some(0) => Ok(models_of(&v, src)),
        j => Err(crate::skills::failure(&out, j.as_ref())),
    }
}

/// A model the card shows, as memo lists it now: the only ids that reach `models download` and `models set`.
fn shown_model(tool: &'static Tool, src: &NotesSetupSource, id: &str) -> Result<NotesModel, String> {
    list_models(tool, src)?.into_iter().find(|m| m.id == id).ok_or_else(|| format!("files offers no search model {id}"))
}

pub fn status(tool: &'static Tool) -> Result<NotesSetup, String> {
    let src = source(tool)?;
    let state = tools::detect(tool, false);
    let Some(first) = state.installs.first() else { return Ok(NotesSetup::NoMemo) };
    if crate::tools::older(first.version.as_deref(), &src.min_version) {
        return Ok(NotesSetup::Old { version: first.version.clone(), need: src.min_version.clone() });
    }
    let (out, json) = crate::skills::call(tool, &src.folders, CALL)?;
    let Some(list) = json.filter(|_| out.code == Some(0)) else {
        return Err(crate::skills::failure(&out, out.json().as_ref()));
    };
    // Without the model list the card still works for folders; the search step then stays hidden.
    let models = list_models(tool, src).unwrap_or_default();
    let vaults = vaults_of(&vault_lists(), &added_paths(&list));
    Ok(NotesSetup::Ready { folders: folders_of(&list), models, vaults })
}

/// Without `plain`, a folder that is no vault but holds vaults is not added: the card offers them one by one first.
pub fn add_folder(tool: &Tool, path: &str, plain: bool) -> Result<NotesFolderAdded, String> {
    let src = source(tool)?;
    let path = match checked_folder(path) {
        Ok(p) => p,
        Err(problem) => return Ok(NotesFolderAdded::Failed { problem }),
    };
    let format = format_of(Path::new(&path));
    if !plain && format == "markdown" {
        let added = match crate::skills::call(tool, &src.folders, CALL) {
            Ok((out, Some(list))) if out.code == Some(0) => added_paths(&list),
            _ => Vec::new(),
        };
        let vaults = vaults_inside(Path::new(&path), paths::home().as_deref(), &added);
        if !vaults.is_empty() {
            return Ok(NotesFolderAdded::HoldsVaults { vaults });
        }
    }
    let words = with(&with(&src.add, "{path}", &path), "{format}", format);
    let (out, json) = crate::skills::call(tool, &words, CALL)?;
    if out.code == Some(0)
        && let Some(folder) = json.as_ref().map(crate::skills::body).and_then(folder_of)
    {
        return Ok(NotesFolderAdded::Added { folder });
    }
    Ok(NotesFolderAdded::Failed { problem: problem_of(&out, json.as_ref()) })
}

pub fn remove_folder(tool: &Tool, id: &str, delete_notes: bool) -> Result<NotesFolderRemoved, String> {
    let src = source(tool)?;
    let id = match checked_folder_id(id) {
        Ok(id) => id,
        Err(problem) => return Ok(NotesFolderRemoved::Failed { problem }),
    };
    let words = if delete_notes { &src.remove_delete } else { &src.remove };
    let (out, json) = crate::skills::call(tool, &with(words, "{id}", id), CALL)?;
    if out.code == Some(0)
        && let Some(item) = json.as_ref().map(crate::skills::body).filter(|i| i["removed"].as_bool() == Some(true))
    {
        return Ok(NotesFolderRemoved::Removed { notes_deleted: item["notes_deleted"].as_u64() });
    }
    Ok(NotesFolderRemoved::Failed { problem: problem_of(&out, json.as_ref()) })
}

pub fn download_args(tool: &'static Tool, model: &str) -> Result<Vec<String>, String> {
    let src = source(tool)?;
    Ok(download_words(src, &shown_model(tool, src, model)?))
}

fn download_words(src: &NotesSetupSource, model: &NotesModel) -> Vec<String> {
    with(&src.download, "{model}", &model.id)
}

/// memo's `models set`: the model must be downloaded; memo then embeds what it lacks at the next syncs.
pub fn use_model(tool: &'static Tool, model: &str) -> Result<NotesModelUsed, String> {
    let src = source(tool)?;
    let model = shown_model(tool, src, model)?;
    let (out, json) = crate::skills::call(models_tool(tool)?, &with(&src.use_model, "{model}", &model.id), CALL)?;
    if out.code != Some(0) {
        return Ok(NotesModelUsed::Failed { problem: problem_of(&out, json.as_ref()) });
    }
    Ok(used_of(json.as_ref().map(crate::skills::body)))
}

fn used_of(item: Option<&Value>) -> NotesModelUsed {
    let item = item.unwrap_or(&Value::Null);
    let previous = item["previous"].as_str().or_else(|| item["previous"]["id"].as_str()).map(str::to_string);
    NotesModelUsed::Used {
        previous,
        to_embed: item["to_embed"].as_u64(),
        estimate_seconds: item["estimate_seconds"].as_u64(),
    }
}

pub fn sync_args(tool: &Tool) -> Result<Vec<String>, String> {
    Ok(source(tool)?.sync.clone())
}

/// Downloads one of the card's models. A memo that prints no progress lines leaves the bar without an end; a stop kills it.
pub fn download(tool: &Tool, args: &[String], stopped: &dyn Fn() -> bool, send: &dyn Fn(NotesModelEvent)) {
    let Some(bin) = tools::program(&tool.bin) else {
        return send(NotesModelEvent::Failed { problem: NotesProblem::Other });
    };
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let cmd = run::command(&bin, &refs, Some(&paths::search_path()));
    let (mut out, mut err) = (String::new(), String::new());
    let result = run::stream_stoppable(cmd, DOWNLOAD_LIMIT, stopped, GRACE, drop, |line| match line {
        Line::Out(l) => out = format!("{out}{l}\n"),
        Line::Err(l) => match counted_of(&l, "download") {
            Some(c) => send(NotesModelEvent::Counted { done: c.done, total: c.total, unit: c.unit, label: c.label }),
            None => err = format!("{err}{l}\n"),
        },
    });
    let output = run::Output { code: None, stdout: out, stderr: err };
    let json = output.json().or_else(|| serde_json::from_str(output.stderr.lines().last().unwrap_or_default()).ok());
    send(match result {
        _ if stopped() => NotesModelEvent::Stopped,
        Err(RunError::Cancelled) => NotesModelEvent::Stopped,
        Err(RunError::TimedOut) => NotesModelEvent::Failed { problem: NotesProblem::Offline },
        Err(_) => NotesModelEvent::Failed { problem: NotesProblem::Other },
        Ok(Some(0)) => NotesModelEvent::Done,
        Ok(_) => NotesModelEvent::Failed { problem: problem_of(&output, json.as_ref()) },
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    // memo 0.131.61's own answers, recorded in a throwaway home.
    const MODELS: &str = include_str!("../tests/fixtures/notes-models/memo-0.131.61-models-list.json");
    const SET: &str = include_str!("../tests/fixtures/notes-models/memo-0.131.61-set.json");
    const NOT_DOWNLOADED: &str = include_str!("../tests/fixtures/notes-models/memo-0.131.61-set-not-downloaded.json");

    fn files_src() -> &'static NotesSetupSource {
        source(crate::catalog::tool("files").unwrap()).unwrap()
    }

    #[test]
    fn folders_run_on_files_and_search_models_on_wcat() {
        let files = crate::catalog::tool("files").unwrap();
        assert_eq!(files_src().sync.join(" "), "sync --record --json");
        assert_eq!(models_tool(files).unwrap().bin, "wcat-wirecat");
        assert!(models_tool(crate::catalog::tool("tg").unwrap()).is_err());
    }

    #[test]
    fn shows_the_catalogs_choices_best_first_with_the_terms_link() {
        let models = models_of(&serde_json::from_str(MODELS).unwrap(), files_src());
        let ids: Vec<&str> = models.iter().map(|m| m.id.as_str()).collect();
        assert_eq!(ids, ["embeddinggemma", "e5-small"]);
        assert_eq!(models[0].role, NotesModelRole::Recommended);
        assert!(!models[0].in_use);
        assert_eq!(models[1].role, NotesModelRole::Alternative);
        assert_eq!(models[0].terms.as_deref(), Some("https://ai.google.dev/gemma/terms"));
        assert!(models[1].in_use && models[1].terms.is_none());
        assert_eq!(models[1].size_bytes, 135_391_358);
    }

    #[test]
    fn a_model_in_use_that_is_no_choice_is_still_shown() {
        let mut v: Value = serde_json::from_str(MODELS).unwrap();
        for m in v["items"].as_array_mut().unwrap() {
            m["default"] = Value::Bool(m["id"] == "e5-large");
        }
        let ids: Vec<String> = models_of(&v, files_src()).into_iter().map(|m| m.id).collect();
        assert_eq!(ids, ["embeddinggemma", "e5-small", "e5-large"]);
    }

    #[test]
    fn every_model_is_downloaded_and_set_by_id_terms_or_not() {
        let models = models_of(&serde_json::from_str(MODELS).unwrap(), files_src());
        assert_eq!(download_words(files_src(), &models[0]).join(" "), "models download embeddinggemma --json");
        assert_eq!(download_words(files_src(), &models[1]).join(" "), "models download e5-small --json");
        assert_eq!(with(&files_src().use_model, "{model}", "e5-small").join(" "), "models set e5-small --json");
    }

    #[test]
    fn reads_what_switching_will_embed() {
        let v: Value = serde_json::from_str(SET).unwrap();
        assert_eq!(
            used_of(Some(crate::skills::body(&v))),
            NotesModelUsed::Used { previous: Some("e5-small".into()), to_embed: Some(0), estimate_seconds: Some(0) }
        );
        assert_eq!(used_of(None), NotesModelUsed::Used { previous: None, to_embed: None, estimate_seconds: None });
        let refused: Value = serde_json::from_str(NOT_DOWNLOADED).unwrap();
        assert_eq!(refused["error"]["reason"], "model.not-downloaded");
    }

    #[test]
    fn a_folder_must_be_an_absolute_existing_directory() {
        let dir = std::env::temp_dir();
        assert!(checked_folder(dir.to_str().unwrap()).is_ok());
        for bad in ["", "notes", "-rf", "--json", "~/notes", "../x", "/no/such/folder/here", "/etc/pass\0wd"] {
            assert_eq!(checked_folder(bad), Err(NotesProblem::FolderUnreadable), "{bad}");
        }
    }

    #[test]
    fn a_file_is_not_a_folder() {
        let file = std::env::temp_dir().join(format!("wirecat-notes-setup-{}", std::process::id()));
        std::fs::write(&file, "x").unwrap();
        assert_eq!(checked_folder(file.to_str().unwrap()), Err(NotesProblem::FolderUnreadable));
        std::fs::remove_file(file).unwrap();
    }

    #[test]
    fn a_folder_id_is_a_plain_word_that_is_never_an_option() {
        for good in ["3", "26", "a_b-c.d"] {
            assert_eq!(checked_folder_id(good), Ok(good));
        }
        let long = "1".repeat(65);
        for bad in ["", "-1", "--yes", "../x", "/a", "a b", "a;b", "google-drive:1", "1\n2", long.as_str()] {
            assert_eq!(checked_folder_id(bad), Err(NotesProblem::Other), "{bad}");
        }
    }

    fn temp_dir(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("wirecat-notes-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn a_vault_and_the_folders_inside_it_are_obsidian_and_others_plain_markdown() {
        let root = temp_dir("format");
        let vault = root.join("Vault");
        std::fs::create_dir_all(vault.join(".obsidian")).unwrap();
        std::fs::create_dir_all(vault.join("Daily/2026")).unwrap();
        std::fs::create_dir_all(root.join("Plain")).unwrap();
        assert_eq!(format_of(&vault), "obsidian");
        assert_eq!(format_of(&vault.join("Daily/2026")), "obsidian");
        assert_eq!(format_of(&root.join("Plain")), "markdown");
        std::fs::create_dir_all(root.join("File")).unwrap();
        std::fs::write(root.join("File/.obsidian"), "not a folder").unwrap();
        assert_eq!(format_of(&root.join("File")), "markdown");
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn the_folder_and_its_format_are_the_only_words_filled_in() {
        let add = &files_src().add;
        let words = with(&with(add, "{path}", "/a b/c"), "{format}", "markdown");
        assert_eq!(words.join(" "), "folders add /a b/c --format markdown --no-record --json");
    }

    #[test]
    fn offers_the_listed_vaults_that_exist_and_overlap_no_folder_memo_reads() {
        let root = temp_dir("vaults");
        for v in ["Work", "archive", "Added", "Parent/Inner", "Outer", "File"] {
            std::fs::create_dir_all(root.join(v)).unwrap();
        }
        std::fs::remove_dir(root.join("File")).unwrap();
        std::fs::write(root.join("File"), "x").unwrap();
        let p = |n: &str| root.join(n).to_string_lossy().into_owned();
        let list = root.join("obsidian.json");
        let json = serde_json::json!({"vaults": {
            "a1": {"path": p("Work"), "ts": 1, "open": true},
            "b2": {"path": p("archive"), "ts": 2},
            "c3": {"path": p("Added"), "ts": 3},
            "d4": {"path": p("Parent/Inner"), "ts": 4},
            "e5": {"path": p("Outer"), "ts": 5},
            "f6": {"path": p("Gone"), "ts": 6},
            "g7": {"path": p("File"), "ts": 7},
            "h8": {"path": "relative/vault", "ts": 8}
        }});
        std::fs::write(&list, json.to_string()).unwrap();
        let added = [root.join("Added"), root.join("Parent"), root.join("Outer/Daily")];
        let found = vaults_of(&[list.clone(), list, root.join("missing.json")], &added);
        let names: Vec<&str> = found.iter().map(|v| v.name.as_str()).collect();
        assert_eq!(names, ["archive", "Work"]);
        assert_eq!(found[1].path, p("Work"));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn a_vault_memo_reads_by_a_link_is_not_offered_again() {
        let root = temp_dir("vault-link");
        std::fs::create_dir_all(root.join("Real/.obsidian")).unwrap();
        std::os::unix::fs::symlink(root.join("Real"), root.join("Link")).unwrap();
        let list = root.join("obsidian.json");
        let json = serde_json::json!({"vaults": {"a": {"path": root.join("Link").to_string_lossy(), "ts": 1}}});
        std::fs::write(&list, json.to_string()).unwrap();
        assert_eq!(vaults_of(std::slice::from_ref(&list), &[root.join("Real")]), Vec::new());
        assert_eq!(vaults_of(&[list], &[]).len(), 1);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn a_vault_memo_stored_in_the_long_path_form_is_not_offered_again() {
        let root = temp_dir("vault-long");
        std::fs::create_dir_all(root.join("Vault/.obsidian")).unwrap();
        let plain = root.join("Vault");
        let long = std::path::PathBuf::from(format!(r"\\?\{}", plain.display()));
        let list = root.join("obsidian.json");
        let json = serde_json::json!({"vaults": {"a": {"path": plain.to_string_lossy(), "ts": 1}}});
        std::fs::write(&list, json.to_string()).unwrap();
        assert_eq!(vaults_of(&[list], &[long]), Vec::new());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn compares_a_long_windows_path_and_a_plain_one_as_one_folder() {
        let seen = [normal(Path::new(r"\\?\C:\Notes"))];
        assert!(overlaps(&seen, Path::new(r"C:\Notes")));
        assert!(!overlaps(&seen, Path::new(r"C:\Other")));
    }

    #[test]
    fn the_folders_memo_reads_here_are_the_ones_with_a_path() {
        let list = serde_json::json!({"items": [
            {"id": "1", "path": "/srv/notes", "format": "markdown"},
            {"id": "7", "name": "Vault", "format": "obsidian", "path": null},
            {"id": "22", "name": "google-drive:1", "format": "markdown", "path": null, "kept_by": "drive"}
        ]});
        assert_eq!(added_paths(&list), [std::path::PathBuf::from("/srv/notes")]);
        assert_eq!(added_paths(&serde_json::json!({})), Vec::<std::path::PathBuf>::new());
    }

    #[test]
    fn finds_the_vaults_one_or_two_levels_down_and_no_deeper() {
        let root = temp_dir("inside");
        for d in ["Notes/.obsidian", "Work/Client/.obsidian", "Deep/a/b/.obsidian", ".hidden/.obsidian", "Plain/x"] {
            std::fs::create_dir_all(root.join(d)).unwrap();
        }
        let names: Vec<String> = vaults_inside(&root, None, &[]).into_iter().map(|v| v.name).collect();
        assert_eq!(names, ["Client", "Notes"]);
        assert_eq!(vaults_inside(&root.join("Plain"), None, &[]), Vec::new());
        let read = vaults_inside(&root, None, &[root.join("Notes"), root.join("Work")]);
        assert_eq!(read, Vec::new());
        std::fs::create_dir_all(root.join("Library/Vault/.obsidian")).unwrap();
        assert_eq!(vaults_inside(&root, None, &[root.join("Notes"), root.join("Work")]), Vec::new());
        assert_eq!(vaults_inside(&root, Some(&root.join("Notes")), &[]), Vec::new());
        assert_eq!(vaults_inside(&root.join("Work"), Some(&root), &[]).len(), 1);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_vault_list_obsidian_changed_reads_as_none() {
        for bad in ["", "[]", "{}", r#"{"vaults": []}"#, r#"{"vaults": {"a": {"path": 3}}}"#, "not json"] {
            assert_eq!(vaults_in(bad), Vec::<String>::new(), "{bad}");
        }
    }

    #[test]
    fn the_path_is_the_only_word_filled_in() {
        let words = vec!["folders".into(), "add".into(), "{path}".into(), "--json".into()];
        assert_eq!(with(&words, "{path}", "/a b/c"), ["folders", "add", "/a b/c", "--json"]);
    }

    #[test]
    fn memo_failures_become_one_problem() {
        assert_eq!(classify("not_found", "", "/x is not a folder"), NotesProblem::FolderUnreadable);
        assert_eq!(classify("internal_error", "", "enospc: no space left on device"), NotesProblem::DiskFull);
        assert_eq!(classify("network_error", "", "fetch failed"), NotesProblem::Offline);
        assert_eq!(classify("validation_error", "", "unknown command 'download'"), NotesProblem::TooOld);
        assert_eq!(classify("provider_unavailable", "profile.locked", "another sync holds this"), NotesProblem::Busy);
        assert_eq!(classify("internal_error", "", "boom"), NotesProblem::Other);
    }

    #[test]
    fn only_folders_with_a_path_here_are_listed() {
        let v: Value = serde_json::json!({"items": [
            {"id": "26", "path": "/home/a/notes", "format": "obsidian"},
            {"id": "7", "name": "Vault", "format": "obsidian", "path": null},
            {"id": "22", "name": "google-drive:1", "format": "markdown", "path": null, "kept_by": "drive"}
        ]});
        let found = folders_of(&v);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].name, "notes");
    }
}
