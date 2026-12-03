//! The Recordings page: wcat's own `recordings …` commands (the rules that pick recorded calls and meetings, what each
//! did, the proposals that wait, the background runner) and the rule prompts in `templates`. The app writes nothing
//! itself. Answers go to the page as wcat printed them, and a refusal as wcat's own message, which says what happened,
//! why, the fix and what happens next. wcat refuses an agent here by its environment, which `run.rs` clears, and these
//! commands take no `--from-app`.

use crate::catalog::Tool;
use crate::skills::{body, call, call_with_input, failure};
use crate::tools;
use serde::Serialize;
use serde_json::Value;
use std::time::Duration;

const READ: Duration = Duration::from_secs(30);
/// A delivery runs the CRM's, Notion's or the folder's own write; a draft asks the step's model.
const SEND: Duration = Duration::from_mins(3);
const MAX_RULE_NAME: usize = 64;
const MAX_PROMPT_NAME: usize = 64;
const MAX_PLACE: usize = 600;
const MAX_RULE_BYTES: usize = 200_000;
const MAX_PROMPT_BYTES: usize = 100_000;
const MAX_LIMIT: u32 = 500;
/// The command whose listing in `commands --json` opens the page (wcat 3.10.16, cli-core 3.12).
const COMMAND: &[&str] = &["recordings", "rules", "list"];
pub const NEED: &str = "3.10.16";

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase", tag = "state")]
pub enum Recordings {
    /// The installed wcat does not list `recordings rules`.
    Old { version: Option<String>, need: String },
    /// `recordings status`: whether the runner is on, its last run, and per enabled rule what waits.
    Ready { status: Value },
}

fn memo() -> Result<&'static Tool, String> {
    crate::catalog::tool("memo")
}

fn args(parts: &[&str]) -> Vec<String> {
    parts.iter().map(|s| (*s).to_string()).chain(std::iter::once("--json".to_string())).collect()
}

fn answer(args: &[String], timeout: Duration) -> Result<Value, String> {
    let (out, json) = call(memo()?, args, timeout)?;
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

/// wcat's rule names: up to 64 letters, digits, spaces, dots, dashes and underscores, starting with a letter or digit.
fn rule(name: &str) -> Result<&str, String> {
    let n = name.trim();
    let ok = !n.is_empty()
        && n.chars().count() <= MAX_RULE_NAME
        && n.starts_with(char::is_alphanumeric)
        && n.chars().all(|c| c.is_alphanumeric() || " ._-".contains(c));
    if ok { Ok(n) } else { Err("Name the rule with letters, digits, spaces, dots, dashes or underscores.".into()) }
}

fn prompt(name: &str) -> Result<String, String> {
    let ok = !name.is_empty()
        && name.len() <= MAX_PROMPT_NAME
        && name.starts_with(|c: char| c.is_ascii_alphanumeric())
        && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || "._-".contains(c));
    if ok {
        Ok(format!("prompt/{name}"))
    } else {
        Err("Name the prompt with small letters, digits, dots, dashes or underscores.".into())
    }
}

/// A recording's ref as `recordings list` prints it: `meeting:<account>/<meeting>`.
fn recording(reference: &str) -> Result<&str, String> {
    let ids = reference.strip_prefix("meeting:").and_then(|r| r.split_once('/'));
    let digits = |s: &str| !s.is_empty() && s.len() <= 18 && s.bytes().all(|b| b.is_ascii_digit());
    match ids {
        Some((a, m)) if digits(a) && digits(m) => Ok(reference),
        _ => Err(format!("not a recording: {reference}")),
    }
}

/// A place as `recordings show` names it (`hubspot/work`, `notion/team:Calls`, `folder:/home/…`).
fn place(p: &str) -> Result<&str, String> {
    let ok = !p.is_empty() && p.len() <= MAX_PLACE && !p.starts_with('-') && !p.chars().any(char::is_control);
    if ok { Ok(p) } else { Err(format!("not a place: {p}")) }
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

fn prompt_text(text: &str) -> Result<&str, String> {
    if text.trim().is_empty() || text.len() > MAX_PROMPT_BYTES || text.contains('\0') {
        return Err("Write the prompt: some text, up to 100,000 characters.".into());
    }
    Ok(text)
}

fn save_args(original: Option<&str>, name: &str, enabled: bool) -> Result<Vec<String>, String> {
    let name = rule(name)?;
    let status = if enabled { "enabled" } else { "disabled" };
    Ok(match original {
        None => args(&["recordings", "rules", "create", name, "--file", "-", "--status", status]),
        Some(old) => {
            let old = rule(old)?;
            let mut a = vec!["recordings", "rules", "update", old, "--file", "-", "--status", status];
            if old != name {
                a.extend(["--name", name]);
            }
            args(&a)
        }
    })
}

fn test_args(name: &str, meeting: Option<&str>, draft: bool) -> Result<Vec<String>, String> {
    let mut a = vec!["recordings", "rules", "test", rule(name)?];
    match meeting {
        Some(m) => {
            a.extend(["--meeting", recording(m)?]);
            // The owner agreed in the window that this spends tokens and may send the transcript out.
            if draft {
                a.extend(["--draft", "--yes"]);
            }
        }
        None if draft => return Err("Choose the recording to draft on.".into()),
        None => a.extend(["--since", "7d"]),
    }
    Ok(args(&a))
}

pub fn status() -> Result<Recordings, String> {
    let tool = memo()?;
    if crate::command_tree::has(tool, COMMAND) != Some(true) {
        return Ok(Recordings::Old { version: tools::installed_version(tool), need: NEED.into() });
    }
    Ok(Recordings::Ready { status: item(&answer(&args(&["recordings", "status"]), READ)?) })
}

/// Turning the runner on or off; wcat answers with the whole status.
pub fn switch(on: bool) -> Result<Value, String> {
    answer(&args(&["recordings", if on { "start" } else { "stop" }]), READ).map(|v| item(&v))
}

pub fn rules() -> Result<Value, String> {
    answer(&args(&["recordings", "rules", "list"]), READ).map(|v| items(&v))
}

pub fn rule_show(name: &str) -> Result<Value, String> {
    answer(&args(&["recordings", "rules", "show", rule(name)?]), READ).map(|v| item(&v))
}

/// A new rule when `original` is `None`, else that rule changed (and renamed when `name` differs). The whole rule goes
/// on stdin as wcat's own `--file -`, so wcat checks it as a file from the terminal.
pub fn rule_save(original: Option<&str>, name: &str, body: &Value, enabled: bool) -> Result<Value, String> {
    let input = rule_body(body)?;
    fed(&save_args(original, name, enabled)?, &input).map(|v| item(&v))
}

pub fn rule_enable(name: &str, enabled: bool) -> Result<Value, String> {
    let status = if enabled { "enabled" } else { "disabled" };
    answer(&args(&["recordings", "rules", "update", rule(name)?, "--status", status]), READ).map(|v| item(&v))
}

pub fn rule_delete(name: &str) -> Result<Value, String> {
    answer(&args(&["recordings", "rules", "delete", rule(name)?]), READ).map(|v| item(&v))
}

/// Saves and sends nothing; with `draft` it asks the step's model too.
pub fn rule_test(name: &str, meeting: Option<&str>, draft: bool) -> Result<Value, String> {
    answer(&test_args(name, meeting, draft)?, if draft { SEND } else { READ }).map(|v| item(&v))
}

/// wcat's list has `--limit` and no page: the page asks for more with a bigger limit, while wcat says more exist.
pub fn list(limit: u32) -> Result<Value, String> {
    let limit = limit.clamp(1, MAX_LIMIT).to_string();
    answer(&args(&["recordings", "list", "--limit", &limit]), READ).map(|v| runs(&v))
}

fn runs(v: &Value) -> Value {
    serde_json::json!({ "runs": items(v), "hasMore": v["page"]["has_more"].as_bool().unwrap_or(false) })
}

pub fn show(reference: &str) -> Result<Value, String> {
    answer(&args(&["recordings", "show", recording(reference)?]), READ).map(|v| item(&v))
}

pub fn retry(reference: &str, at: Option<&str>) -> Result<Value, String> {
    let mut a = vec!["recordings", "retry", recording(reference)?];
    if let Some(p) = at {
        a.push(place(p)?);
    }
    answer(&args(&a), SEND).map(|v| item(&v))
}

pub fn decide(id: u64, send: bool) -> Result<Value, String> {
    let id = id.to_string();
    answer(&args(&["recordings", if send { "confirm" } else { "reject" }, &id]), SEND).map(|v| item(&v))
}

pub fn prompts() -> Result<Value, String> {
    answer(&args(&["templates", "list", "channel:ai"]), READ).map(|v| items(&v))
}

pub fn prompt_show(name: &str) -> Result<Value, String> {
    answer(&args(&["templates", "show", &prompt(name)?]), READ).map(|v| item(&v))
}

/// `create` for a new prompt of the owner's, `edit` for one that exists (a built-in one too: `reset` brings it back).
pub fn prompt_save(name: &str, text: &str, new: bool) -> Result<Value, String> {
    let key = prompt(name)?;
    let a = args(&["templates", if new { "create" } else { "edit" }, &key, "--file", "-"]);
    fed(&a, prompt_text(text)?).map(|v| item(&v))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_new_rule_and_a_changed_one_go_on_stdin_with_their_state() {
        assert_eq!(
            save_args(None, "sales calls", true).unwrap().join(" "),
            "recordings rules create sales calls --file - --status enabled --json"
        );
        assert_eq!(
            save_args(Some("sales calls"), "sales calls", false).unwrap(),
            ["recordings", "rules", "update", "sales calls", "--file", "-", "--status", "disabled", "--json"]
        );
        assert_eq!(
            save_args(Some("sales calls"), "follow ups", true).unwrap().join(" "),
            "recordings rules update sales calls --file - --status enabled --name follow ups --json"
        );
    }

    #[test]
    fn refuses_names_wcat_would_read_as_an_option_or_refuse() {
        for bad in ["", "-x", "--yes", "a/b", "a\nb", &"r".repeat(65)] {
            assert!(rule(bad).is_err(), "{bad:?}");
        }
        assert_eq!(rule(" follow ups ").unwrap(), "follow ups");
        assert!(prompt("call-summary").is_ok());
        for bad in ["", "-x", "Call", "a b", "a/b"] {
            assert!(prompt(bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn takes_only_meeting_refs_and_places_that_are_one_word_of_data() {
        assert!(recording("meeting:1/42").is_ok());
        for bad in ["meeting:1", "meeting:a/1", "--yes", "meeting:1/2/3", "person:1"] {
            assert!(recording(bad).is_err(), "{bad}");
        }
        assert!(place("folder:/home/me/Notes/Calls").is_ok());
        assert!(place("--again").is_err());
        assert!(place("a\nb").is_err());
    }

    #[test]
    fn a_dry_test_looks_at_the_week_and_a_draft_needs_one_recording() {
        assert_eq!(
            test_args("sales calls", None, false).unwrap().join(" "),
            "recordings rules test sales calls --since 7d --json"
        );
        assert_eq!(
            test_args("sales calls", Some("meeting:1/42"), true).unwrap().join(" "),
            "recordings rules test sales calls --meeting meeting:1/42 --draft --yes --json"
        );
        assert!(test_args("sales calls", None, true).is_err());
    }

    #[test]
    fn a_rule_is_an_object_of_bounded_size() {
        assert!(rule_body(&json!([1])).is_err());
        assert!(rule_body(&json!({"steps": "x".repeat(MAX_RULE_BYTES)})).is_err());
        assert_eq!(rule_body(&json!({"ask_first": true})).unwrap(), r#"{"ask_first":true}"#);
        assert!(prompt_text("  ").is_err());
    }

    // Captured from wcat 3.10.16 in a throwaway HOME on 2026-12-03.
    #[test]
    fn passes_on_the_item_or_the_items_wcat_printed() {
        let status = json!({"item":{"on":false,"every_minutes":15,"last_run_at":null,"last_exit_code":null,"rules":[]},
            "meta":{"run_id":"x"}});
        assert_eq!(item(&status)["every_minutes"], 15);
        assert!(item(&status).get("meta").is_none());
        let list = json!({"items":[{"ref":"meeting:1/1","status":"done"}],"page":{"has_more":false}});
        assert_eq!(items(&list), json!([{"ref":"meeting:1/1","status":"done"}]));
        assert_eq!(items(&json!({})), json!([]));
        let more = json!({"items":[],"page":{"mode":"page","limit":2,"has_more":true,"next_page":2}});
        assert_eq!(runs(&more), json!({"runs":[],"hasMore":true}));
        assert_eq!(runs(&json!({})), json!({"runs":[],"hasMore":false}));
    }
}
