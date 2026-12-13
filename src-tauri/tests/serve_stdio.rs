use std::io::Write;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const APP: &str = env!("CARGO_BIN_EXE_wirecat-desktop");

/// The box's side as `ssh` starts it: no display, an empty home and no keyring, so no window opens and nothing of the
/// owner's is read. Killed after a while: an app that ignored the flag would open its window and never exit.
fn serve(requests: &str) -> (Option<i32>, Vec<serde_json::Value>) {
    let home = std::env::temp_dir().join(format!("wirecat-serve-stdio-{}", std::process::id()));
    std::fs::create_dir_all(&home).unwrap();
    let mut child = Command::new(APP)
        .arg("--serve-stdio")
        .env_clear()
        .env("HOME", &home)
        .env("PATH", "/usr/bin:/bin")
        .env("SHELL", "/bin/false")
        .env("DBUS_SESSION_BUS_ADDRESS", "disabled:")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("the app starts");
    child.stdin.take().unwrap().write_all(requests.as_bytes()).unwrap();
    let started = Instant::now();
    while child.try_wait().unwrap().is_none() {
        if started.elapsed() > Duration::from_mins(1) {
            child.kill().unwrap();
            panic!("--serve-stdio did not exit within a minute");
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    let out = child.wait_with_output().unwrap();
    std::fs::remove_dir_all(&home).ok();
    let lines = String::from_utf8(out.stdout).unwrap().lines().map(|l| serde_json::from_str(l).unwrap()).collect();
    (out.status.code(), lines)
}

fn answer(lines: &[serde_json::Value], id: u64) -> &serde_json::Value {
    lines.iter().find(|l| l["id"] == id && l.get("event").is_none()).expect("an answer for each request")
}

#[test]
fn the_app_serves_commands_without_a_window_and_ends_with_its_input() {
    let (code, lines) = serve(concat!(
        "{\"id\":1,\"cmd\":\"detect_tools\",\"args\":{\"fresh\":true}}\n",
        "{\"id\":2,\"cmd\":\"uninstall_tool\",\"args\":{\"id\":\"tg\"}}\n",
        "{\"id\":3,\"cmd\":\"box_status\"}\n",
        "{\"id\":4,\"cmd\":\"sync_run\",\"args\":{\"id\":\"tg\",\"profile\":\"personal\"}}\n",
    ));
    assert_eq!(code, Some(0));
    assert_eq!(lines[0]["ready"], true);
    assert_eq!(lines[0]["version"], env!("CARGO_PKG_VERSION"));
    let tools = answer(&lines, 1)["ok"].as_array().expect("detect_tools answers a list");
    assert!(tools.iter().any(|t| t["id"] == "tg" && t["installs"].is_array()), "{tools:?}");
    assert!(answer(&lines, 2)["error"]["message"].as_str().unwrap().starts_with("uninstall_tool is not available"));
    // No Secret Service on this bus: the box says so instead of reporting "not signed in" later.
    assert_eq!(answer(&lines, 3)["ok"]["keyring"], "absent");
    // SSH starts the server without the login shell that sets it: the box's CLIs keep sign-ins in the keyring only.
    assert_eq!(answer(&lines, 3)["ok"]["credentialStorage"], "keyring");
    // A sync of a tool that is not installed ends with its own event, on the request's id, then the answer.
    let synced: Vec<_> = lines.iter().filter(|l| l["id"] == 4).collect();
    assert!(synced.iter().any(|l| l.get("event").is_some()), "{lines:?}");
    assert!(synced.last().unwrap().get("event").is_none());
}
