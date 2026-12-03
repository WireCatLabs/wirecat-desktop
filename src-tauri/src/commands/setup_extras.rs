use super::{attempt, known_tool};
use crate::error::AppError;
use crate::{crm_owner, drive_folders, mail_rules, zoom_app};

/// zm's own description of the Zoom app to make before signing in.
#[tauri::command]
pub async fn zoom_app_setup(id: String) -> Result<zoom_app::ZoomAppAnswer, AppError> {
    crate::log::command("zoom_app_setup", async move {
        let tool = known_tool(&id)?;
        attempt(move || zoom_app::setup(tool)).await
    })
    .await
}

/// One level of the profile's folders (Drive, Yandex Disk) or pages and databases (Notion); `parent` is a folder id,
/// `shared-with-me` or ydisk's `disk:/…` path, `cursor` the last page's `next_cursor`.
#[tauri::command]
pub async fn drive_folders_browse(
    id: String,
    profile: String,
    parent: Option<String>,
    cursor: Option<String>,
) -> Result<drive_folders::FolderLevel, AppError> {
    crate::log::command("drive_folders_browse", async move {
        let tool = known_tool(&id)?;
        attempt(move || drive_folders::browse(tool, &profile, parent.as_deref(), cursor.as_deref())).await
    })
    .await
}

#[tauri::command]
pub async fn drive_folder_add(
    id: String,
    profile: String,
    folder: String,
) -> Result<drive_folders::FolderAdded, AppError> {
    crate::log::command("drive_folder_add", async move {
        let tool = known_tool(&id)?;
        attempt(move || drive_folders::add(tool, &profile, &folder)).await
    })
    .await
}

/// The folders the profile's sync imports, named when a sync has copied them.
#[tauri::command]
pub async fn drive_folders_chosen(id: String, profile: String) -> Result<drive_folders::ChosenFolders, AppError> {
    crate::log::command("drive_folders_chosen", async move {
        let tool = known_tool(&id)?;
        attempt(move || drive_folders::chosen(tool, &profile)).await
    })
    .await
}

#[tauri::command]
pub async fn drive_folder_remove(
    id: String,
    profile: String,
    folder: String,
) -> Result<drive_folders::FolderRemoved, AppError> {
    crate::log::command("drive_folder_remove", async move {
        let tool = known_tool(&id)?;
        attempt(move || drive_folders::remove(tool, &profile, &folder)).await
    })
    .await
}

/// Google Docs named like Meet transcripts or Gemini notes, in the profile's Drive or shared with it: how many, and
/// the newest names.
#[tauri::command]
pub async fn drive_transcripts_find(id: String, profile: String) -> Result<drive_folders::TranscriptsFound, AppError> {
    crate::log::command("drive_transcripts_find", async move {
        let tool = known_tool(&id)?;
        attempt(move || drive_folders::transcripts(tool, &profile)).await
    })
    .await
}

/// The CRM account's active owners, for the owner to say which one is them.
#[tauri::command]
pub async fn crm_owners_list(id: String, profile: String) -> Result<crm_owner::CrmOwners, AppError> {
    crate::log::command("crm_owners_list", async move {
        let tool = known_tool(&id)?;
        attempt(move || crm_owner::list(tool, &profile)).await
    })
    .await
}

/// The owner the profile names, or none yet.
#[tauri::command]
pub async fn crm_owner_show(id: String, profile: String) -> Result<crm_owner::CrmOwnerShown, AppError> {
    crate::log::command("crm_owner_show", async move {
        let tool = known_tool(&id)?;
        attempt(move || crm_owner::shown(tool, &profile)).await
    })
    .await
}

#[tauri::command]
pub async fn crm_owner_set(id: String, profile: String, owner: String) -> Result<crm_owner::CrmOwnerSaved, AppError> {
    crate::log::command("crm_owner_set", async move {
        let tool = known_tool(&id)?;
        attempt(move || crm_owner::set(tool, &profile, &owner)).await
    })
    .await
}

/// One page of a mailbox's rules, read only; `query` keeps the rules that have every word of it.
#[tauri::command]
pub async fn mail_rules_list(
    id: String,
    profile: String,
    page: u32,
    limit: u32,
    query: Option<String>,
) -> Result<mail_rules::MailRules, AppError> {
    crate::log::command("mail_rules_list", async move {
        let tool = known_tool(&id)?;
        attempt(move || mail_rules::list(tool, &profile, page, limit, query.as_deref().unwrap_or_default())).await
    })
    .await
}
