use super::{attempt, blocking};
use crate::error::AppError;
use crate::owner;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
pub async fn owner_read() -> Result<owner::OwnerRead, AppError> {
    crate::log::command("owner_read", async move { attempt(owner::read).await }).await
}

#[tauri::command]
pub async fn owner_update(name: Option<String>, text: Option<String>, revision: Option<u32>) -> Result<(), AppError> {
    crate::log::command("owner_update", async move {
        attempt(move || owner::update(name.as_deref(), text.as_deref(), revision)).await
    })
    .await
}

#[tauri::command]
pub async fn owner_company_add(company: String, domain: Option<String>) -> Result<(), AppError> {
    crate::log::command("owner_company_add", async move {
        attempt(move || owner::add_company(&company, domain.as_deref())).await
    })
    .await
}

#[tauri::command]
pub async fn owner_company_update(reference: String, change: owner::CompanyChange) -> Result<(), AppError> {
    crate::log::command("owner_company_update", async move {
        attempt(move || owner::update_company(&reference, &change)).await
    })
    .await
}

#[tauri::command]
pub async fn owner_company_rename(reference: String, name: String) -> Result<(), AppError> {
    crate::log::command("owner_company_rename", async move { attempt(move || owner::rename(&reference, &name)).await })
        .await
}

#[tauri::command]
pub async fn owner_organizations_find(typed: String) -> Result<owner::FoundOrganizations, AppError> {
    crate::log::command("owner_organizations_find", async move { attempt(move || owner::find(&typed)).await }).await
}

/// Opens the system's file window and adds what the owner chose; `0` when he closed it. The paths never pass through
/// the interface.
#[tauri::command]
pub async fn owner_files_add(app: AppHandle, subject: String) -> Result<u32, AppError> {
    crate::log::command("owner_files_add", async move {
        let checked = subject.clone();
        attempt(move || owner::check_subject(&checked)).await?;
        let picked = blocking(move || app.dialog().file().blocking_pick_files()).await?;
        let paths: Vec<_> = picked.unwrap_or_default().into_iter().filter_map(|p| p.into_path().ok()).collect();
        if paths.is_empty() {
            return Ok(0);
        }
        attempt(move || owner::add_files(&subject, &paths)).await
    })
    .await
}

#[tauri::command]
pub async fn owner_file_remove(reference: String) -> Result<(), AppError> {
    crate::log::command("owner_file_remove", async move { attempt(move || owner::remove_file(&reference)).await }).await
}

/// Opens the system's folder window and reads what the owner chose; `None` when he closed it.
#[tauri::command]
pub async fn owner_folder_add(app: AppHandle, subject: String) -> Result<Option<owner::FolderRead>, AppError> {
    crate::log::command("owner_folder_add", async move {
        let checked = subject.clone();
        attempt(move || owner::check_subject(&checked)).await?;
        let picked = blocking(move || app.dialog().file().blocking_pick_folder()).await?;
        let Some(folder) = picked.and_then(|p| p.into_path().ok()) else { return Ok(None) };
        attempt(move || owner::import_folder(&subject, &folder).map(Some)).await
    })
    .await
}

#[tauri::command]
pub async fn owner_folder_read(subject: String, source: String) -> Result<owner::FolderRead, AppError> {
    crate::log::command("owner_folder_read", async move {
        attempt(move || owner::read_folder_again(&subject, &source)).await
    })
    .await
}
