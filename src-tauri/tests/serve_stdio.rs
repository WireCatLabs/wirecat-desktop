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

#[test]
fn the_app_serves_commands_without_a_window_and_ends_with_its_input() {
    let (code, lines) = serve(concat!(
        "{\"id\":1,\"cmd\":\"detect_tools\",\"args\":{\"fresh\":true}}\n",
        "{\"id\":2,\"cmd\":\"uninstall_tool\",\"args\":{\"id\":\"tg\"}}\n",
    ));
    assert_eq!(code, Some(0));
    assert_eq!(lines[0]["ready"], true);
    assert_eq!(lines[0]["version"], env!("CARGO_PKG_VERSION"));
    let tools = lines[1]["ok"].as_array().expect("detect_tools answers a list");
    assert_eq!(lines[1]["id"], 1);
    assert!(tools.iter().any(|t| t["id"] == "tg" && t["installs"].is_array()), "{tools:?}");
    assert_eq!(lines[2]["id"], 2);
    assert!(lines[2]["error"]["message"].as_str().unwrap().starts_with("uninstall_tool is not available"));
}
