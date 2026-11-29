use super::{attempt, known_tool};
use crate::error::AppError;
use crate::quick_search::{self, QuickSearch, ShortcutAnswer};
use crate::search;
use tauri::ipc::Channel;

/// `typing` (absent: false) adds the catalog's typing flag, for the answers while the owner types.
#[tauri::command]
pub async fn quick_search(query: String, limit: u32, typing: Option<bool>) -> Result<search::Answer, AppError> {
    crate::log::command("quick_search", async move {
        let tool = known_tool("memo")?;
        attempt(move || quick_search::search(tool, &query, limit, typing.unwrap_or(false))).await
    })
    .await
}

#[tauri::command]
pub async fn quick_people(query: String, limit: u32) -> Result<search::Answer, AppError> {
    crate::log::command("quick_people", async move {
        let tool = known_tool("memo")?;
        attempt(move || quick_search::people(tool, &query, limit)).await
    })
    .await
}

/// The interface's one listener for the system-wide shortcut; a press before it arrives at once.
#[tauri::command]
pub fn quick_search_listen(state: tauri::State<'_, QuickSearch>, on_open: Channel<()>) {
    state.listen(on_open);
}

/// Async, so it runs off the main thread: the plugin hands each registration to the main thread and waits for it.
#[tauri::command]
pub async fn global_shortcut_set(
    app: tauri::AppHandle,
    state: tauri::State<'_, QuickSearch>,
    shortcut: Option<String>,
) -> Result<ShortcutAnswer, AppError> {
    state.set(&app, shortcut.as_deref()).map_err(AppError::Failed)
}
