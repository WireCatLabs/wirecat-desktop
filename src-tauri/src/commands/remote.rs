//! The window's view of another computer (`remote.rs`). The box answers with its own command's JSON, which the
//! interface parses with the same shapes as a local answer; the box masked it already (rule 4).

use super::attempt;
use crate::error::AppError;
use crate::remote;
use serde_json::{Value, json};

#[tauri::command]
pub async fn remote_detect_tools(host: String, fresh: bool) -> Result<Value, AppError> {
    crate::log::command("remote_detect_tools", async move {
        attempt(move || remote::call(&host, "detect_tools", &json!({ "fresh": fresh }))).await
    })
    .await
}

#[tauri::command]
pub async fn remote_list_profiles(host: String, id: String) -> Result<Value, AppError> {
    crate::log::command("remote_list_profiles", async move {
        attempt(move || remote::call(&host, "list_profiles", &json!({ "id": id }))).await
    })
    .await
}

#[tauri::command]
pub async fn remote_diagnose(host: String, id: String, profile: Option<String>) -> Result<Value, AppError> {
    crate::log::command("remote_diagnose", async move {
        attempt(move || remote::call(&host, "diagnose", &json!({ "id": id, "profile": profile }))).await
    })
    .await
}
