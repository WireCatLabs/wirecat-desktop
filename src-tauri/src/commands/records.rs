use super::{attempt, blocking};
use crate::error::AppError;
use crate::{memory_add, records_import};
use serde_json::Value;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
pub async fn records_types() -> Result<Value, AppError> {
    crate::log::command("records_types", async move { attempt(records_import::types).await }).await
}

/// Writes the template where the owner chose in the system's own window; None when they closed it.
#[tauri::command]
pub async fn records_template_save(
    app: AppHandle,
    kind: String,
    format: String,
    locale: String,
    account: Option<String>,
) -> Result<Option<String>, AppError> {
    crate::log::command("records_template_save", async move {
        let (name, text) = attempt({
            let format = format.clone();
            move || records_import::template_file(&kind, &format, &locale, account.as_deref())
        })
        .await?;
        let chosen = blocking(move || {
            app.dialog().file().set_file_name(&name).add_filter(format.to_uppercase(), &[&format]).blocking_save_file()
        })
        .await?;
        let Some(path) = chosen.and_then(|p| p.into_path().ok()) else { return Ok(None) };
        let shown = memory_add::picked_path(path.clone())?;
        attempt(move || records_import::save_template(&path, &text)).await?;
        Ok(Some(shown))
    })
    .await
}

/// Opens the system's own file window. The path is kept here, and `records_run` takes no other file.
#[tauri::command]
pub async fn records_pick_file(
    app: AppHandle,
    kept: State<'_, records_import::PickedSheet>,
) -> Result<Option<String>, AppError> {
    crate::log::command("records_pick_file", async move {
        let picked = blocking(move || {
            app.dialog().file().add_filter("CSV, JSON", &["csv", "json", "jsonl", "ndjson"]).blocking_pick_file()
        })
        .await?;
        let Some(path) = picked.and_then(|p| p.into_path().ok()) else { return Ok(None) };
        let shown = memory_add::picked_path(path.clone())?;
        *kept.0.lock().unwrap_or_else(std::sync::PoisonError::into_inner) = Some(path);
        Ok(Some(shown))
    })
    .await
}

#[tauri::command]
pub async fn records_run(
    kind: Option<String>,
    account: String,
    dry_run: bool,
    kept: State<'_, records_import::PickedSheet>,
) -> Result<records_import::Outcome, AppError> {
    let picked = kept.0.lock().unwrap_or_else(std::sync::PoisonError::into_inner).clone();
    crate::log::command("records_run", async move {
        let file = picked.ok_or("Choose a file first")?;
        attempt(move || records_import::run(&file, kind.as_deref(), &account, dry_run)).await
    })
    .await
}

/// Opens the system's own window for an export: a folder, or a file of a kind wcat reads. Kept here like the sheet.
#[tauri::command]
pub async fn records_pick_export(
    app: AppHandle,
    folder: bool,
    kept: State<'_, records_import::PickedExport>,
) -> Result<Option<String>, AppError> {
    crate::log::command("records_pick_export", async move {
        let picked = blocking(move || {
            let window = app.dialog().file();
            if folder {
                window.blocking_pick_folder()
            } else {
                window
                    .add_filter("ZIP, CSV, JSON, VCF, ICS, TXT", &records_import::EXPORT_EXTENSIONS)
                    .blocking_pick_file()
            }
        })
        .await?;
        let Some(path) = picked.and_then(|p| p.into_path().ok()) else { return Ok(None) };
        let shown = memory_add::picked_path(path.clone())?;
        *kept.0.lock().unwrap_or_else(std::sync::PoisonError::into_inner) = Some(path);
        Ok(Some(shown))
    })
    .await
}

#[tauri::command]
pub async fn records_run_export(
    account: String,
    dry_run: bool,
    me: Option<String>,
    date_order: Option<String>,
    region: Option<String>,
    kept: State<'_, records_import::PickedExport>,
) -> Result<records_import::Outcome, AppError> {
    let picked = kept.0.lock().unwrap_or_else(std::sync::PoisonError::into_inner).clone();
    crate::log::command("records_run_export", async move {
        let path = picked.ok_or("Choose an export first")?;
        let given = records_import::ExportOptions { me, date_order, region };
        attempt(move || records_import::run_export(&path, &account, dry_run, &given)).await
    })
    .await
}
