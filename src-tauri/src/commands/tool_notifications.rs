use super::attempt;
use crate::error::AppError;
use crate::tool_notifications as tn;
use serde_json::Value;
use tauri::ipc::Channel;

#[tauri::command]
pub async fn tool_notifications_unread(limit: u32) -> Result<tn::Unread, AppError> {
    crate::log::command("tool_notifications_unread", async move { attempt(move || tn::unread(limit)).await }).await
}

#[tauri::command]
pub async fn tool_notifications_list(cursor: Option<String>, limit: u32) -> Result<tn::Page, AppError> {
    crate::log::command(
        "tool_notifications_list",
        async move { attempt(move || tn::list(cursor.as_deref(), limit)).await },
    )
    .await
}

/// The owner pressed Mark read on these, or Mark all read when `ids` is `None`.
#[tauri::command]
pub async fn tool_notifications_mark_read(ids: Option<Vec<u64>>) -> Result<Value, AppError> {
    crate::log::command(
        "tool_notifications_mark_read",
        async move { attempt(move || tn::mark_read(ids.as_deref())).await },
    )
    .await
}

#[tauri::command]
pub async fn tool_notifications_retry(id: u64) -> Result<Value, AppError> {
    crate::log::command("tool_notifications_retry", async move { attempt(move || tn::retry(id)).await }).await
}

/// Async: showing a notice waits on the desktop's notification service.
#[tauri::command]
pub async fn tool_notification_notify(
    app: tauri::AppHandle,
    id: u64,
    title: String,
    body: String,
    open: String,
    on_click: Channel<u64>,
) -> Result<(), AppError> {
    attempt(move || tn::notify(&app, id, &title, &body, &open, on_click)).await
}

#[tauri::command]
pub async fn tool_notification_rules() -> Result<Value, AppError> {
    crate::log::command("tool_notification_rules", async move { attempt(tn::rules).await }).await
}

#[tauri::command]
pub async fn tool_notification_rule_show(name: String) -> Result<Value, AppError> {
    crate::log::command("tool_notification_rule_show", async move { attempt(move || tn::rule_show(&name)).await }).await
}

#[tauri::command]
pub async fn tool_notification_rule_save(
    name: String,
    body: Value,
    new: bool,
    enabled: bool,
) -> Result<Value, AppError> {
    crate::log::command("tool_notification_rule_save", async move {
        attempt(move || tn::rule_save(&name, &body, new, enabled)).await
    })
    .await
}

#[tauri::command]
pub async fn tool_notification_rule_enable(name: String, enabled: bool) -> Result<Value, AppError> {
    crate::log::command("tool_notification_rule_enable", async move {
        attempt(move || tn::rule_enable(&name, enabled)).await
    })
    .await
}

#[tauri::command]
pub async fn tool_notification_rule_delete(name: String) -> Result<Value, AppError> {
    crate::log::command("tool_notification_rule_delete", async move { attempt(move || tn::rule_delete(&name)).await })
        .await
}

#[tauri::command]
pub async fn tool_notification_rule_test(name: String) -> Result<Value, AppError> {
    crate::log::command("tool_notification_rule_test", async move { attempt(move || tn::rule_test(&name)).await }).await
}
