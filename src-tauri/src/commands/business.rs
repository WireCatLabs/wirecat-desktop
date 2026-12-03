use super::attempt;
use crate::business;
use crate::error::AppError;
use crate::memory_edit;

/// The Companies tab, one page of it: companies whose name holds the words, all or one category's, or the owner's own.
#[tauri::command]
pub async fn companies_list(query: String, filter: String, page: u32) -> Result<business::CompaniesRead, AppError> {
    crate::log::command("companies_list", async move { attempt(move || business::list(&query, &filter, page)).await })
        .await
}

/// One company's page: its people, companies, deals by base stage, money, what its people wrote, files, coverage.
#[tauri::command]
pub async fn company_page(reference: String) -> Result<business::CompanyPage, AppError> {
    crate::log::command("company_page", async move { attempt(move || business::page(&reference)).await }).await
}

/// The owner undoes the merge that took `merged` into another company.
#[tauri::command]
pub async fn company_unmerge(merged: String) -> Result<(), AppError> {
    crate::log::command("company_unmerge", async move { attempt(move || business::unmerge(&merged)).await }).await
}

/// A person's companies, managers and deals with each relationship's standing.
#[tauri::command]
pub async fn person_business(reference: String) -> Result<business::PersonBusiness, AppError> {
    crate::log::command("person_business", async move { attempt(move || business::person(&reference)).await }).await
}

/// The owner confirms a relationship (`confirm`) or says it no longer holds (`end`).
#[tauri::command]
pub async fn relation_act(reference: String, action: String) -> Result<(), AppError> {
    crate::log::command("relation_act", async move {
        attempt(move || match action.as_str() {
            "confirm" => memory_edit::confirm(&reference),
            "end" => memory_edit::end(&reference),
            other => Err(format!("not an action on a relationship: {other}")),
        })
        .await
    })
    .await
}
