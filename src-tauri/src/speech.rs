//! Settings "Transcription": wcat's `models speech show|set|unset`, the one engine every tool transcribes
//! calls and meetings with (a profile's own `transcribe_*` settings still win), and the key for its address through
//! `models ai keys set|remove`. The key goes on stdin only and never comes back. Only the owner changes it; the window
//! says so with `--from-app`.

use crate::catalog::Tool;
use crate::memory::text;
use crate::skills::{body, call, call_with_input, failure, reason};
use crate::{run, tools};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

const CALL: Duration = Duration::from_secs(30);
const ENGINES: [&str; 2] = ["local", "openai"];
const SOURCES: [&str; 3] = ["environment", "keyring", "file"];
const FROMS: [&str; 3] = ["speech", "ai-model", "openai"];
const MAX_KEY: usize = 400;
const MAX_MODEL: usize = 200;
const MAX_URL: usize = 500;
/// wcat's reasons the window words itself, each with its own fix.
const WORDED: [&str; 5] =
    ["ai.owner-only", "ai.setting-invalid", "model.address-refused", "local-only.refused", "keyring.unreachable"];
/// cli-base 3.8 (wcat 3.15) renamed `keyring.unreachable`; both mean a locked keyring and get the same fix.
const KEYRING_RENAMED: &str = "credentials.unreachable";

/// The reason as the window knows it, when the window words it.
fn worded(json: Option<&Value>) -> Option<&'static str> {
    let r = reason(json)?;
    let r = if r == KEYRING_RENAMED { "keyring.unreachable" } else { r };
    WORDED.iter().find(|w| **w == r).copied()
}
/// The command whose listing in `commands --json` opens the setting (wcat 3.10.16, cli-core 3.12).
const COMMAND: &[&str] = &["models", "speech", "show"];
/// The first wcat whose `keys remove` works without a keyring and says where it removed the key from (cli-core 3.12.3).
pub const NEED: &str = "3.10.19";
const PLACES: [&str; 2] = ["keyring", "file"];

#[derive(Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SpeechKey {
    /// `None` when the keyring did not answer, so whether a key is stored is not known.
    pub stored: Option<bool>,
    pub source: Option<String>,
}

#[derive(Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SpeechSetting {
    pub engine: String,
    /// false while nothing is chosen and the tools transcribe on this computer by default.
    pub chosen: bool,
    pub model: Option<String>,
    pub base_url: Option<String>,
    /// Where the address came from: `speech` (set here), `ai-model` (the shared AI model's), `openai` (the provider's own).
    pub address_from: Option<String>,
    /// The address's scheme and host, which the key is stored for.
    pub origin: Option<String>,
    pub leaves_computer: bool,
    pub key: SpeechKey,
}

#[derive(Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase", tag = "state")]
pub enum Speech {
    /// The installed wcat does not list `models speech`.
    Old {
        version: Option<String>,
        need: String,
    },
    Ready {
        setting: SpeechSetting,
    },
}

#[derive(Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SpeechKeyRemoved {
    pub removed: bool,
    /// Where wcat removed a copy from: `keyring`, `file`.
    pub removed_from: Vec<String>,
    /// The key is still found, in the environment for one.
    pub still_found: bool,
    /// false when the keyring did not answer, so a copy kept there may remain.
    pub keyring_answered: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeechChoice {
    pub engine: String,
    pub model: Option<String>,
    pub base_url: Option<String>,
}

fn memo() -> Result<&'static Tool, String> {
    crate::catalog::tool("memo")
}

fn listed(tool: &Tool) -> bool {
    crate::command_tree::has(tool, COMMAND) == Some(true)
}

fn picked<'a>(v: &Value, key: &str, from: &[&'a str]) -> Option<&'a str> {
    v[key].as_str().and_then(|s| from.iter().find(|f| **f == s).copied())
}

fn setting_of(v: &Value) -> Option<SpeechSetting> {
    let item = body(v);
    let engine = picked(item, "engine", &ENGINES)?.to_string();
    let short = |k: &str, most: usize| text(item, k).filter(|s| s.len() <= most && !s.chars().any(char::is_control));
    Some(SpeechSetting {
        engine,
        chosen: item["chosen"].as_bool().unwrap_or(false),
        model: short("model", MAX_MODEL),
        base_url: short("base_url", MAX_URL),
        address_from: picked(item, "address_from", &FROMS).map(str::to_string),
        origin: short("origin", MAX_URL),
        leaves_computer: item["leaves_computer"].as_bool().unwrap_or(true),
        key: SpeechKey {
            stored: item["key"]["stored"].as_bool(),
            source: picked(&item["key"], "source", &SOURCES).map(str::to_string),
        },
    })
}

fn refusal(out: &run::Output, json: Option<&Value>) -> String {
    match worded(json) {
        Some(r) => r.to_string(),
        None => failure(out, json),
    }
}

fn answer(tool: &Tool, args: &[String]) -> Result<Value, String> {
    let (out, json) = call(tool, args, CALL)?;
    match json {
        Some(v) if out.code == Some(0) && v.get("error").is_none() => Ok(v),
        j => Err(refusal(&out, j.as_ref())),
    }
}

fn read(v: &Value) -> Result<SpeechSetting, String> {
    setting_of(v).ok_or_else(|| "wcat gave an answer the app cannot read".to_string())
}

fn words(parts: &[&str], owner: bool) -> Vec<String> {
    let tail: &[&str] = if owner { &["--from-app", "--json"] } else { &["--json", "--no-record"] };
    parts.iter().chain(tail).map(|s| (*s).to_string()).collect()
}

fn set_args(c: &SpeechChoice) -> Result<Vec<String>, String> {
    let engine = ENGINES.iter().find(|e| **e == c.engine).ok_or_else(|| format!("not an engine: {}", c.engine))?;
    let mut args = vec!["models".to_string(), "speech".into(), "set".into(), (*engine).to_string()];
    if *engine == "openai" {
        // One word each, so a value that starts with `-` is never read as an option.
        if let Some(model) = c.model.as_deref().map(str::trim).filter(|m| !m.is_empty()) {
            args.push(format!("--model={}", crate::memory_add::one_line("A model", model, MAX_MODEL)?));
        }
        if let Some(url) = c.base_url.as_deref().map(str::trim).filter(|u| !u.is_empty()) {
            args.push(format!("--base-url={}", crate::memory_add::link(url)?));
        }
    }
    args.extend(["--from-app".to_string(), "--json".to_string()]);
    Ok(args)
}

fn address(origin: &str) -> Result<&str, String> {
    let a = crate::memory_add::link(origin)?;
    if a.len() > MAX_URL {
        return Err("Give a web address that starts with http:// or https://.".into());
    }
    Ok(a)
}

fn key_args(verb: &str, origin: &str) -> Result<Vec<String>, String> {
    let mut args: Vec<String> = ["models", "ai", "keys", verb].iter().map(|s| (*s).to_string()).collect();
    args.push(address(origin)?.to_string());
    args.extend(["--from-app".to_string(), "--json".to_string()]);
    Ok(args)
}

fn checked_key(key: &str) -> Result<&str, String> {
    let k = key.trim();
    if k.is_empty() || k.len() > MAX_KEY || k.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("Paste the key as the provider shows it: one word, no spaces.".into());
    }
    Ok(k)
}

pub fn status() -> Result<Speech, String> {
    let tool = memo()?;
    let version = tools::installed_version(tool);
    if !listed(tool) || tools::older(version.as_deref(), NEED) {
        return Ok(Speech::Old { version, need: NEED.into() });
    }
    Ok(Speech::Ready { setting: read(&answer(tool, &words(&["models", "speech", "show"], false))?)? })
}

pub fn set(choice: &SpeechChoice) -> Result<SpeechSetting, String> {
    read(&answer(memo()?, &set_args(choice)?)?)
}

pub fn unset() -> Result<SpeechSetting, String> {
    read(&answer(memo()?, &words(&["models", "speech", "unset"], true))?)
}

/// wcat's message can quote what it read on stdin, so a refusal of this run answers only with a reason the page words.
pub fn key_set(origin: &str, key: &str) -> Result<SpeechKey, String> {
    let args = key_args("set", origin)?;
    let (out, json) = call_with_input(memo()?, &args, checked_key(key)?, CALL)?;
    match json {
        Some(v) if out.code == Some(0) && v.get("error").is_none() => {
            let item = body(&v);
            Ok(SpeechKey {
                stored: item["stored"].as_bool(),
                source: picked(item, "source", &SOURCES).map(str::to_string),
            })
        }
        j => Err(worded(j.as_ref()).map_or_else(|| crate::memory_add::REFUSED.into(), str::to_string)),
    }
}

/// cli-core names where the key is still found (`"environment"`), or gives null; a bool is read as itself.
fn found_still(v: &Value) -> bool {
    v.as_bool().unwrap_or_else(|| v.as_str().is_some_and(|s| !s.is_empty()))
}

fn removed_of(item: &Value) -> SpeechKeyRemoved {
    let places = item["removed_from"].as_array().into_iter().flatten().filter_map(Value::as_str);
    SpeechKeyRemoved {
        removed: item["removed"].as_bool().unwrap_or(false),
        removed_from: places.filter(|p| PLACES.contains(p)).map(str::to_string).collect(),
        still_found: found_still(&item["still_found"]),
        keyring_answered: item["keyring_answered"].as_bool().unwrap_or(true),
    }
}

pub fn key_remove(origin: &str) -> Result<SpeechKeyRemoved, String> {
    Ok(removed_of(body(&answer(memo()?, &key_args("remove", origin)?)?)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn choice(engine: &str, model: Option<&str>, base_url: Option<&str>) -> SpeechChoice {
        SpeechChoice { engine: engine.into(), model: model.map(str::to_string), base_url: base_url.map(str::to_string) }
    }

    #[test]
    fn sets_the_engine_as_the_owner_with_each_value_one_word() {
        let local = set_args(&choice("local", Some("x"), Some("https://a.b"))).unwrap();
        assert_eq!(local.join(" "), "models speech set local --from-app --json");
        assert_eq!(
            set_args(&choice("openai", Some(" whisper-large-v3 "), Some(" https://speech.acme-test.org/v1 ")))
                .unwrap()
                .join(" "),
            "models speech set openai --model=whisper-large-v3 --base-url=https://speech.acme-test.org/v1 --from-app --json"
        );
        let bare = set_args(&choice("openai", Some(" "), None)).unwrap();
        assert_eq!(bare.join(" "), "models speech set openai --from-app --json");
    }

    #[test]
    fn refuses_an_engine_address_or_model_wcat_would_not_take() {
        assert!(set_args(&choice("cloud", None, None)).is_err());
        for bad in ["file:///etc/passwd", "-https://x", "https://a b", "ftp://x"] {
            assert!(set_args(&choice("openai", None, Some(bad))).is_err(), "{bad}");
        }
        assert!(set_args(&choice("openai", Some("a\nb"), None)).is_err());
    }

    #[test]
    fn the_key_never_becomes_an_argument() {
        let args = key_args("set", "https://speech.acme-test.org").unwrap();
        assert_eq!(args.join(" "), "models ai keys set https://speech.acme-test.org --from-app --json");
        assert_eq!(checked_key("  sk-test-123 ").unwrap(), "sk-test-123");
        for bad in ["", "sk test", "a\tb", &"k".repeat(401)] {
            assert!(checked_key(bad).is_err(), "{bad}");
        }
        assert!(key_args("remove", "--yes").is_err());
    }

    // Captured from wcat 3.10.16 in a throwaway HOME on 2026-12-03.
    #[test]
    fn reads_the_setting_wcat_prints() {
        let local = json!({"item":{"engine":"local","chosen":false,"model":null,"base_url":null,"address_from":null,
            "origin":null,"leaves_computer":false,"key":{"stored":false,"source":null}}});
        let s = setting_of(&local).unwrap();
        assert_eq!(
            (s.engine.as_str(), s.chosen, s.leaves_computer, s.key.stored),
            ("local", false, false, Some(false))
        );
        let out = json!({"item":{"engine":"openai","chosen":true,"model":"gpt-transcribe",
            "base_url":"https://ai.acme-test.org/v1","address_from":"ai-model","origin":"https://ai.acme-test.org",
            "leaves_computer":true,"key":{"stored":null,"source":null},"changed":true}});
        let s = setting_of(&out).unwrap();
        assert_eq!(s.address_from.as_deref(), Some("ai-model"));
        assert_eq!(s.origin.as_deref(), Some("https://ai.acme-test.org"));
        assert_eq!(s.key.stored, None, "a keyring that did not answer is not known, not empty");
        assert!(setting_of(&json!({"item":{"engine":"cloud"}})).is_none());
    }

    #[test]
    fn words_only_the_reasons_the_page_has_a_fix_for() {
        let out = run::Output { code: Some(3), stdout: String::new(), stderr: String::new() };
        let invalid = json!({"error":{"code":"configuration_error","reason":"ai.setting-invalid",
            "message":"the shared speech setting in /x/config.json is invalid (speech.engine)"}});
        assert_eq!(refusal(&out, Some(&invalid)), "ai.setting-invalid");
        let other = json!({"error":{"code":"x","reason":"store.locked","message":"the store is busy"}});
        assert_eq!(refusal(&out, Some(&other)), "the store is busy");
    }

    #[test]
    fn a_locked_keyring_reads_the_same_under_its_old_and_new_reason() {
        let out = run::Output { code: Some(12), stdout: String::new(), stderr: String::new() };
        for r in ["keyring.unreachable", "credentials.unreachable"] {
            let locked = json!({"error":{"code":"provider_unavailable","reason":r,"message":"the keyring is locked"}});
            assert_eq!(refusal(&out, Some(&locked)), "keyring.unreachable");
            assert_eq!(worded(Some(&locked)), Some("keyring.unreachable"));
        }
    }

    #[test]
    fn a_key_is_still_found_where_wcat_names_its_place() {
        assert!(found_still(&json!("environment")));
        assert!(found_still(&json!(true)));
        assert!(!found_still(&json!(null)));
        assert!(!found_still(&json!(false)));
    }

    // Captured from wcat 3.10.19 in a throwaway HOME with no keyring on 2026-12-04.
    #[test]
    fn says_where_the_key_was_removed_and_whether_the_keyring_answered() {
        let v = json!({"item":{"origin":"https://ai.acme-test.org","removed":true,"removed_from":["file"],
            "still_found":null,"keyring_answered":false}});
        let r = removed_of(body(&v));
        assert_eq!(
            r,
            SpeechKeyRemoved {
                removed: true,
                removed_from: vec!["file".into()],
                still_found: false,
                keyring_answered: false
            }
        );
        let odd = removed_of(&json!({"removed":false,"removed_from":["keyring","--x"]}));
        assert_eq!((odd.removed_from, odd.keyring_answered), (vec!["keyring".to_string()], true));
    }
}
