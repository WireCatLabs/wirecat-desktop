//! Who in a CRM account the owner is, for a CRM whose key belongs to the account and names no user (`HubSpot`, NEED-2966
//! A): the tool's sync keeps only that owner's deals, the deals nobody owns, and their contacts and companies. The
//! owners are the owner's colleagues: their names and addresses reach the window and nothing else, never a log.

use crate::catalog::{self, Tool};
use crate::signin_steps::NEEDS_UPDATE;
use crate::skills;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

const READ: Duration = Duration::from_mins(1);
const TOO_OLD: &str = "This version cannot name who you are in the account yet. Update it on the Tools page.";
/// A `HubSpot` owner id is a number; anything else never reaches the tool's argv.
const MAX_ID: usize = 32;

/// `{profile}` is the profile the owner chose; `{owner}` in `set` a validated owner id from `list`.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrmOwnerSource {
    /// The first release with these commands; below it the window asks for an update.
    pub min_version: String,
    /// The account's active owners: `items` of `{ id, name, email }`.
    pub list: Vec<String>,
    /// The profile's session: `item.owner`, or `null` while none is named.
    pub show: Vec<String>,
    pub set: Vec<String>,
}

#[derive(specta::Type, Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CrmOwner {
    pub id: String,
    pub name: Option<String>,
    pub email: Option<String>,
}

#[derive(specta::Type, Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase", tag = "result")]
pub enum CrmOwners {
    Listed { owners: Vec<CrmOwner> },
    Failed { message: String, code: Option<String>, reason: Option<String> },
}

/// `owner` is `None` until the owner names one: nothing is ever chosen for them.
#[derive(specta::Type, Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase", tag = "result")]
pub enum CrmOwnerShown {
    Shown { owner: Option<CrmOwner> },
    Failed { message: String, code: Option<String>, reason: Option<String> },
}

#[derive(specta::Type, Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase", tag = "result")]
pub enum CrmOwnerSaved {
    Saved { owner: CrmOwner },
    Failed { message: String, code: Option<String>, reason: Option<String> },
}

fn source(tool: &Tool) -> Result<&CrmOwnerSource, String> {
    tool.crm.as_ref().and_then(|c| c.owner.as_ref()).ok_or_else(|| format!("{} names no owner", tool.name))
}

fn valid_id(id: &str) -> bool {
    (1..=MAX_ID).contains(&id.len()) && id.chars().all(|c| c.is_ascii_digit())
}

/// The installed version is older than the commands: said in the window's words, with no process started.
fn too_old(tool: &Tool, src: &CrmOwnerSource) -> Option<(String, Option<String>, Option<String>)> {
    crate::task_board::unusable(tool, &src.min_version).map(|_| (TOO_OLD.to_string(), Some(NEEDS_UPDATE.into()), None))
}

fn owner_of(v: &Value) -> Option<CrmOwner> {
    let id = match &v["id"] {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        _ => return None,
    };
    if !valid_id(&id) {
        return None;
    }
    let text = |k: &str| v[k].as_str().filter(|s| !s.is_empty()).map(str::to_string);
    Some(CrmOwner { id, name: text("name"), email: text("email") })
}

fn read_owners(json: &Value) -> Vec<CrmOwner> {
    let body = skills::body(json);
    let items = json["items"].as_array().or_else(|| body["items"].as_array());
    items.into_iter().flatten().filter(|v| v["active"] != false).filter_map(owner_of).collect()
}

pub fn list(tool: &Tool, profile: &str) -> Result<CrmOwners, String> {
    let src = source(tool)?;
    let args = catalog::with_profile(&src.list, Some(profile))?;
    if let Some((message, code, reason)) = too_old(tool, src) {
        return Ok(CrmOwners::Failed { message, code, reason });
    }
    let (out, json) = skills::call(tool, &args, READ)?;
    if let Some(json) = json.as_ref().filter(|v| skills::ok(&out, v)) {
        return Ok(CrmOwners::Listed { owners: read_owners(json) });
    }
    let (message, code, reason) = skills::refusal(&out, json.as_ref(), TOO_OLD);
    Ok(CrmOwners::Failed { message, code, reason })
}

pub fn shown(tool: &Tool, profile: &str) -> Result<CrmOwnerShown, String> {
    let src = source(tool)?;
    let args = catalog::with_profile(&src.show, Some(profile))?;
    if let Some((message, code, reason)) = too_old(tool, src) {
        return Ok(CrmOwnerShown::Failed { message, code, reason });
    }
    let (out, json) = skills::call(tool, &args, READ)?;
    if let Some(json) = json.as_ref().filter(|v| skills::ok(&out, v)) {
        return Ok(CrmOwnerShown::Shown { owner: owner_of(&skills::body(json)["owner"]) });
    }
    let (message, code, reason) = skills::refusal(&out, json.as_ref(), TOO_OLD);
    Ok(CrmOwnerShown::Failed { message, code, reason })
}

pub fn set(tool: &Tool, profile: &str, owner: &str) -> Result<CrmOwnerSaved, String> {
    let src = source(tool)?;
    if !valid_id(owner) {
        return Err("That is not an owner id.".into());
    }
    let args: Vec<String> = catalog::with_profile(&src.set, Some(profile))?
        .into_iter()
        .map(|a| if a == "{owner}" { owner.to_string() } else { a })
        .collect();
    if let Some((message, code, reason)) = too_old(tool, src) {
        return Ok(CrmOwnerSaved::Failed { message, code, reason });
    }
    let (out, json) = skills::call(tool, &args, READ)?;
    if let Some(json) = json.as_ref().filter(|v| skills::ok(&out, v)) {
        // An older answer without the owner still saved the id that was sent.
        let saved = owner_of(&skills::body(json)["owner"]).unwrap_or_else(|| CrmOwner {
            id: owner.to_string(),
            name: None,
            email: None,
        });
        return Ok(CrmOwnerSaved::Saved { owner: saved });
    }
    let (message, code, reason) = skills::refusal(&out, json.as_ref(), TOO_OLD);
    Ok(CrmOwnerSaved::Failed { message, code, reason })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn hubspot() -> &'static CrmOwnerSource {
        source(catalog::tool("hubspot").unwrap()).unwrap()
    }

    #[test]
    fn hubspots_owner_commands_come_from_the_catalog_from_the_release_that_has_them() {
        let src = hubspot();
        assert_eq!(src.min_version, "0.12.0");
        assert_eq!(
            catalog::with_profile(&src.list, Some("work")).unwrap().join(" "),
            "work users list active:true --limit 200 --no-record --json"
        );
        assert_eq!(
            catalog::with_profile(&src.show, Some("work")).unwrap().join(" "),
            "work session status --check --no-record --json"
        );
        assert_eq!(
            catalog::with_profile(&src.set, Some("work")).unwrap().join(" "),
            "work session update --owner {owner} --record --json"
        );
        assert!(source(catalog::tool("tg").unwrap()).is_err());
    }

    #[test]
    fn reads_active_owners_with_numeric_ids_and_drops_the_rest() {
        let json = json!({ "items": [
            { "id": "101", "name": "Alice Example", "email": "alice@example.org", "position": "Sales", "active": true },
            { "id": 102, "name": "", "email": "boris@example.org", "active": true },
            { "id": "103", "name": "Gone", "active": false },
            { "id": "--all", "name": "Odd" },
            { "name": "No id" },
        ]});
        assert_eq!(
            read_owners(&json),
            [
                CrmOwner {
                    id: "101".into(),
                    name: Some("Alice Example".into()),
                    email: Some("alice@example.org".into())
                },
                CrmOwner { id: "102".into(), name: None, email: Some("boris@example.org".into()) },
            ]
        );
        assert_eq!(read_owners(&json!({ "item": { "items": [{ "id": "7" }] } })).len(), 1);
    }

    #[test]
    fn the_current_owner_is_none_until_one_is_named() {
        assert_eq!(owner_of(&json!({ "item": { "owner": null } })["item"]["owner"]), None);
        let named = json!({ "id": "101", "name": "Alice Example", "email": "alice@example.org" });
        assert_eq!(owner_of(&named).map(|o| o.id), Some("101".into()));
    }

    #[test]
    fn only_a_numeric_owner_id_reaches_the_tool() {
        assert!(valid_id("123456789"));
        for bad in ["", "-1", "--owner", "12 3", "abc", &"9".repeat(MAX_ID + 1)] {
            assert!(!valid_id(bad), "{bad}");
        }
        let tool = catalog::tool("hubspot").unwrap();
        assert!(set(tool, "work", "--all").is_err());
        assert!(set(tool, "--all", "101").is_err());
    }
}
