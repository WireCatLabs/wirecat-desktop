//! The window's view of another computer (`remote.rs`). The box answers with its own command's JSON, which the
//! interface parses with the same shapes as a local answer; the box masked it already (rule 4). The command is named,
//! never a command line: `remote::invoke` sends only the names in `remote::SERVED`, and the box refuses any other.

use super::attempt;
use crate::error::AppError;
use crate::remote;
use serde_json::Value;
use tauri::ipc::Channel;

#[tauri::command]
pub async fn remote_invoke(
    host: String,
    cmd: String,
    args: Value,
    on_event: Channel<Value>,
) -> Result<Value, AppError> {
    crate::log::command("remote_invoke", async move {
        attempt(move || {
            remote::invoke(&host, &cmd, &args, move |e| {
                let _ = on_event.send(e);
            })
        })
        .await
    })
    .await
}
