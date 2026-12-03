//! The Companies tab of Clients, a company's page and a person's business block (cli-private#565 §4.3): wcat's
//! `organizations list` and `context`, a person's `context`, and the `deals` and `leads` of a company or a person with
//! their base stages. Names, titles and messages are the owner's own data on his own page, never logged.
//!
//! A relationship line carries the ref a write takes: `link:<id>` for a link that holds or a CRM reported, and
//! `relationship:<id>` for an agent's proposal (`memory_edit`), because wcat numbers the two apart and the same number
//! may name both.

use crate::crm_board::{self, CrmBaseStage, CrmCard, CrmKind};
use crate::memo_cli::{Call, Failure, with_memo};
use crate::skills::body;
use crate::task_board::{self, Unusable, words};
use serde::Serialize;
use serde_json::Value;
use specta::Type;
use std::time::Duration;

const READ: Duration = Duration::from_mins(1);
/// The first wcat whose `organizations list` says `own` and takes `own:true` and `category:` (wcat 3.10.6).
pub const COMPANIES_LIST: &str = "3.10.6";
/// wcat answers at most this many organizations, by name, and has no page for them.
const LISTED: usize = 500;
const SECTION: &str = "20";
const DEALS: &str = "100";
/// A person's deals and leads read one by one for their stage; past this the page says how many more.
const PERSON_DEALS: usize = 20;
const MAX_QUERY: usize = 100;
const MAX_WORDS: usize = 6;
const CATEGORIES: [&str; 2] = ["client", "supplier"];
const FILTERS: [&str; 4] = ["all", "client", "supplier", "own"];

#[derive(Serialize, Type, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CompanyRow {
    #[serde(rename = "ref")]
    pub reference: String,
    pub name: String,
    pub own: bool,
    /// `owner` when the owner marked it, `crm` when a CRM reported it.
    pub own_by: Option<String>,
    /// `client` and `supplier`, as its relationships with the owner's own companies make it.
    pub categories: Vec<String>,
}

#[derive(Serialize, Type, Debug, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum CompaniesRead {
    Missing,
    Old {
        version: Option<String>,
        need: String,
    },
    #[serde(rename_all = "camelCase")]
    Ready {
        items: Vec<CompanyRow>,
        /// wcat answered its most: a store with more companies is not listed whole, so the page asks for a search.
        capped: bool,
    },
}

#[derive(Serialize, Type, Debug, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RelationLine {
    /// `link:<id>` or `relationship:<id>`; `None` when wcat gave neither, and then nothing can change it here.
    #[serde(rename = "ref")]
    pub reference: Option<String>,
    /// `member-of`, `reports-to`, `customer-of`, `partner-of` or `related-to`.
    pub kind: String,
    pub role: Option<String>,
    /// `proposed`, `confirmed`, `reported` or `ended`.
    pub standing: String,
    /// A job title the source gave; never a role.
    pub position: Option<String>,
    /// `<provider>:<account>` of the source that reported it.
    pub account: Option<String>,
    pub ends_at: Option<String>,
}

#[derive(Serialize, Type, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Related {
    #[serde(rename = "ref")]
    pub reference: String,
    pub name: Option<String>,
    pub lines: Vec<RelationLine>,
}

#[derive(Serialize, Type, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FinanceTotal {
    pub status: String,
    pub currency: String,
    pub rows: u32,
    pub total: String,
}

#[derive(Serialize, Type, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CompanyMoney {
    pub invoices: Vec<FinanceTotal>,
    pub payments: Vec<FinanceTotal>,
    /// Invoices and payments still proposed: the totals leave them out.
    pub unconfirmed: u32,
    /// `false` when a read stopped at the store's page, so the totals may leave rows out.
    pub complete: bool,
}

#[derive(Serialize, Type, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Touch {
    /// `message`, `mail` or `meeting`.
    pub kind: String,
    #[serde(rename = "ref")]
    pub reference: String,
    pub title: Option<String>,
    pub text: Option<String>,
    pub at: Option<String>,
}

#[derive(Serialize, Type, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FileLine {
    /// `document:<id>` or `note:<id>`.
    #[serde(rename = "ref")]
    pub reference: String,
    pub title: Option<String>,
    pub path: Option<String>,
}

#[derive(Serialize, Type, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NotRead {
    pub source: String,
    pub reason: String,
}

#[derive(Serialize, Type, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Coverage {
    /// `<provider>:<account>` of every account wcat read.
    pub accounts: Vec<String>,
    pub not_read: Vec<NotRead>,
}

#[derive(Serialize, Type, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CompanyPage {
    #[serde(rename = "ref")]
    pub reference: String,
    pub name: String,
    pub own: bool,
    pub own_by: Option<String>,
    pub categories: Vec<String>,
    pub people: Vec<Related>,
    pub people_total: u32,
    /// Companies that buy from it.
    pub customers: Vec<Related>,
    /// Companies it buys from.
    pub suppliers: Vec<Related>,
    pub partners: Vec<Related>,
    pub deals: Vec<CrmCard>,
    /// wcat has more deals or leads of it than the page read.
    pub deals_more: bool,
    /// The base stages of deals and of leads, in their order: the page groups the deals by them.
    pub deal_stages: Vec<CrmBaseStage>,
    pub lead_stages: Vec<CrmBaseStage>,
    pub money: CompanyMoney,
    pub messages: u32,
    pub mail: u32,
    pub meetings: u32,
    /// What its people wrote and the meetings they had, newest first.
    pub history: Vec<Touch>,
    pub history_total: u32,
    /// Notes and documents about it.
    pub files: Vec<FileLine>,
    pub coverage: Coverage,
}

#[derive(Serialize, Type, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PersonDeal {
    #[serde(rename = "ref")]
    pub reference: String,
    /// What wcat calls it in the person's context: its title with stage and amount.
    pub name: Option<String>,
    /// The deal or lead itself; `None` past the first few read, or when wcat could not show it.
    pub card: Option<CrmCard>,
    pub lines: Vec<RelationLine>,
}

#[derive(Serialize, Type, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PersonBusiness {
    pub organizations: Vec<Related>,
    pub reports_to: Vec<Related>,
    pub direct_reports: Vec<Related>,
    pub deals: Vec<PersonDeal>,
    pub deals_total: u32,
}

fn text(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string)
}

fn count(v: &Value) -> u32 {
    v.as_u64().and_then(|n| u32::try_from(n).ok()).unwrap_or(0)
}

fn items<'a>(v: &'a Value, path: &[&str]) -> impl Iterator<Item = &'a Value> {
    path.iter().fold(v, |v, k| &v[*k]).as_array().into_iter().flatten()
}

fn id_ref(reference: &str, prefix: &str) -> Result<String, String> {
    let ok = reference.strip_prefix(prefix).and_then(|r| r.strip_prefix(':')).is_some_and(|id| {
        !id.is_empty() && id.len() <= 15 && !id.starts_with('0') && id.bytes().all(|b| b.is_ascii_digit())
    });
    if ok { Ok(reference.to_string()) } else { Err(format!("not {prefix}: {reference}")) }
}

fn line(v: &Value) -> Option<RelationLine> {
    let reference = text(v, "link")
        .filter(|l| l.starts_with("link:"))
        .or_else(|| text(v, "proposal").map(|id| format!("relationship:{id}")));
    Some(RelationLine {
        reference,
        kind: text(v, "kind")?,
        role: text(v, "role"),
        standing: text(v, "standing")?,
        position: text(v, "position"),
        account: text(v, "account"),
        ends_at: text(v, "ends_at"),
    })
}

fn related(v: &Value) -> Option<Related> {
    Some(Related {
        reference: text(v, "ref")?,
        name: text(v, "name"),
        lines: items(v, &["roles"]).filter_map(line).collect(),
    })
}

fn related_in(v: &Value) -> Vec<Related> {
    items(v, &["items"]).filter_map(related).collect()
}

/// The words of a search, each one `name:*word*`: only letters and digits reach wcat's query, so nothing the owner types
/// reads as a field, an operator or an option.
fn name_terms(query: &str) -> Result<Vec<String>, String> {
    if query.chars().count() > MAX_QUERY {
        return Err(format!("a name to look for is at most {MAX_QUERY} characters"));
    }
    Ok(query
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .take(MAX_WORDS)
        .map(|w| format!("name:*{w}*"))
        .collect())
}

fn list_args(filter: Option<&str>, names: &[String]) -> Vec<String> {
    let mut args = words(&["organizations", "list"]);
    args.push("--".into());
    args.push("kind:company".into());
    match filter {
        Some("own") => args.push("own:true".into()),
        Some(category) => args.push(format!("category:{category}")),
        None => {}
    }
    args.extend(names.iter().cloned());
    args
}

fn row(v: &Value) -> Option<CompanyRow> {
    Some(CompanyRow {
        reference: text(v, "ref")?,
        name: text(v, "name")?,
        own: v["own"].as_bool().unwrap_or(false),
        own_by: text(v, "own_by"),
        categories: Vec::new(),
    })
}

fn refs(v: &Value) -> Vec<String> {
    items(v, &["items"]).filter_map(|o| text(o, "ref")).collect()
}

fn list_with(call: &Call, query: &str, filter: &str) -> Result<CompaniesRead, Failure> {
    if !FILTERS.contains(&filter) {
        return Err(Failure::plain(format!("not a filter of companies: {filter}")));
    }
    let names = name_terms(query).map_err(Failure::plain)?;
    let listed = call(&list_args((filter != "all").then_some(filter), &names))?;
    let mut rows: Vec<CompanyRow> = items(&listed, &["items"]).filter_map(row).collect();
    // wcat's row says no category; each one is a list of its own, read only for the companies the search keeps.
    for category in CATEGORIES {
        let holders = if filter == category {
            rows.iter().map(|r| r.reference.clone()).collect()
        } else {
            refs(&call(&list_args(Some(category), &names))?)
        };
        for r in rows.iter_mut().filter(|r| holders.contains(&r.reference)) {
            r.categories.push(category.to_string());
        }
    }
    let capped = rows.len() >= LISTED;
    Ok(CompaniesRead::Ready { items: rows, capped })
}

pub fn list(query: &str, filter: &str) -> Result<CompaniesRead, String> {
    if let Some(u) = task_board::memo_unusable(COMPANIES_LIST)? {
        return Ok(match u {
            Unusable::Missing => CompaniesRead::Missing,
            Unusable::Old { version, need } => CompaniesRead::Old { version, need },
        });
    }
    with_memo(READ, |call| list_with(call, query, filter))
}

fn totals(v: &Value) -> Vec<FinanceTotal> {
    v.as_array()
        .into_iter()
        .flatten()
        .filter_map(|t| {
            Some(FinanceTotal {
                status: text(t, "status")?,
                currency: text(t, "currency")?,
                rows: count(&t["rows"]),
                total: text(t, "total")?,
            })
        })
        .collect()
}

fn money(v: &Value) -> CompanyMoney {
    CompanyMoney {
        invoices: totals(&v["totals"]["invoices"]),
        payments: totals(&v["totals"]["payments"]),
        unconfirmed: count(&v["unconfirmed"]),
        complete: v["complete"].as_bool().unwrap_or(true),
    }
}

fn touch(v: &Value) -> Option<Touch> {
    Some(Touch {
        kind: text(v, "kind")?,
        reference: text(v, "ref")?,
        title: text(v, "title"),
        text: text(v, "text"),
        at: text(v, "at"),
    })
}

/// Notes and documents that name the company, then those that link to it, each once.
fn files(notes: &Value) -> Vec<FileLine> {
    let mut out: Vec<FileLine> = Vec::new();
    for v in items(notes, &["about"]).chain(items(notes, &["linking"])) {
        let note = v.get("note").unwrap_or(v);
        let Some(reference) = text(note, "ref") else { continue };
        if out.iter().any(|f| f.reference == reference) {
            continue;
        }
        out.push(FileLine { reference, title: text(note, "title"), path: text(note, "path") });
    }
    out
}

fn coverage(v: &Value) -> Coverage {
    Coverage {
        accounts: v["accounts"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|a| a.as_str().map(str::to_string))
            .collect(),
        not_read: items(v, &["not_read"])
            .filter_map(|n| Some(NotRead { source: text(n, "source")?, reason: text(n, "reason")? }))
            .collect(),
    }
}

fn of_company(kind: CrmKind, reference: &str) -> Vec<String> {
    let noun = match kind {
        CrmKind::Deal => "deals",
        CrmKind::Lead => "leads",
    };
    let mut args = words(&[noun, "list", "--limit", DEALS]);
    args.extend(["--".into(), format!("organization:\"{reference}\"")]);
    args
}

fn context_args(reference: &str) -> Vec<String> {
    words(&["organizations", "context", reference, "--limit", SECTION])
}

fn page_of(context: &Value, deals: &[Value; 2], stages: &[Value; 2], reference: &str) -> CompanyPage {
    let item = body(context);
    let organization = &item["organization"];
    let mut cards: Vec<CrmCard> = Vec::new();
    let mut deals_more = false;
    for list in deals {
        cards.extend(items(list, &["items"]).filter_map(crm_board::card));
        deals_more |= list["page"]["has_more"].as_bool().unwrap_or(false);
    }
    CompanyPage {
        reference: reference.to_string(),
        name: text(organization, "name").unwrap_or_else(|| reference.to_string()),
        own: organization["own"].as_bool().unwrap_or(false),
        own_by: text(organization, "own_by"),
        categories: item["categories"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|c| c.as_str().map(str::to_string))
            .collect(),
        people: related_in(&item["people"]),
        people_total: count(&item["people"]["total"]),
        customers: related_in(&item["customers"]),
        suppliers: related_in(&item["suppliers"]),
        partners: related_in(&item["partners"]),
        deals: cards,
        deals_more,
        deal_stages: crm_board::base_stages(&stages[0]),
        lead_stages: crm_board::base_stages(&stages[1]),
        money: money(&item["money"]),
        messages: count(&item["communications"]["messages"]),
        mail: count(&item["communications"]["mail"]),
        meetings: count(&item["communications"]["meetings"]),
        history: items(&item["history"], &["items"]).filter_map(touch).collect(),
        history_total: count(&item["history"]["total"]),
        files: files(&item["notes"]),
        coverage: coverage(&item["coverage"]),
    }
}

fn page_with(call: &Call, reference: &str) -> Result<CompanyPage, Failure> {
    let reference = id_ref(reference, "organization").map_err(Failure::plain)?;
    let context = call(&context_args(&reference))?;
    let deals = [call(&of_company(CrmKind::Deal, &reference))?, call(&of_company(CrmKind::Lead, &reference))?];
    let stages = [call(&crm_board::stages_args(CrmKind::Deal))?, call(&crm_board::stages_args(CrmKind::Lead))?];
    Ok(page_of(&context, &deals, &stages, &reference))
}

pub fn page(reference: &str) -> Result<CompanyPage, String> {
    with_memo(READ, |call| page_with(call, reference))
}

fn show_args(reference: &str) -> Option<Vec<String>> {
    let noun = if id_ref(reference, "deal").is_ok() {
        "deals"
    } else if id_ref(reference, "lead").is_ok() {
        "leads"
    } else {
        return None;
    };
    Some(words(&[noun, "show", reference]))
}

fn person_deal(call: &Call, v: &Value, read: bool) -> Option<PersonDeal> {
    let reference = text(v, "ref")?;
    let card = if read {
        show_args(&reference).and_then(|args| call(&args).ok()).and_then(|shown| crm_board::card(body(&shown)))
    } else {
        None
    };
    Some(PersonDeal { name: text(v, "name"), card, lines: items(v, &["roles"]).filter_map(line).collect(), reference })
}

fn business_with(call: &Call, reference: &str) -> Result<PersonBusiness, Failure> {
    let reference = id_ref(reference, "person").map_err(Failure::plain)?;
    let context = call(&words(&["context", &reference]))?;
    let business = &body(&context)["business"];
    let deals = items(business, &["deals", "items"])
        .enumerate()
        .filter_map(|(at, v)| person_deal(call, v, at < PERSON_DEALS))
        .collect();
    Ok(PersonBusiness {
        organizations: related_in(&business["organizations"]),
        reports_to: related_in(&business["reports_to"]),
        direct_reports: related_in(&business["direct_reports"]),
        deals,
        deals_total: count(&business["deals"]["total"]),
    })
}

pub fn person(reference: &str) -> Result<PersonBusiness, String> {
    with_memo(READ, |call| business_with(call, reference))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::Mutex;

    /// wcat 3.10.10's `organizations context organization:1 --json` on a throwaway store, trimmed; names made up.
    fn context() -> Value {
        json!({"item": {
            "organization": {"id": "1", "ref": "organization:1", "kind": "company", "name": "Acme Test Ltd",
                             "scope": "work", "sector": null, "own": false, "own_by": null},
            "categories": ["client"],
            "people": {"items": [
                {"ref": "person:2", "name": "Alice Example", "roles": [
                    {"link": "link:3", "kind": "member-of", "role": "employee", "standing": "confirmed",
                     "position": "Head of procurement"}]},
                {"ref": "person:3", "name": "Bob Example", "roles": [
                    {"proposal": "3", "kind": "member-of", "role": "manager", "standing": "proposed"}]},
                {"ref": "person:4", "name": "Carol Example", "roles": [
                    {"link": "link:9", "kind": "member-of", "role": null, "standing": "reported",
                     "account": "bitrix24:acme-test.org", "position": "CEO"}]}
            ], "total": 3, "has_more": false, "next": null},
            "customers": {"items": [], "total": 0, "has_more": false, "next": null},
            "suppliers": {"items": [{"ref": "organization:2", "name": "Northwind Test", "roles": [
                {"link": "link:5", "kind": "customer-of", "role": null, "standing": "confirmed"}]}],
                "total": 1, "has_more": false, "next": null},
            "partners": {"items": [], "total": 0, "has_more": false, "next": null},
            "deals": {"items": [], "total": 2, "has_more": false, "next": null},
            "money": {"invoices": {"items": [], "total": 0, "has_more": false, "next": null},
                      "payments": {"items": [], "total": 0, "has_more": false, "next": null},
                      "totals": {"invoices": [{"status": "paid", "currency": "EUR", "rows": 2, "total": "2400.00"}],
                                 "payments": []},
                      "unconfirmed": 1, "complete": true},
            "communications": {"messages": 12, "mail": 3, "meetings": 1, "has_more": false},
            "history": {"items": [
                {"kind": "mail", "ref": "mail:7", "title": "Renewal terms", "at": "2026-12-01T09:00:00.000Z",
                 "people": ["person:2"], "text": "Please find the terms attached."}],
                "total": 4, "has_more": true, "next": null},
            "tasks": {"items": [], "total": 0, "has_more": false, "next": null},
            "coverage": {"accounts": ["email:work"], "not_read": [
                {"source": "events", "reason": "no calendar account in the accounts read"}]},
            "notes": {"subject": "organization:1", "name": null,
                      "about": [{"ref": "document:4", "title": "Acme contract", "path": "/docs/acme.pdf"}],
                      "linking": [{"note": {"ref": "document:4", "title": "Acme contract"}},
                                  {"note": {"ref": "note:8", "title": "Call notes"}}],
                      "through_notes": [], "waiting": [], "has_more": false},
            "tags": []
        }})
    }

    /// `deals list organization:"organization:1"`, one row; the lead list is empty.
    fn deals() -> Value {
        json!({"items": [{"id": "1", "ref": "deal:1", "kind": "deal", "title": "Acme renewal", "pipeline": "pipeline:2",
            "pipeline_name": "Sales", "stage": "Proposal", "base_stage": {"ref": "stage:3", "name": "Proposal"},
            "status": "open", "organization": {"ref": "organization:1", "name": "Acme Test Ltd", "owner": false},
            "currency": "EUR", "amount": "12000.00", "close_date": null, "closed_date": null, "closed_reason": null,
            "account": null, "people": [{"ref": "person:2", "name": "Alice Example", "owner": false, "role": "contact"}],
            "project_name": null, "created_at": "2026-12-02T23:35:19.770Z", "updated_at": "2026-12-02T23:35:19.770Z"}],
            "page": {"mode": "page", "limit": 100, "has_more": false}})
    }

    fn stages() -> Value {
        json!({"item": {"kind": "deal", "pipeline": null, "stages": [
            {"ref": "stage:1", "name": "New", "position": 1, "outcome": "open", "open": 0, "mapped": 1},
            {"ref": "stage:3", "name": "Proposal", "position": 2, "outcome": "open", "open": 1, "mapped": 1},
            {"ref": "stage:5", "name": "Won", "position": 3, "outcome": "won", "open": 0, "mapped": 1}],
            "unsorted": {"open": 0, "stages": 0}}})
    }

    #[test]
    fn a_company_page_keeps_people_by_standing_deals_by_base_stage_money_and_coverage() {
        let empty = json!({"items": [], "page": {"has_more": true}});
        let page = page_of(&context(), &[deals(), empty], &[stages(), stages()], "organization:1");
        assert_eq!(page.name, "Acme Test Ltd");
        assert_eq!(page.categories, ["client"]);
        let lines: Vec<_> = page.people.iter().map(|p| p.lines[0].clone()).collect();
        assert_eq!(lines[0].reference.as_deref(), Some("link:3"));
        assert_eq!(lines[0].position.as_deref(), Some("Head of procurement"));
        assert_eq!(lines[1].reference.as_deref(), Some("relationship:3"), "a proposal is decided through review");
        assert_eq!(lines[2].standing, "reported");
        assert_eq!(lines[2].account.as_deref(), Some("bitrix24:acme-test.org"));
        assert_eq!(page.suppliers[0].lines[0].kind, "customer-of");
        assert_eq!(page.deals[0].base_stage.as_ref().map(|b| b.name.as_str()), Some("Proposal"));
        assert!(page.deals_more, "the lead list said it has more");
        assert_eq!(page.deal_stages.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(), ["New", "Proposal", "Won"]);
        assert_eq!(page.money.invoices[0].total, "2400.00");
        assert_eq!(page.money.unconfirmed, 1);
        assert_eq!((page.messages, page.mail, page.meetings), (12, 3, 1));
        assert_eq!(page.history[0].title.as_deref(), Some("Renewal terms"));
        assert_eq!(page.history_total, 4);
        assert_eq!(page.files.iter().map(|f| f.reference.as_str()).collect::<Vec<_>>(), ["document:4", "note:8"]);
        assert_eq!(page.coverage.not_read[0].source, "events");
    }

    #[test]
    fn a_company_page_asks_wcat_for_its_context_deals_leads_and_base_stages() {
        let seen = Mutex::new(Vec::new());
        let call = |args: &[String]| -> Result<Value, Failure> {
            seen.lock().unwrap().push(args.join(" "));
            Ok(match args[0].as_str() {
                "organizations" => context(),
                "stages" => stages(),
                _ => deals(),
            })
        };
        page_with(&call, "organization:1").unwrap();
        assert_eq!(
            *seen.lock().unwrap(),
            [
                "organizations context organization:1 --limit 20 --json --no-record",
                "deals list --limit 100 --json --no-record -- organization:\"organization:1\"",
                "leads list --limit 100 --json --no-record -- organization:\"organization:1\"",
                "stages show deal --json --no-record",
                "stages show lead --json --no-record",
            ]
        );
        for bad in ["1", "organization:", "organization:01", "organization:1 --yes", "person:1"] {
            assert!(page_with(&call, bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn the_list_marks_categories_from_their_own_reads_and_keeps_typed_words_out_of_the_query() {
        let seen = Mutex::new(Vec::new());
        let call = |args: &[String]| -> Result<Value, Failure> {
            seen.lock().unwrap().push(args.join(" "));
            let query = args.join(" ");
            Ok(if query.contains("category:client") {
                json!({"items": [{"ref": "organization:1"}]})
            } else if query.contains("category:supplier") {
                json!({"items": []})
            } else {
                json!({"items": [
                    {"id": "1", "ref": "organization:1", "kind": "company", "name": "Acme Test Ltd", "own": false,
                     "own_by": null},
                    {"id": "2", "ref": "organization:2", "kind": "company", "name": "Northwind Test", "own": true,
                     "own_by": "owner"}]})
            })
        };
        let CompaniesRead::Ready { items, capped } = list_with(&call, "acme te\"st) --yes", "all").unwrap() else {
            panic!("ready")
        };
        assert!(!capped);
        assert_eq!(items[0].categories, ["client"]);
        assert!(items[1].own && items[1].categories.is_empty());
        assert_eq!(
            seen.lock().unwrap()[0],
            "organizations list --json --no-record -- kind:company name:*acme* name:*te* name:*st* name:*yes*"
        );
        assert_eq!(
            seen.lock().unwrap()[1],
            "organizations list --json --no-record -- kind:company category:client name:*acme* name:*te* name:*st* \
             name:*yes*"
        );
        assert!(list_with(&call, "", "everything").is_err());
    }

    #[test]
    fn a_category_filter_is_its_own_read_and_marks_every_row_it_lists() {
        let seen = Mutex::new(Vec::new());
        let call = |args: &[String]| -> Result<Value, Failure> {
            seen.lock().unwrap().push(args.join(" "));
            Ok(json!({"items": [{"ref": "organization:1", "name": "Acme Test Ltd", "own": false}]}))
        };
        let CompaniesRead::Ready { items, .. } = list_with(&call, "", "supplier").unwrap() else { panic!("ready") };
        assert_eq!(items[0].categories, ["client", "supplier"]);
        assert_eq!(seen.lock().unwrap().len(), 2, "the supplier list is not read twice");
        list_with(&call, "", "own").unwrap();
        assert!(seen.lock().unwrap()[2].ends_with("-- kind:company own:true"));
    }

    #[test]
    fn a_person_s_deals_carry_their_roles_and_the_deal_read_one_by_one() {
        let seen = Mutex::new(Vec::new());
        let call = |args: &[String]| -> Result<Value, Failure> {
            seen.lock().unwrap().push(args.join(" "));
            Ok(match args[0].as_str() {
                "context" => json!({"item": {"business": {
                    "organizations": {"items": [{"ref": "organization:1", "name": "Acme Test Ltd", "roles": [
                        {"link": "link:3", "kind": "member-of", "role": "employee", "standing": "confirmed"}],
                        "categories": ["client"]}], "total": 1},
                    "reports_to": {"items": [], "total": 0},
                    "direct_reports": {"items": [], "total": 0},
                    "deals": {"items": [
                        {"ref": "deal:1", "name": "Acme renewal · Proposal, 12 000.00 EUR", "roles": [
                            {"link": "link:1", "kind": "related-to", "role": "contact", "standing": "confirmed"}]},
                        {"ref": "lead:4", "name": "Second office", "roles": [
                            {"proposal": "7", "kind": "related-to", "role": "influencer", "standing": "proposed"}]}],
                        "total": 2},
                    "projects": {"items": [], "total": 0}, "categories": []}}}),
                "deals" => json!({"item": deals()["items"][0].clone()}),
                _ => Err(Failure::plain("no lead 4"))?,
            })
        };
        let b = business_with(&call, "person:2").unwrap();
        assert_eq!(
            *seen.lock().unwrap(),
            [
                "context person:2 --json --no-record",
                "deals show deal:1 --json --no-record",
                "leads show lead:4 --json --no-record"
            ]
        );
        assert_eq!(b.organizations[0].lines[0].role.as_deref(), Some("employee"));
        assert_eq!(b.deals[0].card.as_ref().map(|c| c.stage.as_str()), Some("Proposal"));
        assert!(b.deals[1].card.is_none(), "a deal wcat cannot show keeps its line");
        assert_eq!(b.deals[1].lines[0].reference.as_deref(), Some("relationship:7"));
        assert_eq!(b.deals_total, 2);
        assert!(business_with(&call, "organization:2").is_err());
    }
}
