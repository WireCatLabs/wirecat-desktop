use super::attempt;
use crate::error::AppError;
use crate::{recordings, speech};
use serde_json::Value;

#[tauri::command]
pub async fn speech_status() -> Result<speech::Speech, AppError> {
    crate::log::command("speech_status", async move { attempt(speech::status).await }).await
}

/// Sent only from Settings, where the owner chose; wcat answers with the whole new setting.
#[tauri::command]
pub async fn speech_set(choice: speech::SpeechChoice) -> Result<speech::SpeechSetting, AppError> {
    crate::log::command("speech_set", async move { attempt(move || speech::set(&choice)).await }).await
}

#[tauri::command]
pub async fn speech_unset() -> Result<speech::SpeechSetting, AppError> {
    crate::log::command("speech_unset", async move { attempt(speech::unset).await }).await
}

/// The key arrives from the Settings field and leaves only on wcat's stdin; it is never answered back or logged.
#[tauri::command]
pub async fn speech_key_set(origin: String, key: String) -> Result<speech::SpeechKey, AppError> {
    crate::log::command("speech_key_set", async move { attempt(move || speech::key_set(&origin, &key)).await }).await
}

#[tauri::command]
pub async fn speech_key_remove(origin: String) -> Result<speech::SpeechKeyRemoved, AppError> {
    crate::log::command("speech_key_remove", async move { attempt(move || speech::key_remove(&origin)).await }).await
}

#[tauri::command]
pub async fn recordings_status() -> Result<recordings::Recordings, AppError> {
    crate::log::command("recordings_status", async move { attempt(recordings::status).await }).await
}

#[tauri::command]
pub async fn recordings_switch(on: bool) -> Result<Value, AppError> {
    crate::log::command("recordings_switch", async move { attempt(move || recordings::switch(on)).await }).await
}

#[tauri::command]
pub async fn recordings_list(page: u32, limit: u32) -> Result<Value, AppError> {
    crate::log::command("recordings_list", async move { attempt(move || recordings::list(page, limit)).await }).await
}

#[tauri::command]
pub async fn recordings_show(reference: String) -> Result<Value, AppError> {
    crate::log::command("recordings_show", async move { attempt(move || recordings::show(&reference)).await }).await
}

#[tauri::command]
pub async fn recordings_retry(reference: String, place: Option<String>) -> Result<Value, AppError> {
    crate::log::command("recordings_retry", async move {
        attempt(move || recordings::retry(&reference, place.as_deref())).await
    })
    .await
}

/// The owner pressed Send or Discard on a proposal of a rule that asks first; `text` is their edit of it, if any.
#[tauri::command]
pub async fn recordings_decide(id: u64, send: bool, text: Option<String>) -> Result<Value, AppError> {
    crate::log::command("recordings_decide", async move {
        attempt(move || recordings::decide(id, send, text.as_deref())).await
    })
    .await
}

#[tauri::command]
pub async fn recording_rules() -> Result<Value, AppError> {
    crate::log::command("recording_rules", async move { attempt(recordings::rules).await }).await
}

#[tauri::command]
pub async fn recording_rule_show(name: String) -> Result<Value, AppError> {
    crate::log::command("recording_rule_show", async move { attempt(move || recordings::rule_show(&name)).await }).await
}

#[tauri::command]
pub async fn recording_rule_save(
    original: Option<String>,
    name: String,
    body: Value,
    enabled: bool,
) -> Result<Value, AppError> {
    crate::log::command("recording_rule_save", async move {
        attempt(move || recordings::rule_save(original.as_deref(), &name, &body, enabled)).await
    })
    .await
}

#[tauri::command]
pub async fn recording_rule_enable(name: String, enabled: bool) -> Result<Value, AppError> {
    crate::log::command("recording_rule_enable", async move {
        attempt(move || recordings::rule_enable(&name, enabled)).await
    })
    .await
}

#[tauri::command]
pub async fn recording_rule_delete(name: String) -> Result<Value, AppError> {
    crate::log::command("recording_rule_delete", async move { attempt(move || recordings::rule_delete(&name)).await })
        .await
}

/// `draft` only after the owner agreed in the window that it spends tokens and sends the transcript to the model.
#[tauri::command]
pub async fn recording_rule_test(name: String, meeting: Option<String>, draft: bool) -> Result<Value, AppError> {
    crate::log::command("recording_rule_test", async move {
        attempt(move || recordings::rule_test(&name, meeting.as_deref(), draft)).await
    })
    .await
}

#[tauri::command]
pub async fn recording_prompts() -> Result<Value, AppError> {
    crate::log::command("recording_prompts", async move { attempt(recordings::prompts).await }).await
}

#[tauri::command]
pub async fn recording_prompt_show(name: String) -> Result<Value, AppError> {
    crate::log::command("recording_prompt_show", async move { attempt(move || recordings::prompt_show(&name)).await })
        .await
}

#[tauri::command]
pub async fn recording_prompt_save(name: String, text: String, new: bool) -> Result<Value, AppError> {
    crate::log::command("recording_prompt_save", async move {
        attempt(move || recordings::prompt_save(&name, &text, new)).await
    })
    .await
}
