use crate::catalog::{self, Tool};
use crate::install::Running;
use crate::run::{self, Line, RunError};
use crate::{paths, runs};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;
use tauri::ipc::Channel;

/// The tool's own `--timeout` (two hours in the catalog) ends a sync first and keeps what it fetched; this limit only
/// catches a tool that ignores it.
const LIMIT: Duration = Duration::from_hours(3);
/// Time for the tool to finish its page and close the store after SIGTERM; then the whole group is killed.
const GRACE: Duration = Duration::from_secs(5);
const LAST_TIMEOUT: Duration = Duration::from_secs(20);

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncSource {
    /// `None` when the tool has no sync to start (`WhatsApp` syncs while `wa serve` runs); `note` says so.
    pub run: Option<Vec<String>>,
    pub last: Option<Vec<String>>,
    pub last_shape: LastShape,
    pub what: String,
    /// The sync on a timer, for a tool whose own `schedule command` runs it per account.
    #[serde(default)]
    pub schedule: Option<crate::sync_schedule::ScheduleSource>,
}

#[derive(Debug, Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum LastShape {
    /// `runs list` of the sync command: the newest successful run of the profile.
    Runs,
    /// drive's `status`: `item.last_sync`, set only when nothing is left, and `item.pending`.
    DriveStatus,
    /// A messenger with no full sync (wa): `server status`. Live while its serve is connected, else `current_at`, when
    /// the last serve had the store current.
    ServerStatus,
}

/// Counts only: titles, chat keys and account names in the tool's answer stay in Rust.
#[derive(specta::Type, Debug, Serialize, Clone, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
#[serde(rename = "SyncSummary")]
pub struct Summary {
    /// New messages, files, meetings, emails or changed notes.
    pub new: u64,
    /// How many chats, accounts or folders brought something new.
    pub places: u64,
    pub failed: u64,
    /// Files the tool will fetch on the next run.
    pub left: u64,
    pub complete: bool,
    /// Only memo, while search rewriting is on: what this sync sent to the hosted model.
    pub enrichment: Option<crate::enrichment::SyncEnrichment>,
}

#[derive(specta::Type, Debug, Serialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum CountUnit {
    Files,
    Bytes,
}

/// `{"event":"progress","step":"notes"|"download","done","total","unit","label"}`, the release that prints it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Counted {
    pub done: u64,
    pub total: u64,
    pub unit: CountUnit,
    /// A folder id or a model id, never a path: anything else is dropped.
    pub label: Option<String>,
}

#[derive(specta::Type, Debug, Serialize, Clone, PartialEq)]
#[serde(tag = "event", rename_all = "camelCase")]
pub enum SyncEvent {
    /// A stage from a fixed list, read from the tool's notes; never the note itself.
    Stage {
        stage: String,
    },
    /// cli-core's `progress` line, from the release that prints one: counts only, never a chat.
    #[serde(rename_all = "camelCase")]
    Progress {
        chats: Option<u64>,
        chats_done: Option<u64>,
        fetched: u64,
        /// What `fetched` counts up to, when the tool knows it.
        total: Option<u64>,
    },
    /// How far `sync --only notes` is, in files; never what it reads. `label` is a folder id.
    Counted {
        done: u64,
        total: u64,
        unit: CountUnit,
        label: Option<String>,
    },
    Done {
        summary: Summary,
    },
    Stopped,
    /// `code` and `reason` are the tool's own (`timeout`, `profile.locked`…); the interface says what to do.
    /// `message` is always the app's own words: a tool's message can name a chat (RISK-44), so only its `code`,
    /// `reason` and the id of its failed run leave Rust, and the window links that run on the Logs page.
    Failed {
        message: String,
        code: Option<String>,
        reason: Option<String>,
        run: Option<String>,
        /// How long the service asked to wait before the next try, when the tool says (`retry.after_ms`).
        #[serde(rename = "retryAfterMs")]
        retry_after_ms: Option<u64>,
    },
}

#[derive(specta::Type, Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LastSync {
    /// When the newest successful sync ended, as the tool printed it.
    pub at: Option<String>,
    pub left: Option<u64>,
    /// False when the tool cannot say (too old for `runs list`, or its answer did not parse).
    pub known: bool,
    /// Its serve is connected now, so new data arrives as it comes: no time to show.
    pub live: bool,
}

fn source(tool: &Tool) -> Result<&SyncSource, String> {
    tool.sync.as_ref().ok_or_else(|| format!("{} has no sync", tool.name))
}

fn per_profile(words: &[String]) -> bool {
    words.iter().any(|w| w == "{profile}")
}

/// One sync per package and profile. memo keeps one lock for every account, so its key has no profile.
pub fn key(tool: &'static Tool, profile: Option<&str>) -> String {
    let owner = &catalog::owner(tool).id;
    match profile {
        Some(p) if tool.sync.as_ref().and_then(|s| s.run.as_deref()).is_some_and(per_profile) => {
            format!("sync:{owner}:{p}")
        }
        _ => format!("sync:{owner}"),
    }
}

/// The prefix every sync of a package's keys starts with, so an install can refuse while one runs.
pub fn package_prefix(owner: &str) -> String {
    format!("sync:{owner}")
}

/// Starts the sync's key unless it runs already or its package installs; the refusal is the sentence the window shows.
pub fn claim(tool: &'static Tool, profile: Option<&str>, running: &Running) -> Result<String, String> {
    let key = key(tool, profile);
    let package = &catalog::owner(tool).id;
    if running.start_unless(&key, |k| k == package) {
        return Ok(key);
    }
    Err(if running.busy(package) {
        format!("{} is being installed or updated. Sync when it is done.", tool.name)
    } else {
        "This sync is still running or stopping. Try again in a few seconds.".into()
    })
}

/// One sync per package and profile, none while the package installs; `args` are the catalog's words for this run.
pub fn run_guarded(
    tool: &'static Tool,
    profile: Option<&str>,
    args: &[String],
    running: &Running,
    events: &Channel<SyncEvent>,
) {
    let send = |e: SyncEvent| {
        let _ = events.send(e);
    };
    match claim(tool, profile, running) {
        Err(message) => send(SyncEvent::Failed {
            message,
            code: None,
            reason: Some("app.busy".into()),
            run: None,
            retry_after_ms: None,
        }),
        Ok(key) => {
            run(tool, args, &|| !running.is_running(&key), &send);
            running.finish(&key);
        }
    }
}

/// The catalog's words with the profile the owner chose; a tool that syncs per profile never gets a default one.
pub fn args(tool: &Tool, profile: Option<&str>) -> Result<Vec<String>, String> {
    let words = source(tool)?.run.as_ref().ok_or_else(|| format!("{} has no sync to start", tool.name))?;
    catalog::with_profile(words, profile)
}

pub fn run(tool: &Tool, args: &[String], stopped: &dyn Fn() -> bool, send: &dyn Fn(SyncEvent)) {
    let Some(bin) = crate::tools::program(&tool.bin) else {
        return send(failed(format!("{} is not installed.", tool.name), None, None));
    };
    let what = source(tool).map_or_else(|_| String::new(), |s| s.what.clone());
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let cmd = run::command(&bin, &refs, Some(&paths::search_path()));
    let mut stdout = String::new();
    let mut error = None;
    let mut last_stage = None;
    let result = run::stream_stoppable(cmd, LIMIT, stopped, GRACE, drop, |line| match line {
        Line::Out(l) => {
            stdout.push_str(&l);
            stdout.push('\n');
        }
        Line::Err(l) => {
            if let Some(e) = error_of(&tool.name, &l) {
                error = Some(e);
            } else if let Some(p) = progress_of(&l) {
                send(p);
            } else if let Some(c) = counted_of(&l, "notes") {
                send(SyncEvent::Counted { done: c.done, total: c.total, unit: c.unit, label: c.label });
            } else if let Some(stage) = stage_of(&l)
                && last_stage != Some(stage)
            {
                last_stage = Some(stage);
                send(SyncEvent::Stage { stage: stage.into() });
            }
        }
    });
    send(finish(&tool.name, &what, result, &stdout, error, stopped()));
}

/// The tool's notes, read into a stage. Notes name chats and accounts, so only the stage leaves.
fn stage_of(line: &str) -> Option<&'static str> {
    let l = line.trim_start_matches(['·', ' ']);
    if l.contains("messages so far") {
        Some("Fetching messages")
    } else if l.contains("FloodWait") || l.contains("rate limit") || l.contains("waiting ") {
        Some("Waiting for the service's rate limit")
    } else if l.starts_with("mail ") {
        Some("Reading mail")
    } else if l.contains("embedding") || l.contains("search by meaning") {
        Some("Preparing search")
    } else {
        None
    }
}

/// `{"event":"progress","step":"sync","chats","chats_done","fetched","total"}`; any other field is dropped.
fn progress_of(line: &str) -> Option<SyncEvent> {
    let v: Value = serde_json::from_str(line.trim()).ok()?;
    if v.get("event")?.as_str()? != "progress" || v.get("step")?.as_str()? != "sync" {
        return None;
    }
    Some(SyncEvent::Progress {
        chats: v.get("chats").and_then(Value::as_u64),
        chats_done: v.get("chats_done").and_then(Value::as_u64),
        fetched: v.get("fetched").and_then(Value::as_u64)?,
        total: v.get("total").and_then(Value::as_u64),
    })
}

/// A progress line of the given step. memo redraws one line with `\r`, so the newest piece is the last one.
pub fn counted_of(line: &str, step: &str) -> Option<Counted> {
    let last = line.rsplit('\r').map(str::trim).find(|s| !s.is_empty())?;
    let v: Value = serde_json::from_str(last).ok()?;
    if v.get("event")?.as_str()? != "progress" || v.get("step")?.as_str()? != step {
        return None;
    }
    let unit = match v.get("unit")?.as_str()? {
        "files" => CountUnit::Files,
        "bytes" => CountUnit::Bytes,
        _ => return None,
    };
    let label = v.get("label").and_then(Value::as_str).filter(|l| is_label(l)).map(str::to_string);
    Some(Counted { done: v.get("done")?.as_u64()?, total: v.get("total")?.as_u64()?, unit, label })
}

/// A folder id or model id (`26`, `e5-small`); a path or a sentence is not one.
pub fn is_label(l: &str) -> bool {
    !l.is_empty()
        && l.len() <= 64
        && l.chars().next().is_some_and(|c| c.is_ascii_alphanumeric())
        && l.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-' | ':'))
}

/// The error envelope a failing tool prints on stderr, with its message masked.
fn error_of(name: &str, line: &str) -> Option<SyncEvent> {
    let value: Value = serde_json::from_str(line.trim()).ok()?;
    let e = value.get("error")?;
    let word = |k: &str| e.get(k).and_then(Value::as_str).filter(|w| is_word(w)).map(str::to_string);
    let code = word("code");
    let run = e.get("run_id").and_then(Value::as_str).filter(|r| runs::validate_run(r).is_ok()).map(str::to_string);
    let message = match &code {
        Some(c) => format!("{name} stopped with the error {c}."),
        None => format!("{name} stopped with an error."),
    };
    let retry_after_ms = e
        .get("retry")
        .and_then(|r| r.get("after_ms"))
        .or_else(|| e.get("details").and_then(|d| d.get("retry_after_ms")))
        .and_then(Value::as_u64);
    Some(SyncEvent::Failed { message, code, reason: word("reason"), run, retry_after_ms })
}

/// A code or reason is an identifier (`provider_unavailable`, `profile.locked`); anything else is dropped.
fn is_word(w: &str) -> bool {
    !w.is_empty()
        && w.len() <= 64
        && w.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '_' | '.' | '-'))
}

fn finish(
    name: &str,
    what: &str,
    result: Result<Option<i32>, RunError>,
    stdout: &str,
    error: Option<SyncEvent>,
    stopped: bool,
) -> SyncEvent {
    let answer = run::Output { code: None, stdout: stdout.into(), stderr: String::new() }.json();
    let summary = answer.as_ref().and_then(|v| v.get("item")).map(|item| summary_of(what, item));
    match (result, summary, error) {
        (Err(RunError::Cancelled) | Ok(_), _, _) if stopped => SyncEvent::Stopped,
        (Ok(Some(0)), Some(summary), _) | (Ok(_), Some(summary), None) => SyncEvent::Done { summary },
        (Ok(_), _, Some(e)) => e,
        (Ok(Some(code)), None, None) => failed(format!("{name} stopped with exit code {code}."), None, None),
        (Ok(None), None, None) => failed(format!("{name} was stopped by the system."), None, None),
        (Err(RunError::TimedOut), _, _) => {
            failed(format!("The sync ran longer than {} hours.", LIMIT.as_secs() / 3600), Some("timeout".into()), None)
        }
        (Err(e), _, _) => failed(format!("Could not run {name}: {e}."), None, None),
    }
}

fn failed(message: String, code: Option<String>, reason: Option<String>) -> SyncEvent {
    SyncEvent::Failed { message, code, reason, run: None, retry_after_ms: None }
}

fn count(v: &Value, key: &str) -> u64 {
    v.get(key).and_then(Value::as_u64).unwrap_or(0)
}

fn list<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    v.get(key).and_then(Value::as_array).map_or(&[], Vec::as_slice)
}

/// Each tool's own result, in counts. Unknown shapes give zeros rather than an error: the sync itself succeeded.
fn summary_of(what: &str, item: &Value) -> Summary {
    Summary { enrichment: crate::enrichment::sync_enrichment(item), ..counts_of(what, item) }
}

fn counts_of(what: &str, item: &Value) -> Summary {
    let flag = |v: &Value, k: &str| v.get(k).and_then(Value::as_bool);
    match what {
        "messages" => {
            let chats = list(item, "items");
            let failed = item.get("batch").map(|b| count(b, "failed")).filter(|n| *n > 0);
            Summary {
                new: count(item, "fetched"),
                places: chats.iter().filter(|c| count(c, "fetched") > 0).count() as u64,
                failed: failed.unwrap_or_else(|| chats.iter().filter(|c| c.get("error").is_some()).count() as u64),
                left: 0,
                complete: flag(item, "complete").unwrap_or(true),
                enrichment: None,
            }
        }
        "files" => {
            let left = count(item, "pending");
            Summary {
                new: count(item, "saved"),
                places: 0,
                failed: list(item, "errors").len() as u64,
                left,
                complete: left == 0,
                enrichment: None,
            }
        }
        "mail" => {
            let left = count(item, "remaining");
            Summary {
                new: count(item, "saved"),
                places: 0,
                failed: count(item, "unreadable"),
                left,
                complete: flag(item, "complete").unwrap_or(left == 0),
                enrichment: None,
            }
        }
        "meetings" => {
            let failed = list(item, "warnings").len() as u64;
            Summary {
                new: count(item, "meetings"),
                places: 0,
                failed,
                left: 0,
                complete: failed == 0,
                enrichment: None,
            }
        }
        "records" => records_summary(item),
        // The files CLI: one entry per folder, and a folder that failed is in `failed` (the run then exits 1).
        "notes" => {
            let notes = list(item, "notes");
            let failed = list(item, "failed").len() as u64;
            Summary {
                new: notes.iter().map(|n| count(n, "changed")).sum(),
                places: notes.iter().filter(|n| count(n, "changed") > 0).count() as u64,
                failed,
                left: 0,
                complete: failed == 0,
                enrichment: None,
            }
        }
        "tracker" | "events" | "content" => {
            let lists = list(item, "synced");
            Summary {
                new: lists.iter().map(|l| count(l, "saved")).sum(),
                places: lists.iter().filter(|l| count(l, "saved") > 0).count() as u64,
                failed: lists.iter().filter(|l| l.get("error").is_some()).count() as u64,
                left: 0,
                complete: flag(item, "complete").unwrap_or(true),
                enrichment: None,
            }
        }
        _ => {
            let mail = list(item, "mail");
            let notes = list(item, "notes");
            let saved = |m: &&Value| count(m, "saved") > 0;
            let changed = |n: &&Value| count(n, "changed") > 0;
            Summary {
                new: mail.iter().map(|m| count(m, "saved")).sum::<u64>()
                    + notes.iter().map(|n| count(n, "changed")).sum::<u64>(),
                places: (mail.iter().filter(saved).count() + notes.iter().filter(changed).count()) as u64,
                failed: list(item, "failed").len() as u64,
                left: 0,
                complete: mail.iter().all(|m| flag(m, "complete").unwrap_or(true)),
                enrichment: None,
            }
        }
    }
}

/// An own tool's sync answer has no shape `WireCat` defines (`own_tools.rs` names an own sync "records" unless it is a
/// known word), so this
/// reads the two cli-core gives it: a count per kind the CRM port saved (`"deals": 15`), and the records envelope's
/// receipt (`"invoices": {"created": 8, "updated": 0, "refused": 0}`), each kind one place.
fn records_summary(item: &Value) -> Summary {
    let fields = item.as_object().into_iter().flatten();
    let per_kind: Vec<u64> = fields
        .clone()
        .filter_map(|(_, v)| v.as_u64().or_else(|| v.is_object().then(|| count(v, "created") + count(v, "updated"))))
        .collect();
    let refused: u64 = fields.filter(|(_, v)| v.is_object()).map(|(_, v)| count(v, "refused")).sum();
    Summary {
        new: per_kind.iter().sum(),
        places: per_kind.iter().filter(|n| **n > 0).count() as u64,
        failed: refused + list(item, "issues").len() as u64,
        left: 0,
        complete: item.get("state").and_then(Value::as_str) != Some("partial"),
        enrichment: None,
    }
}

/// When the profile last synced, from the tool's own answer: never the database.
pub fn last(tool: &Tool, profile: Option<&str>) -> Result<LastSync, String> {
    let src = source(tool)?;
    let unknown = LastSync { at: None, left: None, known: false, live: false };
    let Some(words) = &src.last else { return Ok(unknown) };
    let args = catalog::with_profile(words, profile)?;
    let bin = crate::tools::program(&tool.bin).ok_or("the tool is not installed")?;
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let out = crate::cli_server::run(&bin, &refs, LAST_TIMEOUT).map_err(|e| e.to_string())?;
    Ok(match out.json() {
        Some(v) if v.get("error").is_none() => read_last(src.last_shape, &v, profile, whole(src)),
        _ => unknown,
    })
}

/// The app's sync takes every chat (`--all`); a one-chat `messages sync` an agent ran is not "last synced".
fn whole(src: &SyncSource) -> bool {
    src.run.as_ref().is_some_and(|run| run.iter().any(|w| w == "--all"))
}

fn read_last(shape: LastShape, v: &Value, profile: Option<&str>, whole: bool) -> LastSync {
    let text = |v: &Value, k: &str| v.get(k).and_then(Value::as_str).map(str::to_string);
    match shape {
        LastShape::Runs => {
            // A run without a profile is the tool's own (memo); with one, only the chosen profile's counts.
            let mine = |r: &&Value| match (profile, r.get("profile").and_then(Value::as_str)) {
                (Some(p), Some(of)) => p == of,
                _ => true,
            };
            // A run recorded before the tool kept its `argv` cannot say, and counts as before.
            let all = |r: &&Value| {
                !whole || r.get("argv").and_then(Value::as_array).is_none_or(|a| a.iter().any(|w| w == "--all"))
            };
            let at = list(v, "items").iter().filter(mine).find(all).and_then(|r| text(r, "completed_at"));
            LastSync { at, left: None, known: true, live: false }
        }
        LastShape::DriveStatus => {
            let item = v.get("item").unwrap_or(&Value::Null);
            LastSync {
                at: text(item, "last_sync"),
                left: item.get("pending").and_then(Value::as_u64),
                known: true,
                live: false,
            }
        }
        LastShape::ServerStatus => {
            let item = v.get("item").unwrap_or(&Value::Null);
            let on = |k: &str| item.get(k).and_then(Value::as_bool) == Some(true);
            LastSync { at: text(item, "current_at"), left: None, known: true, live: on("running") && on("connected") }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_sync_waits_for_an_install_of_its_package_and_for_itself() {
        let tool = catalog::catalog().tools.iter().find(|t| t.sync.is_some()).unwrap();
        let running = Running::default();
        let package = &catalog::owner(tool).id;
        assert!(running.start(package));
        assert!(claim(tool, Some("work"), &running).unwrap_err().contains("being installed"));
        running.finish(package);
        let key = claim(tool, Some("work"), &running).unwrap();
        assert!(claim(tool, Some("work"), &running).unwrap_err().contains("still running"));
        running.finish(&key);
    }

    #[test]
    fn runs_the_catalogs_words_for_a_profile_the_owner_named() {
        let tg = catalog::tool("tg").unwrap();
        assert_eq!(
            args(tg, Some("work")).unwrap(),
            ["work", "messages", "sync", "--all", "--timeout", "120m", "--record", "--json"]
        );
        assert!(args(tg, None).is_err());
        for bad in ["", "--help", "a;rm -rf ~", "../x y"] {
            assert!(args(tg, Some(bad)).is_err(), "{bad}");
        }
        assert!(args(catalog::tool("wa").unwrap(), Some("personal")).is_err());
        assert_eq!(args(catalog::tool("memo").unwrap(), None).unwrap(), ["sync", "--record", "--json"]);
    }

    #[test]
    fn memo_has_one_key_and_mail_and_messengers_have_one_per_profile() {
        let memo = catalog::tool("memo").unwrap();
        assert_eq!(key(memo, None), "sync:memo");
        let email = catalog::tool("email").unwrap();
        assert_ne!(key(email, Some("a")), key(email, Some("b")));
        let tg = catalog::tool("tg").unwrap();
        assert_ne!(key(tg, Some("a")), key(tg, Some("b")));
        assert!(key(tg, Some("a")).starts_with(&package_prefix("tg")));
    }

    #[test]
    fn a_summary_keeps_counts_and_drops_titles() {
        let item = json!({"chats": 4, "fetched": 1240, "complete": true, "items": [
            {"chat": "1", "title": "Family", "fetched": 1000, "complete": true},
            {"chat": "2", "title": "Work", "fetched": 240, "complete": true},
            {"chat": "3", "title": "Old", "fetched": 0, "complete": true, "current": true},
            {"chat": "4", "title": "Broken", "fetched": 0, "complete": false, "error": "provider_error"}
        ]});
        let s = summary_of("messages", &item);
        assert_eq!(s, Summary { new: 1240, places: 2, failed: 1, left: 0, complete: true, enrichment: None });
        let text = serde_json::to_string(&SyncEvent::Done { summary: s }).unwrap();
        assert!(!text.contains("Family"), "{text}");
    }

    #[test]
    fn reads_drive_wcat_files_and_zoom_answers() {
        let drive = json!({"saved": 12, "pending": 30, "errors": [{"id": "x", "code": "c", "message": "m"}]});
        assert_eq!(
            summary_of("files", &drive),
            Summary { new: 12, places: 0, failed: 1, left: 30, complete: false, enrichment: None }
        );
        let memo = json!({"notes": [{"folder": "~/n", "changed": 2}], "mail": [
            {"account": "me@example.com", "saved": 5, "complete": true},
            {"account": "work", "saved": 0, "complete": false}
        ], "failed": []});
        assert_eq!(
            summary_of("notes and mail", &memo),
            Summary { new: 7, places: 2, failed: 0, left: 0, complete: false, enrichment: None }
        );
        let files = json!({"notes": [{"folder": "~/n", "changed": 3}, {"folder": "~/v", "changed": 0}],
            "notesEmbedded": 3, "failed": [{"folder": "~/gone", "code": "folder_missing"}]});
        assert_eq!(
            summary_of("notes", &files),
            Summary { new: 3, places: 1, failed: 1, left: 0, complete: false, enrichment: None }
        );
        let mail =
            json!({"address": "me@example.com", "saved": 40, "remaining": 120, "unreadable": 1, "complete": false});
        assert_eq!(
            summary_of("mail", &mail),
            Summary { new: 40, places: 0, failed: 1, left: 120, complete: false, enrichment: None }
        );
        let zm = json!({"meetings": 3, "warnings": []});
        assert_eq!(
            summary_of("meetings", &zm),
            Summary { new: 3, places: 0, failed: 0, left: 0, complete: true, enrichment: None }
        );
    }

    #[test]
    fn an_own_tools_records_sync_counts_each_kind_it_saved() {
        let first = json!({"provider": "acme-crm", "account": "acme-demo", "state": "complete",
            "organizations": 10, "people": 25, "deals": 15,
            "invoices": {"created": 8, "updated": 0, "unchanged": 0, "refused": 0, "proposed": ["a"], "waiting": 0},
            "issues": []});
        assert_eq!(
            summary_of("records", &first),
            Summary { new: 58, places: 4, failed: 0, left: 0, complete: true, enrichment: None }
        );
        let again = json!({"state": "partial", "organizations": 0, "people": 0, "deals": 0,
            "invoices": {"created": 0, "updated": 0, "unchanged": 8, "refused": 1},
            "issues": [{"kind": "deal", "reason": "sync.partial", "message": "m"}]});
        assert_eq!(
            summary_of("records", &again),
            Summary { new: 0, places: 0, failed: 2, left: 0, complete: false, enrichment: None }
        );
    }

    #[test]
    fn a_content_sync_counts_what_each_kind_saved() {
        let report = json!({"provider": "wordpress", "account": "blog.example.com:1", "state": "complete",
            "complete": true, "synced": [
                {"kind": "author", "state": "complete", "saved": 2, "deleted": 0},
                {"kind": "term", "state": "complete", "saved": 0, "deleted": 0},
                {"kind": "post", "state": "complete", "saved": 40, "deleted": 1}]});
        assert_eq!(
            summary_of("content", &report),
            Summary { new: 42, places: 2, failed: 0, left: 0, complete: true, enrichment: None }
        );
    }

    #[test]
    fn a_tracker_sync_counts_what_each_list_saved() {
        let report = json!({"provider": "linear", "account": "u1", "state": "partial", "complete": false,
            "synced": [
                {"kind": "issue", "round": "changes", "reset": false, "state": "complete", "saved": 12, "unlisted": 0},
                {"kind": "comment", "round": "changes", "reset": false, "state": "complete", "saved": 0, "unlisted": 0},
                {"kind": "project", "round": "full", "reset": false, "state": "partial", "saved": 3, "unlisted": 0,
                 "error": "rate limited"}],
            "gaps": [], "progress": {"requests": 4, "saved": 15, "steps": 3}});
        assert_eq!(
            summary_of("tracker", &report),
            Summary { new: 15, places: 2, failed: 1, left: 0, complete: false, enrichment: None }
        );
    }

    #[test]
    fn a_calendar_sync_counts_what_each_calendar_saved() {
        let report = json!({"provider": "google", "account_id": 1, "calendars": 3, "complete": true, "state": "complete",
            "synced": [
                {"calendar_id": 1, "round": "changes", "state": "complete", "saved": 4, "removed": 1, "occurrences": 0},
                {"calendar_id": 2, "round": "changes", "state": "complete", "saved": 0, "removed": 0, "occurrences": 0}],
            "not_synced": [{"calendar_id": 3}], "progress": {"calendars": 2, "calendars_done": 2, "saved": 4}});
        assert_eq!(
            summary_of("events", &report),
            Summary { new: 4, places: 1, failed: 0, left: 0, complete: true, enrichment: None }
        );
    }

    #[test]
    fn stages_come_from_known_notes_only() {
        assert_eq!(stage_of("340 messages so far, back to 1234567"), Some("Fetching messages"));
        assert_eq!(stage_of("mail me@example.com: 20 emails' HTML text read again"), Some("Reading mail"));
        assert_eq!(stage_of("something about Family chat"), None);
    }

    #[test]
    fn a_progress_line_keeps_its_counts_only() {
        let line = r#"{"event":"progress","step":"sync","chats":40,"chats_done":3,"fetched":1240,"chat":"Family"}"#;
        assert_eq!(
            progress_of(line),
            Some(SyncEvent::Progress { chats: Some(40), chats_done: Some(3), fetched: 1240, total: None })
        );
        let text = serde_json::to_string(&progress_of(line).unwrap()).unwrap();
        assert!(!text.contains("Family") && text.contains("chatsDone"), "{text}");
        assert_eq!(progress_of(r#"{"event":"progress","step":"history","fetched":1}"#), None);
        assert_eq!(progress_of("12 messages so far"), None);
    }

    #[test]
    fn a_counted_line_takes_the_last_redraw_and_a_label_only_if_it_is_an_id() {
        let line = "{\"event\":\"progress\",\"step\":\"notes\",\"done\":1,\"total\":9,\"unit\":\"files\"}\r\
            {\"event\":\"progress\",\"step\":\"notes\",\"done\":4,\"total\":9,\"unit\":\"files\",\"label\":\"26\"}\r";
        assert_eq!(
            counted_of(line, "notes"),
            Some(Counted { done: 4, total: 9, unit: CountUnit::Files, label: Some("26".into()) })
        );
        let path = r#"{"event":"progress","step":"notes","done":1,"total":2,"unit":"files","label":"/home/a/Private"}"#;
        assert_eq!(counted_of(path, "notes").unwrap().label, None);
        assert_eq!(counted_of(path, "download"), None);
        assert_eq!(
            counted_of(r#"{"event":"progress","step":"notes","done":1,"total":2,"unit":"rows"}"#, "notes"),
            None
        );
    }

    #[test]
    fn an_error_keeps_its_code_reason_and_run_but_never_the_tools_words() {
        let line = r#"{"error":{"code":"provider_error","reason":"profile.locked","message":"chat Family Secrets failed","run_id":"20261027T121457Z-messages-sync-db4f0a"}}"#;
        let SyncEvent::Failed { message, code, reason, run, retry_after_ms } = error_of("Telegram", line).unwrap()
        else {
            panic!()
        };
        assert_eq!(retry_after_ms, None);
        assert_eq!((code.as_deref(), reason.as_deref()), (Some("provider_error"), Some("profile.locked")));
        assert_eq!(run.as_deref(), Some("20261027T121457Z-messages-sync-db4f0a"));
        assert!(!message.contains("Family"), "{message}");
        let odd = r#"{"error":{"code":"Family Secrets","reason":"a b","run_id":"../x y","message":"m"}}"#;
        let SyncEvent::Failed { code, reason, run, .. } = error_of("Telegram", odd).unwrap() else { panic!() };
        assert_eq!((code, reason, run), (None, None, None));
    }

    #[test]
    fn a_rate_limit_keeps_the_wait_the_service_asked_for() {
        let line = r#"{"error":{"code":"rate_limited","message":"wait","retry":{"safe":true,"after_ms":1500000}}}"#;
        let SyncEvent::Failed { retry_after_ms, .. } = error_of("Telegram", line).unwrap() else { panic!() };
        assert_eq!(retry_after_ms, Some(1_500_000));
        let older = r#"{"error":{"code":"rate_limited","message":"wait","details":{"retry_after_ms":90000}}}"#;
        let SyncEvent::Failed { retry_after_ms, .. } = error_of("Telegram", older).unwrap() else { panic!() };
        assert_eq!(retry_after_ms, Some(90_000));
    }

    #[test]
    fn a_stop_wins_and_a_time_limit_keeps_its_code() {
        let timeout = failed("too long".into(), Some("timeout".into()), None);
        assert_eq!(finish("tg", "messages", Ok(Some(143)), "", Some(timeout.clone()), true), SyncEvent::Stopped);
        assert_eq!(finish("tg", "messages", Ok(Some(9)), "", Some(timeout.clone()), false), timeout);
        let done = finish("tg", "messages", Ok(Some(0)), r#"{"item":{"fetched":3,"items":[]}}"#, None, false);
        assert!(matches!(done, SyncEvent::Done { .. }), "{done:?}");
        assert!(matches!(finish("tg", "messages", Ok(Some(1)), "", None, false), SyncEvent::Failed { .. }));
    }

    #[test]
    fn last_sync_is_the_chosen_profiles_newest_run() {
        let runs = json!({"items": [
            {"profile": "work", "completed_at": "2026-10-27T10:00:00Z"},
            {"profile": "personal", "completed_at": "2026-10-27T09:00:00Z"}
        ]});
        let at = |v: &Value| read_last(LastShape::Runs, v, Some("personal"), true).at;
        assert_eq!(at(&runs).as_deref(), Some("2026-10-27T09:00:00Z"));
        assert_eq!(at(&json!({"items": []})), None);
        let status = json!({"item": {"last_sync": null, "pending": 4}});
        let last = read_last(LastShape::DriveStatus, &status, Some("p"), false);
        assert_eq!((last.at, last.left), (None, Some(4)));
    }

    #[test]
    fn whatsapp_is_live_while_serve_is_connected_and_else_as_fresh_as_its_last_serve() {
        let read = |item: Value| read_last(LastShape::ServerStatus, &json!({ "item": item }), Some("p"), false);
        let live = read(json!({"running": true, "connected": true, "current_at": "2026-11-19T08:00:00Z"}));
        assert!(live.live && live.known);
        let stopped = read(json!({"running": false, "current_at": "2026-11-19T08:00:00Z"}));
        assert_eq!((stopped.live, stopped.at.as_deref()), (false, Some("2026-11-19T08:00:00Z")));
        let connecting = read(json!({"running": true, "connected": false}));
        assert_eq!((connecting.live, connecting.at), (false, None));
    }

    #[test]
    fn last_sync_skips_a_one_chat_sync_when_the_app_syncs_every_chat() {
        let runs = json!({"items": [
            {"profile": "personal", "completed_at": "2026-11-01T00:15:00Z",
             "argv": ["personal", "messages", "sync", "216798584", "--json"]},
            {"profile": "personal", "completed_at": "2026-10-30T08:00:00Z",
             "argv": ["personal", "messages", "sync", "--all", "--timeout", "120m", "--record", "--json"]}
        ]});
        let at = |whole| read_last(LastShape::Runs, &runs, Some("personal"), whole).at;
        assert_eq!(at(true).as_deref(), Some("2026-10-30T08:00:00Z"));
        assert_eq!(at(false).as_deref(), Some("2026-11-01T00:15:00Z"));
    }

    #[test]
    fn the_messengers_sync_every_chat() {
        let whole_of = |id: &str| whole(source(catalog::tool(id).unwrap()).unwrap());
        assert!(whole_of("tg") && whole_of("max"));
        assert!(!whole_of("zm"));
    }

    #[cfg(unix)]
    #[test]
    fn stop_ends_a_running_sync_by_its_own_pid() {
        use std::sync::atomic::{AtomicBool, Ordering};
        let stop = AtomicBool::new(false);
        let cmd = run::command(
            std::path::Path::new("sh"),
            &["-c", "echo '5 messages so far, back to 9' >&2; sleep 30"],
            None,
        );
        let started = std::time::Instant::now();
        let mut seen = Vec::new();
        let result = run::stream_stoppable(
            cmd,
            LIMIT,
            || stop.load(Ordering::Relaxed),
            GRACE,
            drop,
            |line| {
                if let Line::Err(l) = line {
                    seen.push(stage_of(&l));
                    stop.store(true, Ordering::Relaxed);
                }
            },
        );
        assert!(started.elapsed() < Duration::from_secs(10));
        assert_eq!(finish("tg", "messages", result, "", None, true), SyncEvent::Stopped);
        assert_eq!(seen, [Some("Fetching messages")]);
    }
}
