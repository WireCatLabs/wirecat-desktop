//! "Allow changes": cli-core's `writes` switch for one tool and `writes.all` for every `WireCat` tool, both kept in one
//! shared file that only the tools write. The app reads them from a tool's `config show` and changes them with that
//! tool's `config set`; turning one on is refused unless the caller is a terminal or this app (`WIRECAT_CALLER`).
//!
//! Every official tool takes the same words, but the catalog's settings templates differ per tool (gcal has none, and
//! drive's shape skips `store_settings`), so the words are fixed here rather than read from `settings`.

use crate::catalog::Tool;
use crate::community::Source;
use crate::settings::{self, Origin};
use crate::{redact, run};
use serde::Serialize;
use serde_json::Value;

const SHOW: [&str; 4] = ["config", "show", "--no-record", "--json"];
const TOOL_KEY: &str = "writes";
const ALL_KEY: &str = "writes.all";

#[derive(specta::Type, Serialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WriteSwitch {
    pub on: bool,
    /// The tool's own words for where the value comes from.
    pub from: Option<String>,
    /// Set by an environment variable (`<PREFIX>_READ_ONLY`), which `config set` cannot override.
    pub locked: bool,
}

/// `None` for a switch the installed tool does not report: a version from before it, never a guessed value.
#[derive(specta::Type, Serialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Writes {
    pub tool: Option<WriteSwitch>,
    pub all: Option<WriteSwitch>,
}

fn switch(item: &Value, key: &str, env_prefix: &str) -> Option<WriteSwitch> {
    let rows = ["store_settings", "settings"].into_iter().filter_map(|list| item[list].as_array()).flatten();
    let row = rows.into_iter().find(|r| r["setting"] == key)?;
    let on = match row["value"].as_str()? {
        "on" => true,
        "off" => false,
        _ => return None,
    };
    let from = row["from"].as_str();
    Some(WriteSwitch {
        on,
        from: from.map(redact::text),
        locked: from.is_some_and(|f| settings::origin_of(f, env_prefix) == Origin::Environment),
    })
}

fn read(item: &Value, env_prefix: &str) -> Writes {
    Writes { tool: switch(item, TOOL_KEY, env_prefix), all: switch(item, ALL_KEY, env_prefix) }
}

/// A community or own tool's `config set writes` is not cli-core's switch, so only official tools are asked.
pub fn show(tool: &Tool) -> Result<Writes, String> {
    if tool.source != Source::Official {
        return Ok(Writes { tool: None, all: None });
    }
    let args: Vec<String> = SHOW.iter().map(|w| (*w).to_string()).collect();
    let out = settings::run_tool(tool, &args)?;
    let json = settings::parsed(&out);
    match json {
        Some(v) if out.code == Some(0) && v.get("item").is_some() => Ok(read(&v["item"], &tool.storage.env)),
        _ => Err(settings::failure(&out, json.as_ref())),
    }
}

fn set_args(all: bool, on: bool) -> Vec<String> {
    let key = if all { ALL_KEY } else { TOOL_KEY };
    let value = if on { "on" } else { "off" };
    ["config", "set", "--json", key, value].iter().map(|w| (*w).to_string()).collect()
}

pub fn set(tool: &Tool, all: bool, on: bool) -> Result<(), String> {
    if tool.source != Source::Official {
        return Err(format!("{} has no switch for changes.", tool.name));
    }
    let out: run::Output = settings::run_tool(tool, &set_args(all, on))?;
    if out.code == Some(0) { Ok(()) } else { Err(settings::failure(&out, settings::parsed(&out).as_ref())) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reads_both_switches_from_the_shared_rows() {
        let item = json!({"settings": [], "store_settings": [
            {"setting": "writes", "value": "off", "from": "shared config", "scope": "shared"},
            {"setting": "writes.all", "value": "on", "from": "default", "scope": "shared"}
        ]});
        let w = read(&item, "DRIVE");
        assert_eq!(w.tool, Some(WriteSwitch { on: false, from: Some("shared config".into()), locked: false }));
        assert!(w.all.is_some_and(|a| a.on && !a.locked));
    }

    #[test]
    fn a_tool_without_the_rows_reports_neither() {
        let item = json!({"settings": [{"setting": "limit", "value": 20, "from": "default"}]});
        assert_eq!(read(&item, "TG"), Writes { tool: None, all: None });
    }

    #[test]
    fn an_unknown_value_is_not_read_as_on_or_off() {
        let item = json!({"store_settings": [{"setting": "writes", "value": "maybe", "from": "default"}]});
        assert!(read(&item, "TG").tool.is_none());
    }

    #[test]
    fn a_value_from_the_environment_is_locked() {
        let item = json!({"store_settings": [{"setting": "writes", "value": "off", "from": "TG_READ_ONLY"}]});
        assert!(read(&item, "TG").tool.is_some_and(|t| t.locked && !t.on));
    }

    #[test]
    fn sets_only_the_two_keys_with_on_or_off() {
        assert_eq!(set_args(false, true), ["config", "set", "--json", "writes", "on"]);
        assert_eq!(set_args(true, false), ["config", "set", "--json", "writes.all", "off"]);
    }
}
