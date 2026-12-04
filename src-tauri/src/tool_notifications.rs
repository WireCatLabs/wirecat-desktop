//! The tools' notifications (cli-core's `notifications`, store version 89), not the app's own news in
//! `notifications.rs`: what a tool told the owner, such as an expired sign-in or a failed sync, and the rules that
//! decide it. wcat's own `notifications …` commands; the app writes nothing itself. Answers go to the interface as wcat
//! printed them, and a refusal as wcat's own message. Every change is the owner's click, so it passes `--from-app`;
//! the reads and `rules test` take no such flag and would refuse it.

use crate::catalog::Tool;
use crate::skills::{body, call, call_with_input, failure};
use crate::tools;
use serde::Serialize;
use serde_json::Value;
use std::time::Duration;
use tauri::ipc::Channel;

const READ: Duration = Duration::from_secs(30);
const MAX_LIMIT: u32 = 200;
const MAX_IDS: usize = 200;
const MAX_CURSOR: usize = 18;
const MAX_RULE_BYTES: usize = 100_000;
/// The command whose listing in `commands --json` opens the bell.
const COMMAND: &[&str] = &["notifications", "list"];
/// The first wcat with `notifications` whose owner commands take `--from-app`; an older one would refuse every mark
/// read and every rule change.
pub const NEED: &str = "3.10.22";

#[derive(Serialize, Debug, PartialEq)]
// `rename_all` renames only the variants; the fields need `rename_all_fields` to reach the interface as camelCase.
#[serde(rename_all = "camelCase", rename_all_fields = "camelCase", tag = "state")]
pub enum Unread {
    /// The installed wcat does not list `notifications list`, or is older than `NEED`.
    Old { version: Option<String>, need: String },
    /// `notifications list read:false`, newest first.
    Ready { items: Value, has_more: bool },
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    pub items: Value,
    /// wcat's `page.next_cursor`; absent on the last page.
    pub next_cursor: Option<String>,
}

fn memo() -> Result<&'static Tool, String> {
    crate::catalog::tool("memo")
}

fn args(parts: &[&str]) -> Vec<String> {
    parts.iter().map(|s| (*s).to_string()).chain(std::iter::once("--json".to_string())).collect()
}

/// A change the owner made in the window.
fn owner(parts: &[&str]) -> Vec<String> {
    parts.iter().chain(&["--from-app", "--json"]).map(|s| (*s).to_string()).collect()
}

fn answer(args: &[String]) -> Result<Value, String> {
    let (out, json) = call(memo()?, args, READ)?;
    match json {
        Some(v) if out.code == Some(0) && v.get("error").is_none() => Ok(v),
        j => Err(failure(&out, j.as_ref())),
    }
}

fn fed(args: &[String], input: &str) -> Result<Value, String> {
    let (out, json) = call_with_input(memo()?, args, input, READ)?;
    match json {
        Some(v) if out.code == Some(0) && v.get("error").is_none() => Ok(v),
        j => Err(failure(&out, j.as_ref())),
    }
}

fn item(v: &Value) -> Value {
    body(v).clone()
}

fn items(v: &Value) -> Value {
    v.get("items").cloned().unwrap_or_else(|| Value::Array(vec![]))
}

/// cli-core's rule names: up to 64 small letters, digits and dashes, starting with a letter or digit.
fn rule(name: &str) -> Result<&str, String> {
    let ok = !name.is_empty()
        && name.len() <= 64
        && name.starts_with(|c: char| c.is_ascii_lowercase() || c.is_ascii_digit())
        && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
    if ok { Ok(name) } else { Err("Name the rule with small letters, digits and dashes, such as tg-errors.".into()) }
}

fn cursor(c: &str) -> Result<&str, String> {
    if !c.is_empty() && c.len() <= MAX_CURSOR && c.bytes().all(|b| b.is_ascii_digit()) {
        Ok(c)
    } else {
        Err(format!("not a page position: {c}"))
    }
}

fn rule_body(body: &Value) -> Result<String, String> {
    if !body.is_object() {
        return Err("A rule is a JSON object.".into());
    }
    let text = serde_json::to_string(body).map_err(|e| e.to_string())?;
    if text.len() > MAX_RULE_BYTES {
        return Err("The rule is too long.".into());
    }
    Ok(text)
}

fn status_of(enabled: bool) -> &'static str {
    if enabled { "enabled" } else { "disabled" }
}

fn unread_args(limit: u32) -> Vec<String> {
    let limit = limit.clamp(1, MAX_LIMIT).to_string();
    args(&["notifications", "list", "read:false", "--limit", &limit])
}

fn list_args(after: Option<&str>, limit: u32) -> Result<Vec<String>, String> {
    let limit = limit.clamp(1, MAX_LIMIT).to_string();
    let mut a = vec!["notifications", "list", "--limit", &limit];
    if let Some(c) = after {
        a.extend(["--cursor", cursor(c)?]);
    }
    Ok(args(&a))
}

/// `None` marks every notification read; otherwise the ids the owner chose, at least one.
fn mark_args(ids: Option<&[u64]>) -> Result<Vec<String>, String> {
    let words: Vec<String> = match ids {
        None => vec!["all".into()],
        Some([]) => return Err("Choose a notification to mark read.".into()),
        Some(list) if list.len() > MAX_IDS => return Err("Too many notifications at once.".into()),
        Some(list) => list.iter().map(u64::to_string).collect(),
    };
    let mut a = vec!["notifications", "mark-read"];
    a.extend(words.iter().map(String::as_str));
    Ok(owner(&a))
}

fn save_args(name: &str, new: bool, enabled: bool) -> Result<Vec<String>, String> {
    let verb = if new { "create" } else { "update" };
    Ok(owner(&["notifications", "rules", verb, rule(name)?, "--file", "-", "--status", status_of(enabled)]))
}

/// Never `--from-app`: test only reads, and refuses the flag.
fn test_args(name: &str) -> Result<Vec<String>, String> {
    Ok(args(&["notifications", "rules", "test", rule(name)?]))
}

/// The bell's count and its unread list, or `old` when wcat cannot answer it yet.
pub fn unread(limit: u32) -> Result<Unread, String> {
    let tool = memo()?;
    let version = tools::installed_version(tool);
    if crate::command_tree::has(tool, COMMAND) != Some(true) || tools::older(version.as_deref(), NEED) {
        return Ok(Unread::Old { version, need: NEED.into() });
    }
    let v = answer(&unread_args(limit))?;
    Ok(Unread::Ready { items: items(&v), has_more: v["page"]["has_more"].as_bool().unwrap_or(false) })
}

pub fn list(after: Option<&str>, limit: u32) -> Result<Page, String> {
    let v = answer(&list_args(after, limit)?)?;
    let next_cursor = v["page"]["next_cursor"].as_str().map(str::to_string);
    Ok(Page { items: items(&v), next_cursor })
}

pub fn mark_read(ids: Option<&[u64]>) -> Result<Value, String> {
    answer(&mark_args(ids)?).map(|v| item(&v))
}

/// Sends again on the routes where it failed, at the end of wcat's command.
pub fn retry(id: u64) -> Result<Value, String> {
    answer(&owner(&["notifications", "retry", &id.to_string()])).map(|v| item(&v))
}

pub fn rules() -> Result<Value, String> {
    answer(&args(&["notifications", "rules", "list"])).map(|v| items(&v))
}

pub fn rule_show(name: &str) -> Result<Value, String> {
    answer(&args(&["notifications", "rules", "show", rule(name)?])).map(|v| item(&v))
}

/// A new rule when `new`, else that rule changed. The rule goes on stdin as wcat's own `--file -`, so wcat checks it
/// as it checks a file from the terminal.
pub fn rule_save(name: &str, body: &Value, new: bool, enabled: bool) -> Result<Value, String> {
    let input = rule_body(body)?;
    fed(&save_args(name, new, enabled)?, &input).map(|v| item(&v))
}

pub fn rule_enable(name: &str, enabled: bool) -> Result<Value, String> {
    answer(&owner(&["notifications", "rules", "update", rule(name)?, "--status", status_of(enabled)])).map(|v| item(&v))
}

/// The owner's own rule goes; a shipped rule the owner changed goes back to as it shipped.
pub fn rule_delete(name: &str) -> Result<Value, String> {
    answer(&owner(&["notifications", "rules", "delete", rule(name)?])).map(|v| item(&v))
}

/// Which stored events the saved rule would have told about; sends nothing and saves nothing.
pub fn rule_test(name: &str) -> Result<Value, String> {
    answer(&test_args(name)?).map(|v| item(&v))
}

/// This computer's notice for a notification kept for the app (route `desktop`). The words come from the interface; a
/// click brings the window up and tells the interface which notification, so it opens what that one points to.
pub fn notify(
    app: &tauri::AppHandle,
    id: u64,
    title: &str,
    text: &str,
    open: &str,
    clicked: Channel<u64>,
) -> Result<(), String> {
    let app = app.clone();
    crate::digests::show_notice(crate::digests::notice(title, text, open), move || {
        crate::deep_link::show_window(&app);
        let _ = clicked.send(id);
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reads_take_no_from_app_and_changes_always_do() {
        assert_eq!(unread_args(50).join(" "), "notifications list read:false --limit 50 --json");
        assert_eq!(list_args(None, 999).unwrap().join(" "), "notifications list --limit 200 --json");
        assert_eq!(list_args(Some("40"), 20).unwrap().join(" "), "notifications list --limit 20 --cursor 40 --json");
        assert_eq!(mark_args(None).unwrap().join(" "), "notifications mark-read all --from-app --json");
        assert_eq!(
            mark_args(Some([3, 12].as_slice())).unwrap().join(" "),
            "notifications mark-read 3 12 --from-app --json"
        );
        assert_eq!(
            save_args("tg-errors", true, false).unwrap().join(" "),
            "notifications rules create tg-errors --file - --status disabled --from-app --json"
        );
        assert_eq!(
            save_args("sign-in", false, true).unwrap().join(" "),
            "notifications rules update sign-in --file - --status enabled --from-app --json"
        );
        assert_eq!(test_args("sign-in").unwrap().join(" "), "notifications rules test sign-in --json");
    }

    #[test]
    fn refuses_what_wcat_would_read_as_an_option_or_refuse() {
        for bad in ["", "-x", "--yes", "Tg", "a b", "a/b", "a\nb", &"r".repeat(65)] {
            assert!(rule(bad).is_err(), "{bad:?}");
        }
        assert_eq!(rule("tg-errors").unwrap(), "tg-errors");
        for bad in ["", "-1", "1a", "--json", &"9".repeat(19)] {
            assert!(cursor(bad).is_err(), "{bad:?}");
        }
        assert!(mark_args(Some([].as_slice())).is_err());
        assert!(mark_args(Some(vec![1; MAX_IDS + 1].as_slice())).is_err());
    }

    #[test]
    fn the_unread_answer_reaches_the_interface_in_camel_case() {
        let ready = Unread::Ready { items: json!([]), has_more: true };
        assert_eq!(serde_json::to_value(ready).unwrap(), json!({ "state": "ready", "items": [], "hasMore": true }));
    }

    #[test]
    fn a_rule_goes_on_stdin_only_as_a_json_object() {
        assert!(rule_body(&json!(["match"])).is_err());
        assert!(rule_body(&json!({ "match": "x".repeat(MAX_RULE_BYTES) })).is_err());
        assert_eq!(rule_body(&json!({ "match": "type:sync.failed" })).unwrap(), r#"{"match":"type:sync.failed"}"#);
    }
}
