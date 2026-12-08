//! The commands of `WireCat`'s own tools, from the installed CLI itself (docs/dev/cli-registry.md, "Official tools").
//! An official tool answers `--wcat-describe` with the `desktop` object of its own manifest. Where that object states
//! a command, the command wins over the compiled catalog's: the answer comes from the package whose code the app runs
//! anyway, so trusting it adds no trust (NEED-2912). An MCP server's port comes from the answer too when it names one
//! (NEED-2918). Texts, the data folder and what only Desktop knows (bots, sign-in screens, search fields) stay the
//! catalog's. An answer that is missing, slow, too large, for another version or of the wrong shape, or that names
//! another tool's port, leaves the catalog as it is, with a line in the log.
//!
//! Answers are kept in `<app data>/described.json` by tool, with the program they came from and its stamp, so the
//! catalog reads them at start without starting a process. After start, `refresh_all` asks each installed tool whose
//! program changed, a few at a time; an install, update or removal asks that one tool again (`refresh`).

use crate::cache::Stamp;
use crate::catalog::Tool;
use crate::community::{self, Source};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Condvar, Mutex};
use std::time::Duration;

const FILE: &str = "described.json";
const MAX_DESCRIBE: usize = 64 * 1024;
/// A cold first start of a Node.js CLI on a busy computer can take this long.
const TIMEOUT: Duration = Duration::from_secs(15);
/// Each answer is a Node.js process; all at once would slow the app's own start.
const AT_ONCE: usize = 4;
/// What the interface waits for the pass after start before it keeps the compiled commands.
const START_WAIT: Duration = Duration::from_mins(3);

/// The catalog keys that hold commands, as cli-docs' drift check compares them (`FACTS` in its
/// `scripts/official-tools.ts`). Within `sync` and `signIn` only the listed keys are commands.
const COMMANDS: [&str; 11] = [
    "profiles",
    "doctor",
    "runs",
    "setup",
    "skill",
    "mcpServer",
    "accountRemove",
    "meetings",
    "settings",
    "search",
    "storeInfo",
];
const SYNC: [&str; 4] = ["run", "last", "lastShape", "schedule"];
const SIGN_IN: [&str; 8] = ["methods", "setupFrom", "identity", "identityCheck", "appSetup", "links", "guide", "pick"];
/// Keys only a `WireCat` tool's own answer may set, and only where the catalog has one: they need Desktop's own screens
/// (a bot's token steps, a background server, the inbox page). Desktop 0.9.3 and older refuse an answer with them.
const BUILT_IN_ONLY: [&str; 3] = ["bot", "background", "mailInbox"];
/// What a sign-out removes and keeps: the answer's list wins only when it names all the catalog's, so the bare default
/// cli-base writes for every CLI never drops the words Desktop already had for a tool.
const AT_LEAST: [&str; 2] = ["accountRemove.keeps", "accountRemove.removes"];
/// The version a command needs says nothing about the installed program that describes itself; cli-base writes `0.0.0`.
const NEVER: [&str; 1] = ["accountRemove.remove.minVersion"];
/// A `WireCat` tool's own MCP port sits below the ports own tools get (8770 on, `own_tools.rs`), so the two never meet.
const OFFICIAL_PORTS: std::ops::Range<u64> = 8700..8770;
/// The keys the interface replaces on a built-in tool whose commands changed.
pub const SHOWN: [&str; 16] = [
    "profiles",
    "doctor",
    "runs",
    "setup",
    "skill",
    "mcpServer",
    "accountRemove",
    "meetings",
    "sync",
    "signIn",
    "settings",
    "search",
    "storeInfo",
    "bot",
    "background",
    "mailInbox",
];

/// One tool's last answer and the program that gave it; `desktop` is `None` when it gave none that could be read, so
/// the same program is not asked again.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
struct Kept {
    program: PathBuf,
    stamp: Stamp,
    version: Option<String>,
    desktop: Option<Value>,
}

type Answers = BTreeMap<String, Kept>;

/// One read-change-write of the file at a time.
static FILE_LOCK: Mutex<()> = Mutex::new(());

/// The start pass: `Some(changed)` once it ended.
static START: (Mutex<Option<bool>>, Condvar) = (Mutex::new(None), Condvar::new());

/// Official tools that install their own program: not a part of another package, not a helper.
pub fn describable(tool: &Tool) -> bool {
    tool.source == Source::Official && tool.part_of.is_none() && !tool.helper && tool.package.starts_with("@wirecat/")
}

fn describable_entry(entry: &Value) -> bool {
    entry["partOf"].is_null()
        && entry["helper"] != true
        && entry["package"].as_str().is_some_and(|p| p.starts_with("@wirecat/"))
}

/// The catalog gates a method's read-only words on the tool's version, so a tool's own answer that names the method
/// without them keeps the catalog's: the sign-in's "Allow changes" switch would vanish on every installed copy otherwise.
fn with_read_only(catalog: &Value, mut said: Value) -> Value {
    for method in said.as_array_mut().into_iter().flatten() {
        if !method["readOnly"].is_null() {
            continue;
        }
        let same = catalog.as_array().into_iter().flatten().find(|m| m["id"] == method["id"]);
        if let (Some(known), Some(map)) = (same, method.as_object_mut()) {
            for key in ["readOnly", "readOnlyMinVersion"] {
                if !known[key].is_null() {
                    map.insert(key.into(), known[key].clone());
                }
            }
        }
    }
    said
}

/// `entry` with the commands `desktop` states, and the paths that changed. Like the drift check, a `null` or missing
/// key says nothing, an object is merged key by key and a word list replaces the catalog's whole.
pub fn overlay(entry: &Value, desktop: &Value) -> Result<(Value, Vec<String>), String> {
    let checked = without_built_in_only(desktop);
    crate::own_tools::desktop_entry(&checked).map_err(|(key, why)| format!("{key}: {why}"))?;
    if let Some(key) = community::FORBIDDEN.iter().find(|k| !checked[**k].is_null()) {
        return Err(format!("{key}: only the compiled catalog sets it."));
    }
    // Only the folder must match: the variable prefix moved to `WC` (cli-base WC-CMD-35), and a copy from before the
    // move answers with its old prefix. The catalog's storage stays either way.
    if desktop["storage"]["app"] != entry["storage"]["app"] {
        return Err("storage: it names another data folder than the catalog.".into());
    }
    let mut out = entry.clone();
    let mut changed = Vec::new();
    let port = &desktop["mcpServer"]["port"];
    if !port.is_null() && !port.as_u64().is_some_and(|p| OFFICIAL_PORTS.contains(&p)) {
        let (first, end) = (OFFICIAL_PORTS.start, OFFICIAL_PORTS.end);
        return Err(format!("mcpServer.port: a WireCat tool's port is from {first} to {}.", end - 1));
    }
    for key in COMMANDS {
        // A server needs a port: the manifest's, else the catalog's. Without either it stays off.
        if key == "mcpServer" && entry["mcpServer"].is_null() {
            if !port.is_null() {
                out["mcpServer"] = desktop["mcpServer"].clone();
                changed.push(key.to_string());
            }
            continue;
        }
        merge(&mut out[key], &desktop[key], key, &mut changed);
    }
    for key in BUILT_IN_ONLY.into_iter().filter(|k| !entry[*k].is_null()) {
        merge(&mut out[key], &desktop[key], key, &mut changed);
    }
    if !desktop["sync"].is_null() && !entry["sync"].is_null() {
        let mut said = pick(&desktop["sync"], &SYNC);
        // A shape belongs to the command it reads.
        if said["last"].is_null() {
            said.as_object_mut().map(|m| m.remove("lastShape"));
        }
        merge(&mut out["sync"], &said, "sync", &mut changed);
    }
    if !desktop["signIn"].is_null() && !entry["signIn"].is_null() {
        let mut said = pick(&desktop["signIn"], &SIGN_IN);
        // Every rule reads the methods as written first. With none of them understood, the answer says nothing about
        // them and the catalog's stay.
        if let Some(methods) = said.get("methods") {
            community::words(&json!({ "signIn": { "methods": methods } })).map_err(|p| p.to_string())?;
            for method in methods.as_array().into_iter().flatten() {
                community::method_flags(method["id"].as_str().unwrap_or_default(), method)
                    .map_err(|p| p.to_string())?;
            }
            let understood = community::understood_methods(entry["id"].as_str().unwrap_or_default(), methods);
            said["methods"] = with_read_only(&entry["signIn"]["methods"], understood);
        }
        merge(&mut out["signIn"], &said, "signIn", &mut changed);
    }
    if changed.is_empty() {
        return Ok((out, changed));
    }
    let mut commands = shown(&out);
    // A search field's example is a query the person may pick, passed after `--` like one they typed, not a command.
    commands["search"].as_object_mut().map(|m| m.remove("fields"));
    community::words(&commands).map_err(|p| p.to_string())?;
    for method in out["signIn"]["methods"].as_array().into_iter().flatten() {
        let id = method["id"].as_str().unwrap_or_default();
        community::method_flags(id, method).map_err(|p| p.to_string())?;
        // `method_flags` lets a newer kind through for the filter that follows it; a kept method runs only as one read.
        if !method["kind"].is_null() && method["kind"] != "device" {
            return Err(format!(
                "signIn.methods: the sign-in {} is of a kind this app does not run.",
                community::for_log(id)
            ));
        }
    }
    for (key, link) in [
        ("signIn.guide", &out["signIn"]["guide"]),
        ("bot.create", &out["bot"]["create"]),
        ("bot.docs", &out["bot"]["docs"]),
    ] {
        if !link.is_null() && !link.as_str().is_some_and(|l| l.starts_with("https://")) {
            return Err(format!("{key}: a link must be https."));
        }
    }
    let host = |h: &Value| {
        h.as_str().is_some_and(|h| {
            h.split('.').count() > 1
                && h.split('.').all(|l| {
                    !l.is_empty() && l.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
                })
        })
    };
    if !out["signIn"]["links"].as_array().is_none_or(|l| l.iter().all(host)) {
        return Err("signIn.links: each is a lower-case domain name.".into());
    }
    community::account_remove(&out["accountRemove"]).map_err(|p| p.to_string())?;
    serde_json::from_value::<Tool>(out.clone()).map_err(|e| format!("not a catalog entry: {e}"))?;
    Ok((out, changed))
}

/// `desktop` without the keys only a built-in tool's own answer may set, which the own-tool rules do not read.
pub fn without_built_in_only(desktop: &Value) -> Value {
    let mut out = desktop.clone();
    for key in BUILT_IN_ONLY {
        out.as_object_mut().map(|m| m.remove(key));
    }
    out
}

fn names_all(said: &Value, into: &Value) -> bool {
    into.as_array().is_none_or(|had| had.iter().all(|w| said.as_array().is_some_and(|s| s.contains(w))))
}

fn pick(v: &Value, keys: &[&str]) -> Value {
    Value::Object(keys.iter().filter_map(|k| v.get(*k).map(|x| ((*k).to_string(), x.clone()))).collect())
}

fn merge(into: &mut Value, said: &Value, path: &str, changed: &mut Vec<String>) {
    if said.is_null() || NEVER.contains(&path) || (AT_LEAST.contains(&path) && !names_all(said, into)) {
        return;
    }
    if let Some(map) = said.as_object()
        && into.is_object()
    {
        for (key, value) in map {
            merge(&mut into[key], value, &format!("{path}.{key}"), changed);
        }
        return;
    }
    if into != said {
        changed.push(path.to_string());
        *into = said.clone();
    }
}

/// The interface's copy of a changed tool: its id and the whole of each key that holds commands.
fn shown(entry: &Value) -> Value {
    pick(entry, &SHOWN)
}

fn file() -> Option<PathBuf> {
    // A unit test must not read the owner's answers; own_tool_e2e moves the app data first and says so.
    #[cfg(test)]
    std::env::var_os(community::TEST_APP_DATA)?;
    crate::node::app_data().map(|d| d.join(FILE))
}

fn read(file: &Path) -> Answers {
    std::fs::read(file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

/// Written beside the file and renamed, so a crash never leaves half a file.
fn write(file: &Path, answers: &Answers) {
    let text = serde_json::to_vec_pretty(answers).unwrap_or_default();
    let next = file.with_extension("json.next");
    let saved = file.parent().map_or(Ok(()), std::fs::create_dir_all).and_then(|()| std::fs::write(&next, text));
    if let Err(e) = saved.and_then(|()| std::fs::rename(&next, file)) {
        tracing::warn!(file = FILE, error = %e, "could not keep the tools' own descriptions");
    }
}

/// The compiled entries with each kept answer whose program is unchanged; returns the interface's copy of each
/// changed tool. Reads one file and stats each program: no process starts.
pub fn apply_kept(tools: &mut [Value]) -> Vec<Value> {
    let Some(file) = file() else { return Vec::new() };
    apply(tools, &read(&file))
}

fn apply(tools: &mut [Value], answers: &Answers) -> Vec<Value> {
    let mut shown_tools = Vec::new();
    for at in 0..tools.len() {
        if !describable_entry(&tools[at]) {
            continue;
        }
        let id = tools[at]["id"].as_str().unwrap_or_default().to_string();
        let Some(out) = current(answers, &id).and_then(|desktop| applied(&id, &tools[at], desktop)) else { continue };
        if let Some(other) = port_holder(tools, at, &out["mcpServer"]["port"]) {
            let why = "the tool's own description names another tool's port; the catalog's commands stay";
            tracing::warn!(tool = %id, other = %other, "{why}");
            continue;
        }
        shown_tools.push(json!({ "id": id, "described": shown(&out) }));
        tools[at] = out;
    }
    shown_tools
}

/// The other entry whose MCP server already has `port`: two servers on one port would collide.
fn port_holder(tools: &[Value], at: usize, port: &Value) -> Option<String> {
    if port.is_null() {
        return None;
    }
    tools
        .iter()
        .enumerate()
        .find(|(i, t)| *i != at && t["mcpServer"]["port"] == *port)
        .map(|(_, t)| t["id"].as_str().unwrap_or_default().to_string())
}

/// A tool new to this app from the signed list: its entry with its own answer, when it gave one.
pub fn apply_listed(entry: Value) -> Value {
    let Some(file) = file() else { return entry };
    let id = entry["id"].as_str().unwrap_or_default().to_string();
    let answers = read(&file);
    current(&answers, &id).and_then(|desktop| applied(&id, &entry, desktop)).unwrap_or(entry)
}

fn current<'a>(answers: &'a Answers, id: &str) -> Option<&'a Value> {
    let kept = answers.get(id)?;
    let unchanged = Stamp::of(&kept.program).is_some_and(|now| now == kept.stamp);
    kept.desktop.as_ref().filter(|_| unchanged)
}

fn applied(id: &str, entry: &Value, desktop: &Value) -> Option<Value> {
    match overlay(entry, desktop) {
        Ok((out, changed)) if !changed.is_empty() => {
            tracing::info!(tool = id, changed = %changed.join(", "), "commands from the tool's own description");
            Some(out)
        }
        Ok(_) => None,
        Err(why) => {
            tracing::warn!(tool = id, why = %why, "the tool's own description was refused; the catalog's commands stay");
            None
        }
    }
}

/// The `desktop` object of a `--wcat-describe` answer, when it is one the app reads and for the installed version.
fn answer(stdout: &str, code: Option<i32>, installed: Option<&str>) -> Result<Value, String> {
    if code != Some(0) {
        return Err(format!("it exited with {code:?}"));
    }
    if stdout.len() > MAX_DESCRIBE {
        return Err(format!("the answer is larger than {} KB", MAX_DESCRIBE / 1024));
    }
    let v: Value = serde_json::from_str(stdout).map_err(|_| "the answer is not JSON".to_string())?;
    if v["wcat_describe"] != 2 {
        return Err("the answer is not format 2".into());
    }
    let said = v["version"].as_str();
    if let Some(installed) = installed
        && said != Some(installed)
    {
        return Err(format!("the answer is for version {said:?}, the program is {installed}"));
    }
    match &v["desktop"] {
        d @ Value::Object(_) => Ok(d.clone()),
        _ => Err("the answer has no desktop object".into()),
    }
}

fn ask(program: &Path, installed: Option<&str>) -> Result<Value, String> {
    let path = crate::paths::search_path();
    let out = crate::run::run_capped(program, &["--wcat-describe"], Some(&path), TIMEOUT, MAX_DESCRIBE)
        .map_err(|e| e.to_string())?;
    answer(&out.stdout, out.code, installed)
}

/// Asks the tool again when its program changed since the kept answer; whether what the catalog reads changed.
pub fn refresh(tool: &Tool) -> bool {
    let Some(file) = file().filter(|_| describable(tool)) else { return false };
    let Some(program) = crate::tools::program(&tool.bin) else {
        let _lock = FILE_LOCK.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        let mut answers = read(&file);
        let Some(kept) = answers.remove(&tool.id) else { return false };
        write(&file, &answers);
        return kept.desktop.is_some();
    };
    let Some(stamp) = Stamp::of(&program) else { return false };
    let known = read(&file).remove(&tool.id);
    if known.as_ref().is_some_and(|k| k.program == program && k.stamp == stamp) {
        return false;
    }
    let version = crate::tools::version_of(&program);
    let desktop = ask(&program, version.as_deref())
        .inspect_err(|why| {
            tracing::warn!(tool = %tool.id, why = %why, "no description from the tool; the catalog's commands stay");
        })
        .ok();
    let changed = known.and_then(|k| k.desktop) != desktop;
    let _lock = FILE_LOCK.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let mut answers = read(&file);
    answers.insert(tool.id.clone(), Kept { program, stamp, version, desktop });
    write(&file, &answers);
    changed
}

/// The pass after start: every installed official tool, a few at a time, then one reload when anything changed.
pub fn refresh_all() {
    let tools: Vec<&'static Tool> = crate::catalog::catalog().tools.iter().filter(|t| describable(t)).collect();
    let queue = Mutex::new(tools.into_iter());
    let changed = std::sync::atomic::AtomicBool::new(false);
    std::thread::scope(|s| {
        for _ in 0..AT_ONCE {
            s.spawn(|| {
                loop {
                    let next = queue.lock().unwrap_or_else(std::sync::PoisonError::into_inner).next();
                    let Some(tool) = next else { break };
                    if refresh(tool) {
                        changed.store(true, std::sync::atomic::Ordering::Relaxed);
                    }
                }
            });
        }
    });
    let changed = changed.into_inner();
    if changed {
        crate::catalog::reload();
    }
    let (done, ended) = &START;
    *done.lock().unwrap_or_else(std::sync::PoisonError::into_inner) = Some(changed);
    ended.notify_all();
}

/// Whether the pass after start changed the catalog; `false` when it has not ended within a few minutes.
pub fn wait_start() -> bool {
    let (done, ended) = &START;
    let guard = done.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let (guard, _) =
        ended.wait_timeout_while(guard, START_WAIT, |d| d.is_none()).unwrap_or_else(std::sync::PoisonError::into_inner);
    guard.unwrap_or(false)
}

/// After an install, update or removal: the tool's answer for the program now there, and the catalog read again.
pub fn after_change(tool: &Tool) {
    if refresh(tool) {
        crate::catalog::reload();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FIXTURE: &str = include_str!("../tests/fixtures/official-describe.json");

    fn described() -> BTreeMap<String, Value> {
        serde_json::from_str(FIXTURE).unwrap()
    }

    fn compiled() -> Value {
        serde_json::from_str(include_str!("../../catalog/tools.json")).unwrap()
    }

    fn entry(id: &str) -> Value {
        compiled()["tools"].as_array().unwrap().iter().find(|t| t["id"] == id).unwrap().clone()
    }

    fn desktop(id: &str) -> Value {
        described()[id]["desktop"].clone()
    }

    /// Every official CLI's manifest as cli-docs read it from npm on 2026-11-24 (cli-docs b0d04c2e), slack-cli
    /// 0.3.0's, read on 2026-11-25 (its `signIn.setupFrom` replaces the catalog's, and its `account list` the
    /// catalog's `session list`), tg 0.137.0's and wa 0.48.0's, read on 2026-11-26, max 0.123.0's, read on
    /// 2026-11-27, and files-cli's from its main (1475308, the coming 0.1.0), read on 2026-11-28. The changes are the
    /// command differences cli-docs `registry/drift-allow.json` lists (drive's `sync.lastShape` goes with its
    /// `sync.last`), except the MCP servers the catalog gives no port and what a sign-out keeps or removes, which stay
    /// Desktop's words.
    #[test]
    fn each_official_cli_overlays_cleanly_and_changes_only_its_commands() {
        let mut all = BTreeMap::new();
        for id in described().keys() {
            let (_, changed) = overlay(&entry(id), &desktop(id)).unwrap_or_else(|e| panic!("{id}: {e}"));
            if !changed.is_empty() {
                all.insert(id.clone(), changed.join(" "));
            }
        }
        let expected: BTreeMap<String, String> = [
            ("attio", "accountRemove.remove"),
            ("drive", "doctor mcpServer.config sync.last sync.lastShape"),
            ("email", "doctor"),
            ("gcal", "doctor"),
            ("memo", "skill.install skill.show"),
            ("slk", "profiles.args signIn.setupFrom"),
            ("zm", "doctor setup sync.run"),
        ]
        .into_iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();
        assert_eq!(all, expected);
    }

    #[test]
    fn a_tools_methods_without_read_only_words_keep_the_catalogs_and_its_own_win() {
        let mut d = desktop("gcal");
        d["signIn"]["methods"] = json!([{"id": "browser", "label": "Browser",
            "words": ["{profile}", "session", "start", "--json", "--no-browser"], "clientFile": "--client-file"}]);
        let (out, _) = overlay(&entry("gcal"), &d).unwrap();
        let method = &out["signIn"]["methods"][0];
        assert_eq!(method["words"][4], "--no-browser", "the tool's words still win");
        assert_eq!(method["readOnly"], entry("gcal")["signIn"]["methods"][0]["readOnly"]);
        assert_eq!(method["readOnlyMinVersion"], entry("gcal")["signIn"]["methods"][0]["readOnlyMinVersion"]);
        d["signIn"]["methods"][0]["readOnly"] = json!(["--access", "readonly"]);
        let (out, _) = overlay(&entry("gcal"), &d).unwrap();
        assert_eq!(out["signIn"]["methods"][0]["readOnly"][1], "readonly");
    }

    #[test]
    fn texts_ports_storage_and_desktops_own_keys_stay_the_catalogs() {
        let (out, _) = overlay(&entry("drive"), &desktop("drive")).unwrap();
        let before = entry("drive");
        for key in ["tagline", "name", "summary", "storage", "search", "folderPicker"] {
            assert_eq!(out[key], before[key], "{key}");
        }
        assert_eq!(out["mcpServer"]["port"], before["mcpServer"]["port"]);
        assert_eq!(out["signIn"]["gives"], before["signIn"]["gives"]);
        assert_eq!(out["signIn"]["methods"], before["signIn"]["methods"]);
        assert_eq!(out["sync"]["what"], before["sync"]["what"]);
        assert_eq!(out["accountRemove"]["keeps"], before["accountRemove"]["keeps"]);
        assert_eq!(out["sync"]["lastShape"], "runs");
        assert_eq!(out["doctor"], json!(["{profile}", "doctor", "--record", "--json"]));
    }

    #[test]
    fn a_null_key_says_nothing_and_the_messengers_keep_their_sync() {
        for id in ["tg", "max", "wa"] {
            assert!(desktop(id)["sync"].is_null());
            let (out, _) = overlay(&entry(id), &desktop(id)).unwrap();
            assert_eq!(out["sync"], entry(id)["sync"], "{id}");
            assert_eq!(out["bot"], entry(id)["bot"], "{id}");
        }
        let mut d = desktop("drive");
        d["doctor"] = json!(["{profile}", "status", "--record", "--json"]);
        d["setup"] = Value::Null;
        let (out, _) = overlay(&entry("drive"), &d).unwrap();
        assert_eq!(out["setup"], entry("drive")["setup"]);
    }

    #[test]
    fn a_server_with_no_port_anywhere_stays_off_and_one_its_manifest_names_a_port_for_runs() {
        for id in ["gcal", "email", "zm"] {
            assert!(desktop(id)["mcpServer"].is_object());
            let (out, _) = overlay(&entry(id), &desktop(id)).unwrap();
            assert!(out["mcpServer"].is_null(), "{id}");
        }
        let mut d = desktop("gcal");
        d["mcpServer"]["port"] = json!(8754);
        let (out, changed) = overlay(&entry("gcal"), &d).unwrap();
        assert_eq!(out["mcpServer"], d["mcpServer"]);
        assert!(changed.iter().any(|c| c == "mcpServer"), "{changed:?}");
        let tool: Tool = serde_json::from_value(out).unwrap();
        assert_eq!(tool.mcp_server.and_then(|m| m.port), Some(8754));

        for outside in [json!(8770), json!(80), json!("8754")] {
            d["mcpServer"]["port"] = outside;
            assert!(overlay(&entry("gcal"), &d).unwrap_err().starts_with("mcpServer.port"));
        }
    }

    #[test]
    fn the_sign_in_checks_settings_search_and_store_info_come_from_the_answer() {
        let mut d = desktop("bitrix");
        d["signIn"]["identity"] = json!(["{profile}", "session", "status", "--check", "--no-record", "--json"]);
        d["signIn"]["links"] = json!(["bitrix24.ru", "bitrix24.com"]);
        d["signIn"]["guide"] = json!("https://wirecat.dev/en/docs/b24");
        d["settings"] = entry("tg")["settings"].clone();
        d["storeInfo"] = json!(["store", "info", "--no-record", "--json"]);
        d["search"] = entry("tg")["search"].clone();
        let (out, changed) = overlay(&entry("bitrix"), &d).unwrap();
        for key in ["signIn.identity", "signIn.links", "signIn.guide", "settings", "storeInfo", "search"] {
            assert!(changed.iter().any(|c| c.starts_with(key)), "{key}: {changed:?}");
        }
        assert_eq!(out["signIn"]["identity"], d["signIn"]["identity"]);
        assert_eq!(out["search"]["fields"], d["search"]["fields"], "an example with quotes is not a command word");

        let refused = |change: &dyn Fn(&mut Value)| {
            let mut d = desktop("bitrix");
            change(&mut d);
            overlay(&entry("bitrix"), &d).unwrap_err()
        };
        assert!(refused(&|d| d["signIn"]["guide"] = json!("http://example.com")).starts_with("signIn.guide"));
        assert!(refused(&|d| d["signIn"]["links"] = json!(["Example.com/x"])).starts_with("signIn.links"));
        assert!(refused(&|d| d["signIn"]["appSetup"] = json!(["app", "$(id)"])).contains("not allowed"));
        let method = |key: &str, value: &str| {
            let mut m = json!({ "id": "app", "label": "App", "words": ["{profile}", "session", "start", "--json"] });
            m[key] = json!(value);
            json!([m])
        };
        assert!(refused(&|d| d["signIn"]["methods"] = method("owner", "--org")).contains("the flag --owner"));
        assert!(refused(&|d| d["signIn"]["methods"] = method("kind", "Browser!")).contains("plain lower-case name"));
        let shell = json!([{ "id": "app", "label": "App", "words": ["{profile}", "a;rm"], "kind": "passkey" }]);
        assert!(refused(&|d| d["signIn"]["methods"] = shell.clone()).contains("not allowed"), "even left out");

        let mut d = desktop("bitrix");
        d["signIn"]["methods"] = method("kind", "passkey");
        let (out, _) = overlay(&entry("bitrix"), &d).unwrap();
        assert_eq!(out["signIn"]["methods"], entry("bitrix")["signIn"]["methods"], "only newer methods: the catalog's");
        let mut known = method("kind", "device")[0].clone();
        known["id"] = json!("device");
        d["signIn"]["methods"] = json!([method("kind", "passkey")[0], method("rpId", "--rp-id")[0], known]);
        let (out, changed) = overlay(&entry("bitrix"), &d).unwrap();
        assert_eq!(out["signIn"]["methods"], json!([known]), "{changed:?}");
    }

    #[test]
    fn a_bot_a_background_server_and_the_inbox_only_where_the_catalog_has_one() {
        let mut d = desktop("tg");
        d["bot"] = entry("tg")["bot"].clone();
        d["bot"]["docs"] = json!("https://wirecat.dev/en/docs/tg/bot");
        d["background"] = entry("tg")["background"].clone();
        d["background"]["stop"] = json!(["{profile}", "server", "stop", "--force", "--json"]);
        let (out, changed) = overlay(&entry("tg"), &d).unwrap();
        assert!(changed.iter().any(|c| c == "bot.docs") && changed.iter().any(|c| c == "background.stop"));
        assert_eq!(out["bot"]["listMinVersion"], entry("tg")["bot"]["listMinVersion"], "merged key by key");

        let mut gcal = desktop("gcal");
        gcal["bot"] = d["bot"].clone();
        gcal["mailInbox"] = entry("email")["mailInbox"].clone();
        let (out, _) = overlay(&entry("gcal"), &gcal).unwrap();
        assert!(out["bot"].is_null() && out["mailInbox"].is_null(), "no screens for them");

        d["bot"]["create"] = json!("javascript:alert(1)");
        assert!(overlay(&entry("tg"), &d).unwrap_err().starts_with("bot.create"));
        assert!(without_built_in_only(&d).get("bot").is_none());
    }

    #[test]
    fn a_sign_out_list_wins_only_when_it_names_all_the_catalogs() {
        let mut d = desktop("tg");
        d["accountRemove"]["removes"] = json!(["signIn"]);
        let (out, _) = overlay(&entry("tg"), &d).unwrap();
        assert_eq!(out["accountRemove"]["removes"], entry("tg")["accountRemove"]["removes"], "the bare default");
        let mut more = entry("tg")["accountRemove"]["removes"].as_array().unwrap().clone();
        more.push(json!("deviceKeys"));
        d["accountRemove"]["removes"] = json!(more);
        let (out, changed) = overlay(&entry("tg"), &d).unwrap();
        assert_eq!(out["accountRemove"]["removes"], json!(more));
        assert!(changed.iter().any(|c| c == "accountRemove.removes"));
    }

    #[test]
    fn a_sync_timer_the_manifest_names_replaces_the_catalogs() {
        let mut d = desktop("email");
        d["sync"]["schedule"] = json!({ "every": "15m", "choices": ["15m", "1h"], "args": ["sync", "--quick"] });
        let (out, changed) = overlay(&entry("email"), &d).unwrap();
        assert_eq!(out["sync"]["schedule"], d["sync"]["schedule"]);
        assert!(changed.iter().any(|c| c == "sync.schedule.args"), "{changed:?}");
        let tool: Tool = serde_json::from_value(out).unwrap();
        assert_eq!(tool.sync.and_then(|s| s.schedule).map(|s| s.args), Some(vec!["sync".into(), "--quick".into()]));
    }

    #[test]
    fn a_port_another_tool_has_leaves_the_catalogs_commands() {
        let dir = temp_dir("port");
        let program = dir.join("wcat-gcal");
        std::fs::write(&program, "one").unwrap();
        let kept = |port: u64| -> Answers {
            let mut d = desktop("gcal");
            d["mcpServer"]["port"] = json!(port);
            let stamp = Stamp::of(&program).unwrap();
            [("gcal".to_string(), Kept { program: program.clone(), stamp, version: None, desktop: Some(d) })].into()
        };
        let tg = entry("tg")["mcpServer"]["port"].as_u64().unwrap();
        let mut catalog = compiled();
        assert_eq!(apply(catalog["tools"].as_array_mut().unwrap(), &kept(tg)), Vec::<Value>::new());
        assert_eq!(catalog, compiled());

        let shown = apply(catalog["tools"].as_array_mut().unwrap(), &kept(8754));
        assert_eq!(shown[0]["described"]["mcpServer"]["port"], 8754);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn refuses_another_folder_a_shell_word_a_forbidden_key_and_a_bad_shape() {
        let refused = |change: &dyn Fn(&mut Value)| {
            let mut d = desktop("notion");
            change(&mut d);
            overlay(&entry("notion"), &d).unwrap_err()
        };
        assert!(refused(&|d| d["storage"]["app"] = json!("cli-memo")).starts_with("storage"));
        let mut old_prefix = desktop("notion");
        old_prefix["storage"]["env"] = json!("NOTION");
        assert_eq!(overlay(&entry("notion"), &old_prefix).unwrap().0["storage"], entry("notion")["storage"]);
        assert!(refused(&|d| d["doctor"] = json!(["doctor", "; rm -rf ~"])).contains("not allowed"));
        assert!(refused(&|d| d["crm"] = json!({ "set": ["crm"] })).starts_with("crm"));
        let mut newer = desktop("notion");
        newer["unknown"] = json!(1);
        assert!(overlay(&entry("notion"), &newer).unwrap().0.get("unknown").is_none(), "a newer answer's key");
        refused(&|d| d["doctor"] = json!({ "args": ["doctor"] }));
        assert!(refused(&|d| d["accountRemove"]["remove"]["confirm"] = json!("--dry-run")).contains("remove.confirm"));
    }

    #[test]
    fn an_answer_is_read_only_for_the_installed_version_and_in_its_limits() {
        let said = |version: &str| json!({ "wcat_describe": 2, "version": version, "desktop": desktop("tg") });
        let ok = said("0.133.0").to_string();
        assert!(answer(&ok, Some(0), Some("0.133.0")).is_ok());
        assert!(answer(&ok, Some(0), None).is_ok());
        assert!(answer(&ok, Some(0), Some("0.134.0")).unwrap_err().contains("0.134.0"));
        assert!(answer(&ok, Some(1), Some("0.133.0")).is_err());
        assert!(answer("unknown option '--wcat-describe'", Some(0), None).is_err());
        assert!(answer(&json!({ "wcat_describe": 3, "desktop": {} }).to_string(), Some(0), None).is_err());
        assert!(answer(&" ".repeat(MAX_DESCRIBE + 1), Some(0), None).unwrap_err().contains("KB"));
    }

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("wirecat-described-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn a_kept_answer_applies_only_while_its_program_is_unchanged_and_the_catalog_parses() {
        let dir = temp_dir("kept");
        let program = dir.join("wcat-zm");
        std::fs::write(&program, "one").unwrap();
        let kept = |desktop: Value| Kept {
            program: program.clone(),
            stamp: Stamp::of(&program).unwrap(),
            version: Some("0.80.0".into()),
            desktop: Some(desktop),
        };
        let answers: Answers = [("zm".to_string(), kept(desktop("zm")))].into();
        let mut catalog = compiled();
        let tools = catalog["tools"].as_array_mut().unwrap();
        let shown = apply(tools, &answers);
        assert_eq!(shown.len(), 1);
        assert_eq!(shown[0]["described"]["doctor"], json!(["doctor", "--record", "--json"]));
        let parsed: crate::catalog::Catalog = serde_json::from_value(catalog).unwrap();
        let zm = parsed.tools.iter().find(|t| t.id == "zm").unwrap();
        assert_eq!(zm.doctor, ["doctor", "--record", "--json"]);

        std::fs::write(&program, "a newer version").unwrap();
        let mut catalog = compiled();
        assert_eq!(apply(catalog["tools"].as_array_mut().unwrap(), &answers), Vec::<Value>::new());

        std::fs::write(&program, "one").unwrap();
        let mut bad = desktop("zm");
        bad["storage"]["app"] = json!("cli-memo");
        let answers: Answers = [("zm".to_string(), kept(bad))].into();
        let mut catalog = compiled();
        assert_eq!(apply(catalog["tools"].as_array_mut().unwrap(), &answers), Vec::<Value>::new());
        assert_eq!(catalog, compiled());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_helper_and_parts_are_never_asked() {
        let c = compiled();
        let asked: Vec<&str> = c["tools"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|e| describable_entry(e))
            .filter_map(|e| e["id"].as_str())
            .collect();
        assert!(!asked.contains(&"funnel"));
        let described = described();
        let ids: Vec<&str> = described.keys().map(String::as_str).collect();
        let mut asked = asked;
        asked.sort_unstable();
        assert_eq!(asked, ids);
    }

    #[test]
    fn the_file_round_trips() {
        let dir = temp_dir("file");
        let file = dir.join(FILE);
        let program = dir.join("tg");
        std::fs::write(&program, "x").unwrap();
        let answers: Answers = [(
            "tg".to_string(),
            Kept { program: program.clone(), stamp: Stamp::of(&program).unwrap(), version: None, desktop: None },
        )]
        .into();
        write(&file, &answers);
        assert_eq!(read(&file), answers);
        assert!(read(&dir.join("missing.json")).is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
