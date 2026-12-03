//! The Companies tab of Clients, a company's page and a person's business block (cli-private#565 §4.3): wcat's
//! `organizations list` and `context`, a person's `context`, and the `deals` and `leads` of a company or a person with
//! their base stages. Names, titles and messages are the owner's own data on his own page, never logged.
//!
//! A relationship line carries the ref a write takes: `link:<id>` for a link that holds or a CRM reported, and
//! `relationship:<id>` for an agent's proposal (`memory_edit`), because wcat numbers the two apart and the same number
//! may name both.

use crate::crm_board::{self, CrmBaseStage, CrmCard, CrmKind};
use crate::error::AppError;
use crate::memo_cli::{Call, Failure, with_memo};
use crate::skills::body;
use crate::task_board::{self, Unusable, with_query, words};
use serde::Serialize;
use serde_json::Value;
use specta::Type;
use std::time::Duration;

const READ: Duration = Duration::from_mins(1);
/// The first wcat whose `organizations list` pages and says each company's categories, whose `show` lists merges and
/// sources, whose `deals list` takes `person:`, and that has `organizations unmerge` (wcat 3.10.14, wirecat#1003).
pub const COMPANIES: &str = "3.10.14";
const PAGE: &str = "100";
const SECTION: &str = "20";
const DEALS: &str = "100";
const MAX_QUERY: usize = 100;
const MAX_WORDS: usize = 6;
const FILTERS: [&str; 6] = ["all", "client", "supplier", "partner", "employer", "own"];

#[derive(Serialize, Type, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CompanyRow {
    #[serde(rename = "ref")]
    pub reference: String,
    pub name: String,
    pub own: bool,
    /// `owner` when the owner marked it, `crm` when a CRM reported it.
    pub own_by: Option<String>,
    /// `client`, `supplier`, `partner` and `employer`, as its relationships with the owner's own companies make it.
    pub categories: Vec<String>,
    /// Its website and mail domains, tax ids and registration numbers.
    pub identifiers: Vec<String>,
    pub people: u32,
    pub open_deals: u32,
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
        /// wcat has another page after this one.
        more: bool,
    },
}

/// Another company merged into this one, by wcat or by the owner.
#[derive(Serialize, Type, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CompanyMerge {
    /// The company that was merged in: `organizations unmerge` takes it, not the kept one.
    pub merged: String,
    pub name: Option<String>,
    /// `domain`, `tax-id`, `registration`, `name+person`, `name+phone` or `owner`.
    pub method: String,
    /// wcat's own words for why.
    pub reason: Option<String>,
    /// `owner`, or who else merged them.
    pub author: Option<String>,
    pub at: Option<String>,
    /// Set once the merge was taken back; the line stays as history.
    pub undone_at: Option<String>,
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
    /// `<provider>:<account>` of every account whose records make up the company.
    pub sources: Vec<String>,
    /// Merges into this company, newest last as wcat lists them; undone ones included.
    pub merges: Vec<CompanyMerge>,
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
    /// The deal or lead itself, from the person's deal and lead lists; `None` when those lists leave it out.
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

fn list_args(filter: &str, names: Vec<String>, page: u32) -> Vec<String> {
    let mut args = words(&["organizations", "list", "--limit", PAGE, "--page", &page.to_string()]);
    args.push("--".into());
    args.push("kind:company".into());
    match filter {
        "all" => {}
        "own" => args.push("own:true".into()),
        category => args.push(format!("category:{category}")),
    }
    args.extend(names);
    args
}

fn strings(v: &Value) -> Vec<String> {
    v.as_array().into_iter().flatten().filter_map(|s| s.as_str().map(str::to_string)).collect()
}

fn row(v: &Value) -> Option<CompanyRow> {
    Some(CompanyRow {
        reference: text(v, "ref")?,
        name: text(v, "name")?,
        own: v["own"].as_bool().unwrap_or(false),
        own_by: text(v, "own_by"),
        categories: strings(&v["categories"]),
        identifiers: strings(&v["identifiers"]),
        people: count(&v["people"]),
        open_deals: count(&v["open_deals"]),
    })
}

fn list_with(call: &Call, query: &str, filter: &str, page: u32) -> Result<CompaniesRead, Failure> {
    if !FILTERS.contains(&filter) {
        return Err(Failure::plain(format!("not a filter of companies: {filter}")));
    }
    let names = name_terms(query).map_err(Failure::plain)?;
    let listed = call(&list_args(filter, names, page.max(1)))?;
    Ok(CompaniesRead::Ready {
        items: items(&listed, &["items"]).filter_map(row).collect(),
        more: listed["page"]["has_more"].as_bool().unwrap_or(false),
    })
}

pub fn list(query: &str, filter: &str, page: u32) -> Result<CompaniesRead, String> {
    if let Some(u) = task_board::memo_unusable(COMPANIES)? {
        return Ok(match u {
            Unusable::Missing => CompaniesRead::Missing,
            Unusable::Old { version, need } => CompaniesRead::Old { version, need },
        });
    }
    with_memo(READ, |call| list_with(call, query, filter, page))
}

/// A company's page and a person's deals read what only wcat 3.10.14 answers; an older one is said to be too old, so
/// the page offers its update rather than wcat's refusal of a field it does not know.
fn usable() -> Result<(), AppError> {
    match task_board::memo_unusable(COMPANIES)? {
        None => Ok(()),
        Some(Unusable::Missing) => Err(AppError::NotInstalled("wcat is not installed".into())),
        Some(Unusable::Old { version, need }) => Err(AppError::TooOld(format!(
            "wcat {} is older than {need}, the first that shows this",
            version.as_deref().unwrap_or("here")
        ))),
    }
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
        accounts: strings(&v["accounts"]),
        not_read: items(v, &["not_read"])
            .filter_map(|n| Some(NotRead { source: text(n, "source")?, reason: text(n, "reason")? }))
            .collect(),
    }
}

/// The deals or leads of a company or a person: `reference` is checked, and the field is the part before its colon.
fn deals_of(kind: CrmKind, reference: &str) -> Vec<String> {
    let noun = match kind {
        CrmKind::Deal => "deals",
        CrmKind::Lead => "leads",
    };
    let field = reference.split(':').next().unwrap_or_default();
    with_query(&[noun, "list", "--limit", DEALS], &format!("{field}:\"{reference}\""))
}

/// `show` also lists a merge that took this company into another and was undone since; only merges into it belong here.
fn merges(shown: &Value, reference: &str) -> Vec<CompanyMerge> {
    items(shown, &["merges"])
        .filter(|m| m["organization"].as_str() == Some(reference))
        .filter_map(|m| {
            Some(CompanyMerge {
                merged: text(m, "merged")?,
                name: text(m, "merged_name"),
                method: text(m, "method")?,
                reason: text(m, "reason"),
                author: text(m, "author"),
                at: text(m, "at"),
                undone_at: text(m, "undone_at"),
            })
        })
        .collect()
}

fn context_args(reference: &str) -> Vec<String> {
    words(&["organizations", "context", reference, "--limit", SECTION])
}

fn page_of(context: &Value, shown: &Value, deals: &[Value; 2], stages: &[Value; 2], reference: &str) -> CompanyPage {
    let item = body(context);
    let shown = body(shown);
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
        categories: strings(&item["categories"]),
        sources: strings(&shown["sources"]),
        merges: merges(shown, reference),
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
    let shown = call(&words(&["organizations", "show", &reference]))?;
    let deals = [call(&deals_of(CrmKind::Deal, &reference))?, call(&deals_of(CrmKind::Lead, &reference))?];
    let stages = [call(&crm_board::stages_args(CrmKind::Deal))?, call(&crm_board::stages_args(CrmKind::Lead))?];
    Ok(page_of(&context, &shown, &deals, &stages, &reference))
}

pub fn page(reference: &str) -> Result<CompanyPage, AppError> {
    usable()?;
    Ok(with_memo(READ, |call| page_with(call, reference))?)
}

fn unmerge_with(call: &Call, merged: &str) -> Result<(), Failure> {
    let merged = id_ref(merged, "organization").map_err(Failure::plain)?;
    call(&words(&["organizations", "unmerge", &merged, "--from-app"])).map(drop)
}

/// The owner takes back the merge that took `merged` into another company; wcat refuses while that one is merged on.
pub fn unmerge(merged: &str) -> Result<(), AppError> {
    usable()?;
    Ok(with_memo(READ, |call| unmerge_with(call, merged))?)
}

fn person_deal(v: &Value, cards: &mut Vec<CrmCard>) -> Option<PersonDeal> {
    let reference = text(v, "ref")?;
    let card = cards.iter().position(|c| c.reference == reference).map(|at| cards.swap_remove(at));
    Some(PersonDeal { name: text(v, "name"), card, lines: items(v, &["roles"]).filter_map(line).collect(), reference })
}

fn business_with(call: &Call, reference: &str) -> Result<PersonBusiness, Failure> {
    let reference = id_ref(reference, "person").map_err(Failure::plain)?;
    let context = call(&words(&["context", &reference]))?;
    let business = &body(&context)["business"];
    let mut cards: Vec<CrmCard> = Vec::new();
    for kind in [CrmKind::Deal, CrmKind::Lead] {
        cards.extend(items(&call(&deals_of(kind, &reference))?, &["items"]).filter_map(crm_board::card));
    }
    let deals = items(business, &["deals", "items"]).filter_map(|v| person_deal(v, &mut cards)).collect();
    Ok(PersonBusiness {
        organizations: related_in(&business["organizations"]),
        reports_to: related_in(&business["reports_to"]),
        direct_reports: related_in(&business["direct_reports"]),
        deals,
        deals_total: count(&business["deals"]["total"]),
    })
}

pub fn person(reference: &str) -> Result<PersonBusiness, AppError> {
    usable()?;
    Ok(with_memo(READ, |call| business_with(call, reference))?)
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

    /// wcat 3.10.15's `organizations show organization:1 --json` on a throwaway store, trimmed: one merge into it held,
    /// one undone, and the undone merge that once took it into organization:3.
    fn show() -> Value {
        json!({"item": {"id": "1", "ref": "organization:1", "kind": "company", "name": "Acme Test Ltd",
            "identifiers": ["acme-test.org"], "people": 3, "open_deals": 1,
            "sources": ["bitrix24:acme-test.org", "hubspot:4411"],
            "merges": [
                {"organization": "organization:3", "merged": "organization:1", "merged_name": "Acme Test Ltd",
                 "method": "owner", "reason": "the owner merged them", "evidence": null, "author": "owner",
                 "at": "2026-12-03T13:41:58.870Z", "undone_at": "2026-12-03T13:42:00.322Z"},
                {"organization": "organization:1", "merged": "organization:2", "merged_name": "Acme Test",
                 "method": "domain", "reason": "both hold acme-test.org", "evidence": {"domain": "acme-test.org"},
                 "author": "wirecat", "at": "2026-12-03T13:37:49.647Z", "undone_at": null},
                {"organization": "organization:1", "merged": "organization:4", "merged_name": "ACME",
                 "method": "owner", "reason": "the owner merged them", "evidence": null, "author": "owner",
                 "at": "2026-12-03T13:38:00.000Z", "undone_at": "2026-12-03T13:39:00.000Z"}]}})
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
        let page = page_of(&context(), &show(), &[deals(), empty], &[stages(), stages()], "organization:1");
        assert_eq!(page.name, "Acme Test Ltd");
        assert_eq!(page.categories, ["client"]);
        assert_eq!(page.sources, ["bitrix24:acme-test.org", "hubspot:4411"]);
        let merged: Vec<_> = page.merges.iter().map(|m| (m.merged.as_str(), m.undone_at.is_some())).collect();
        assert_eq!(merged, [("organization:2", false), ("organization:4", true)], "not the merge that took it away");
        assert_eq!(page.merges[0].method, "domain");
        assert_eq!(page.merges[0].author.as_deref(), Some("wirecat"));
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
            Ok(match (args[0].as_str(), args[1].as_str()) {
                ("organizations", "context") => context(),
                ("organizations", _) => show(),
                ("stages", _) => stages(),
                _ => deals(),
            })
        };
        page_with(&call, "organization:1").unwrap();
        assert_eq!(
            *seen.lock().unwrap(),
            [
                "organizations context organization:1 --limit 20 --json --no-record",
                "organizations show organization:1 --json --no-record",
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
    fn the_list_is_one_read_per_page_with_wcat_s_categories_and_keeps_typed_words_out_of_the_query() {
        let seen = Mutex::new(Vec::new());
        // wcat 3.10.15's `organizations list --limit 100 --page 2 --json`, trimmed; names made up.
        let call = |args: &[String]| -> Result<Value, Failure> {
            seen.lock().unwrap().push(args.join(" "));
            Ok(json!({"items": [
                {"id": "1", "ref": "organization:1", "kind": "company", "name": "Acme Test Ltd", "own": false,
                 "own_by": null, "identifiers": ["acme-test.org"], "people": 3, "open_deals": 1,
                 "categories": ["client", "partner"]},
                {"id": "2", "ref": "organization:2", "kind": "company", "name": "Northwind Test", "own": true,
                 "own_by": "owner", "identifiers": [], "people": 0, "open_deals": 0, "categories": []}],
                "page": {"mode": "page", "limit": 100, "has_more": true, "next_page": 3}}))
        };
        let CompaniesRead::Ready { items, more } = list_with(&call, "acme te\"st) --yes", "all", 2).unwrap() else {
            panic!("ready")
        };
        assert!(more);
        assert_eq!(items[0].categories, ["client", "partner"]);
        assert_eq!(items[0].identifiers, ["acme-test.org"]);
        assert_eq!((items[0].people, items[0].open_deals), (3, 1));
        assert!(items[1].own && items[1].categories.is_empty());
        list_with(&call, "", "employer", 0).unwrap();
        list_with(&call, "", "own", 1).unwrap();
        assert_eq!(
            *seen.lock().unwrap(),
            [
                "organizations list --limit 100 --page 2 --json --no-record -- kind:company name:*acme* name:*te* \
                 name:*st* name:*yes*",
                "organizations list --limit 100 --page 1 --json --no-record -- kind:company category:employer",
                "organizations list --limit 100 --page 1 --json --no-record -- kind:company own:true",
            ]
        );
        assert!(list_with(&call, "", "everything", 1).is_err());
    }

    #[test]
    fn an_undo_names_the_merged_company_as_the_owner_s_own_act() {
        let seen = Mutex::new(Vec::new());
        let call = |args: &[String]| -> Result<Value, Failure> {
            seen.lock().unwrap().push(args.join(" "));
            Ok(json!({"item": {"organization": "organization:1", "merged": "organization:2"}}))
        };
        unmerge_with(&call, "organization:2").unwrap();
        assert_eq!(*seen.lock().unwrap(), ["organizations unmerge organization:2 --from-app --json --no-record"]);
        for bad in ["2", "organization:02", "organization:2 --yes", "person:2"] {
            assert!(unmerge_with(&call, bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn a_person_s_deals_carry_their_roles_and_the_card_from_their_deal_and_lead_lists() {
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
                "deals" => deals(),
                _ => json!({"items": [], "page": {"mode": "page", "limit": 100, "has_more": false}}),
            })
        };
        let b = business_with(&call, "person:2").unwrap();
        assert_eq!(
            *seen.lock().unwrap(),
            [
                "context person:2 --json --no-record",
                "deals list --limit 100 --json --no-record -- person:\"person:2\"",
                "leads list --limit 100 --json --no-record -- person:\"person:2\"",
            ]
        );
        assert_eq!(b.organizations[0].lines[0].role.as_deref(), Some("employee"));
        assert_eq!(b.deals[0].card.as_ref().map(|c| c.stage.as_str()), Some("Proposal"));
        assert!(b.deals[1].card.is_none(), "a deal the lists leave out keeps its line");
        assert_eq!(b.deals[1].lines[0].reference.as_deref(), Some("relationship:7"));
        assert_eq!(b.deals_total, 2);
        assert!(business_with(&call, "organization:2").is_err());
    }
}
