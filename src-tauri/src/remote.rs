//! `WireCat` on another computer, the `WireCat` Box (plan `docs/dev/plans/2026-12-13-remote-box.md`). The box runs this
//! same binary without a window, `wirecat-desktop --serve-stdio`, and answers some of the window's own commands; the
//! laptop reaches it through `ssh`, so the owner's SSH key is the only credential.
//!
//! Protocol 1, one JSON line each: the box first prints `{"ready":true,"protocol":1,"version":…}`; each request is
//! `{"id":n,"cmd":…,"args":{…}}` and each answer `{"id":n,"ok":…}` or `{"id":n,"error":{"kind","message"}}`, exactly
//! what the window would get from Tauri. A command that reports progress on a `Channel` sends `{"id":n,"event":…}`
//! lines before its answer. Requests run side by side, so an answer to a sign-in's question or a stop reaches a run
//! that is still going. The box ends when its stdin closes, and asks every run it started to stop first.

use crate::error::AppError;
use crate::install::Running;
use crate::{paths, run};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Child, ChildStdin, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, LazyLock, Mutex, mpsc};
use std::time::{Duration, Instant};
use tauri::ipc::{Channel, InvokeResponseBody};
use zeroize::Zeroize;

pub const FLAG: &str = "--serve-stdio";
const PROTOCOL: u64 = 1;
/// The box's own doctor may take its full 90 s (`tools::diagnose`), plus the connection.
const CALL_TIMEOUT: Duration = Duration::from_secs(120);
/// SSH's own `ConnectTimeout` is 10 s; the rest is the box starting the binary.
const READY_TIMEOUT: Duration = Duration::from_secs(30);
/// A box with a Desktop that predates the flag would open its window; with no display it fails at once instead.
const REMOTE_LINE: [&str; 7] = ["env", "-u", "DISPLAY", "-u", "WAYLAND_DISPLAY", "wirecat-desktop", FLAG];

/// Every command the box answers. Each was checked for what it does on a computer the owner is not sitting at: reads
/// that change nothing (what a tool's details show), the Tools page's install, sign-in and sync, which the owner
/// starts and watches from the window, and an account's sync schedule, a timer of the box's own user that runs only
/// with the keyring (`timer_refusal`), and the box itself: its health and joining a Wi-Fi network the owner picked
/// (`box_health`). A permission or a background service is not served yet.
pub const SERVED: [&str; 30] = [
    "box_status",
    "box_health",
    "wifi_connect",
    "readiness",
    "detect_tools",
    "latest_versions",
    "deprecated_tools",
    "list_profiles",
    "diagnose",
    "sync_last",
    "store_compat",
    "store_preflight",
    "sync_schedule_status",
    "sync_schedule_set",
    "background_status",
    "permissions_show",
    "writes_show",
    "list_bots",
    "account_rename_supported",
    "tool_network",
    "node_offer",
    "setup_node",
    "cancel_node_setup",
    "install_tool",
    "cancel_install",
    "sign_in",
    "sign_in_answer",
    "sign_in_stop",
    "sync_run",
    "sync_stop",
];
/// These report progress as events and may run for many minutes, so the laptop waits for them without a time limit:
/// the box's own runs have theirs.
const STREAMS: [&str; 4] = ["setup_node", "install_tool", "sign_in", "sync_run"];

/// The exit code when the app was started as a server, `None` for a normal start. Only the first argument counts, so
/// a `wirecat://` link the system passes can never start it.
pub fn from_command_line() -> Option<i32> {
    if std::env::args().nth(1).as_deref() != Some(FLAG) {
        return None;
    }
    run::SERVING.store(true, Ordering::Relaxed);
    serve(std::io::stdin().lock(), std::io::stdout());
    // As the window does when it closes: the CLIs' own command servers would otherwise idle on a small box.
    crate::cli_server::stop_all();
    Some(0)
}

#[derive(Deserialize)]
struct Request {
    id: u64,
    cmd: String,
    #[serde(default)]
    args: Value,
}

type Out = Arc<Mutex<Box<dyn Write + Send>>>;

fn write_line(out: &Out, line: &str) -> bool {
    let mut o = out.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    writeln!(o, "{line}").and_then(|()| o.flush()).is_ok()
}

pub fn serve(input: impl BufRead, output: impl Write + Send + 'static) {
    let out: Out = Arc::new(Mutex::new(Box::new(output)));
    let ready = json!({ "ready": true, "protocol": PROTOCOL, "version": env!("CARGO_PKG_VERSION") });
    if !write_line(&out, &ready.to_string()) {
        return;
    }
    let running = Arc::new(Running::default());
    std::thread::scope(|scope| {
        for line in input.lines().map_while(Result::ok) {
            if line.trim().is_empty() {
                continue;
            }
            match serde_json::from_str::<Request>(&line) {
                Ok(r) => {
                    let (out, running) = (Arc::clone(&out), Arc::clone(&running));
                    scope.spawn(move || {
                        let answer = match dispatch(r.id, &r.cmd, r.args, &running, &out) {
                            Ok(ok) => json!({ "id": r.id, "ok": ok }),
                            Err(e) => json!({ "id": r.id, "error": e }),
                        };
                        write_line(&out, &answer.to_string());
                    });
                }
                Err(e) => {
                    let refused = json!({ "id": null, "error": AppError::Failed(format!("Not a request: {e}.")) });
                    write_line(&out, &refused.to_string());
                }
            }
        }
        // The laptop went away: a sign-in or a sync nobody watches stops instead of running on.
        running.cancel_all();
    });
}

#[derive(Deserialize)]
struct Fresh {
    #[serde(default)]
    fresh: bool,
}

#[derive(Deserialize)]
struct ToolArgs {
    id: String,
    #[serde(default)]
    profile: Option<String>,
}

/// An interval or a daily time makes or replaces the schedule; neither removes it.
#[derive(Deserialize)]
struct ScheduleArgs {
    id: String,
    profile: String,
    #[serde(default)]
    every: Option<String>,
    #[serde(default)]
    at: Option<String>,
}

/// A tool and the profile the owner chose, where the command needs one.
#[derive(Deserialize)]
struct ProfileArgs {
    id: String,
    profile: String,
}

#[derive(Deserialize)]
struct SignInArgs {
    id: String,
    method: String,
    profile: String,
    #[serde(default)]
    inputs: Option<crate::signin::Inputs>,
}

#[derive(Deserialize)]
struct AnswerArgs {
    id: String,
    value: String,
}

#[derive(Deserialize)]
struct WifiArgs {
    ssid: String,
    #[serde(default)]
    password: Option<String>,
}

fn args<T: serde::de::DeserializeOwned>(cmd: &str, args: Value) -> Result<T, AppError> {
    serde_json::from_value(args).map_err(|e| AppError::Failed(format!("{cmd}: {e}.")))
}

fn answer<T: serde::Serialize>(value: T) -> Result<Value, AppError> {
    serde_json::to_value(value).map_err(|e| AppError::Internal(e.to_string()))
}

/// A `Channel` with no window behind it: each event becomes a line for the laptop, tagged with its request.
fn events<T>(id: u64, out: &Out) -> Channel<T> {
    let out = Arc::clone(out);
    Channel::new(move |body| {
        if let InvokeResponseBody::Json(event) = body {
            write_line(&out, &format!("{{\"id\":{id},\"event\":{event}}}"));
        }
        Ok(())
    })
}

/// The same functions the window's commands are, so validation, masking and the catalog are the box's own.
fn dispatch(id: u64, cmd: &str, raw: Value, running: &Arc<Running>, out: &Out) -> Result<Value, AppError> {
    use crate::commands::{app, node, settings, signin, store, sync, tools};
    let running = Arc::clone(running);
    tauri::async_runtime::block_on(async move {
        match cmd {
            "box_status" => answer(status()),
            "box_health" => answer(crate::box_health::health()),
            "wifi_connect" => {
                // serde's error could quote a value it did not expect, and the password is one.
                let mut a = serde_json::from_value::<WifiArgs>(raw)
                    .map_err(|_| AppError::Failed("wifi_connect: needs a network name and a password.".into()))?;
                answer(crate::box_health::connect(&a.ssid, a.password.take())?)
            }
            "readiness" => answer(app::readiness().await?),
            "store_compat" => answer(store::store_compat().await?),
            "store_preflight" => answer(store::store_preflight(args::<ToolArgs>(cmd, raw)?.id).await?),
            "detect_tools" => answer(tools::detect_tools(args::<Fresh>(cmd, raw)?.fresh).await?),
            "latest_versions" => answer(tools::latest_versions(args::<Fresh>(cmd, raw)?.fresh).await?),
            "deprecated_tools" => answer(tools::deprecated_tools().await?),
            "list_profiles" => answer(tools::list_profiles(args::<ToolArgs>(cmd, raw)?.id).await?),
            "diagnose" => {
                let a = args::<ToolArgs>(cmd, raw)?;
                answer(tools::diagnose(a.id, a.profile).await?)
            }
            "sync_last" => {
                let a = args::<ToolArgs>(cmd, raw)?;
                answer(sync::sync_last(a.id, a.profile).await?)
            }
            "sync_schedule_status" => {
                let a = args::<ProfileArgs>(cmd, raw)?;
                answer(sync::sync_schedule_status(a.id, a.profile).await?)
            }
            "sync_schedule_set" => {
                let a = args::<ScheduleArgs>(cmd, raw)?;
                // Turning a schedule off is always allowed: it only removes a timer.
                if (a.every.is_some() || a.at.is_some())
                    && let Some(why) = timer_refusal(&timers())
                {
                    return Err(AppError::Failed(why));
                }
                answer(sync::sync_schedule_set(a.id, a.profile, a.every, a.at).await?)
            }
            "background_status" => {
                let a = args::<ProfileArgs>(cmd, raw)?;
                answer(tools::background_status(a.id, a.profile).await?)
            }
            "permissions_show" => {
                let a = args::<ToolArgs>(cmd, raw)?;
                answer(settings::permissions_show(a.id, a.profile).await?)
            }
            "writes_show" => answer(settings::writes_show(args::<ToolArgs>(cmd, raw)?.id).await?),
            "list_bots" => answer(signin::list_bots(args::<ToolArgs>(cmd, raw)?.id).await?),
            "account_rename_supported" => {
                answer(tools::account_rename_supported(args::<ToolArgs>(cmd, raw)?.id).await?)
            }
            "tool_network" => answer(tools::tool_network(args::<ToolArgs>(cmd, raw)?.id).await?),
            // WireCat's own Node.js on the box: the same version as on the laptop, and no version manager in the
            // way of a shell that SSH starts without a login.
            "node_offer" => answer(node::node_offer().await?),
            "setup_node" => answer(node::set_up_node(running, events(id, out)).await?),
            "cancel_node_setup" => {
                node::cancel_node(&running);
                answer(())
            }
            "install_tool" => answer(tools::install(args::<ToolArgs>(cmd, raw)?.id, running, events(id, out)).await?),
            "cancel_install" => {
                tools::cancel(&args::<ToolArgs>(cmd, raw)?.id, &running);
                answer(())
            }
            "sign_in" => {
                let a = args::<SignInArgs>(cmd, raw)?;
                answer(signin::run_sign_in(a.id, a.method, a.profile, a.inputs, running, events(id, out)).await?)
            }
            "sign_in_answer" => {
                let mut a = args::<AnswerArgs>(cmd, raw)?;
                let done = signin::sign_in_answer(a.id.clone(), std::mem::take(&mut a.value));
                answer(done?)
            }
            "sign_in_stop" => answer(signin::stop_sign_in(&args::<ToolArgs>(cmd, raw)?.id, &running)?),
            "sync_run" => {
                let a = args::<ToolArgs>(cmd, raw)?;
                answer(sync::run_sync(a.id, a.profile, running, events(id, out)).await?)
            }
            "sync_stop" => {
                let a = args::<ToolArgs>(cmd, raw)?;
                answer(sync::stop_sync(&a.id, a.profile.as_deref(), &running)?)
            }
            _ => Err(AppError::Failed(format!("{cmd} is not available on another computer yet."))),
        }
    })
}

/// What the window needs to know about the box before any tool: its version, and whether the keyring the CLIs keep
/// their sign-ins in is open. A locked keyring after a reboot is normal on the box (it is unlocked by hand), and must
/// not read as "not signed in".
fn status() -> Value {
    json!({
        "version": env!("CARGO_PKG_VERSION"),
        "keyring": keyring(),
        "credentialStorage": run::credential_storage(),
        "timers": timers(),
    })
}

/// What a tool's timer on the box runs with. The tool's `schedule command` writes a systemd user unit, which starts
/// with the user manager's environment, not this server's: only the box's `~/.config/environment.d` can give a timed
/// sync `WIRECAT_CREDENTIAL_STORAGE=keyring`. Without lingering the manager, and every timer, stops with the last SSH
/// session. `null` when `systemctl --user` does not answer.
#[cfg(target_os = "linux")]
fn timers() -> Value {
    let systemctl = std::path::Path::new("/usr/bin/systemctl");
    let Ok(out) = run::run(systemctl, &["--user", "show-environment"], None, Duration::from_secs(10)) else {
        return Value::Null;
    };
    if out.code != Some(0) {
        return Value::Null;
    }
    let linger = std::env::var("USER")
        .ok()
        .filter(|user| !user.is_empty() && !user.contains('/'))
        .map(|user| std::path::Path::new("/var/lib/systemd/linger").join(user).exists());
    json!({ "credentialStorage": manager_variable(&out.stdout, run::CREDENTIAL_STORAGE), "linger": linger })
}

#[cfg(not(target_os = "linux"))]
fn timers() -> Value {
    Value::Null
}

/// One variable from `systemctl --user show-environment`, which prints `NAME=value` lines.
fn manager_variable(environment: &str, name: &str) -> Option<String> {
    environment.lines().find_map(|line| line.strip_prefix(name)?.strip_prefix('=').map(str::to_string))
}

/// Why the box must not get a new timer: a timed run without the keyring setting would save a sign-in made while the
/// keyring is locked to a file (the owner's decision: sign-ins on the box stay in its keyring), and without lingering
/// the timer would not run while nobody is connected.
fn timer_refusal(timers: &Value) -> Option<String> {
    if timers.is_null() {
        return Some(
            "WireCat cannot ask the remote computer's systemd (systemctl --user show-environment failed), so it \
             cannot tell whether a timed sync there would keep its sign-in in the keyring."
                .into(),
        );
    }
    if timers["credentialStorage"].as_str() != Some("keyring") {
        return Some(
            "Timed syncs on the remote computer would not run with WIRECAT_CREDENTIAL_STORAGE=keyring. Add that \
             line to ~/.config/environment.d/50-wirecat.conf on the remote computer and run systemctl --user \
             set-environment WIRECAT_CREDENTIAL_STORAGE=keyring there, then try again."
                .into(),
        );
    }
    if timers["linger"] == json!(false) {
        return Some(
            "The remote computer's timers stop when nobody is connected over SSH: lingering is off for its user. \
             Run sudo loginctl enable-linger with that user name on the remote computer once, then try again."
                .into(),
        );
    }
    None
}

/// `unlocked`, `locked`, or `absent` (no Secret Service, or no default keyring yet). Only reads the `Locked` property:
/// unlocking would show a prompt nobody on the box can answer.
#[cfg(target_os = "linux")]
fn keyring() -> &'static str {
    let Ok(bus) = zbus::blocking::Connection::session() else { return "absent" };
    let Ok(collection) = zbus::blocking::Proxy::new(
        &bus,
        "org.freedesktop.secrets",
        "/org/freedesktop/secrets/aliases/default",
        "org.freedesktop.Secret.Collection",
    ) else {
        return "absent";
    };
    match collection.get_property::<bool>("Locked") {
        Ok(true) => "locked",
        Ok(false) => "unlocked",
        Err(_) => "absent",
    }
}

#[cfg(not(target_os = "linux"))]
fn keyring() -> &'static str {
    "unknown"
}

/// `user@host` or `host`, as `ssh` and `~/.ssh/config` take them; nothing that `ssh` could read as an option.
pub fn valid_host(host: &str) -> Result<&str, AppError> {
    static HOST: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r"^(?:[A-Za-z_][A-Za-z0-9_.-]{0,31}@)?[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$")
            .expect("host pattern")
    });
    let host = host.trim();
    if HOST.is_match(host) {
        Ok(host)
    } else {
        Err(AppError::Failed(format!(
            "\"{host}\" is not an SSH address. Use user@host or a host name from your SSH config, such as \
             me@my-server.local."
        )))
    }
}

fn ssh_args(host: &str) -> Vec<&str> {
    let mut argv = vec!["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-T", "--", host];
    argv.extend(REMOTE_LINE);
    argv
}

fn ssh() -> Result<std::path::PathBuf, AppError> {
    paths::find("ssh").ok_or_else(|| {
        AppError::NotInstalled("ssh is not installed on this computer: install OpenSSH's client.".into())
    })
}

/// The laptop's side: one `ssh` kept open per box, many requests on it.
struct Conn {
    host: String,
    stdin: Mutex<ChildStdin>,
    child: Mutex<Child>,
    next: AtomicU64,
    pending: Mutex<HashMap<u64, Pending>>,
    alive: AtomicBool,
}

type OnEvent = Arc<dyn Fn(Value) + Send + Sync>;

struct Pending {
    on_event: Option<OnEvent>,
    done: mpsc::Sender<Result<Value, AppError>>,
}

impl Conn {
    fn route(&self, line: &Value) {
        let Some(id) = line["id"].as_u64() else { return };
        if let Some(event) = line.get("event") {
            // Called without the lock: opening a port forward takes seconds, and an answer may be sent meanwhile.
            let f = self.pending.lock().unwrap().get(&id).and_then(|p| p.on_event.clone());
            if let Some(f) = f {
                f(event.clone());
            }
        } else if let Some(p) = self.pending.lock().unwrap().remove(&id) {
            let _ = p.done.send(answer_of(line));
        }
    }

    fn lost(&self) {
        self.alive.store(false, Ordering::SeqCst);
        for (_, p) in self.pending.lock().unwrap().drain() {
            let _ = p.done.send(Err(AppError::Failed(format!(
                "The connection to {} was lost. Check that the remote computer is on and reachable, then try again.",
                self.host
            ))));
        }
    }

    fn request(&self, cmd: &str, args: &Value, on_event: Option<OnEvent>) -> Result<Value, AppError> {
        let id = self.next.fetch_add(1, Ordering::SeqCst);
        let stream = on_event.is_some();
        let (done, answered) = mpsc::channel();
        self.pending.lock().unwrap().insert(id, Pending { on_event, done });
        // A sign-in's answer travels in this line; it is wiped once written.
        let mut line = format!("{}\n", json!({ "id": id, "cmd": cmd, "args": args }));
        let written = {
            let mut stdin = self.stdin.lock().unwrap();
            stdin.write_all(line.as_bytes()).and_then(|()| stdin.flush())
        };
        line.zeroize();
        if written.is_err() {
            self.pending.lock().unwrap().remove(&id);
            self.lost();
            return Err(AppError::Failed(format!("The connection to {} was lost. Try again.", self.host)));
        }
        let got =
            if stream { answered.recv().map_err(|_| ()) } else { answered.recv_timeout(CALL_TIMEOUT).map_err(|_| ()) };
        got.unwrap_or_else(|()| {
            self.pending.lock().unwrap().remove(&id);
            Err(AppError::Failed(format!("WireCat Desktop on {} did not answer {cmd} in time.", self.host)))
        })
    }
}

impl Drop for Conn {
    fn drop(&mut self) {
        let child = self.child.get_mut().unwrap_or_else(std::sync::PoisonError::into_inner);
        let _ = child.kill();
        let _ = child.wait();
    }
}

fn connections() -> &'static Mutex<HashMap<String, Arc<Conn>>> {
    static C: LazyLock<Mutex<HashMap<String, Arc<Conn>>>> = LazyLock::new(Mutex::default);
    &C
}

fn connection(host: &str) -> Result<Arc<Conn>, AppError> {
    let mut all = connections().lock().unwrap();
    if let Some(c) = all.get(host).filter(|c| c.alive.load(Ordering::SeqCst)) {
        return Ok(Arc::clone(c));
    }
    let c = open(host)?;
    all.insert(host.to_string(), Arc::clone(&c));
    Ok(c)
}

fn open(host: &str) -> Result<Arc<Conn>, AppError> {
    open_with(host, run::command(&ssh()?, &ssh_args(host), None))
}

fn open_with(host: &str, mut cmd: std::process::Command) -> Result<Arc<Conn>, AppError> {
    cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(|e| AppError::Failed(format!("Could not start ssh: {e}")))?;
    let (Some(stdin), Some(stdout), Some(mut stderr)) = (child.stdin.take(), child.stdout.take(), child.stderr.take())
    else {
        return Err(AppError::Internal("ssh started without its pipes".into()));
    };
    // Kept for the message when the box never says ready: ssh's own reason, or the box's shell's.
    let said = std::thread::spawn(move || {
        let mut text = String::new();
        let _ = stderr.by_ref().take(16 * 1024).read_to_string(&mut text);
        let _ = std::io::copy(&mut stderr, &mut std::io::sink());
        text
    });
    let conn = Arc::new(Conn {
        host: host.to_string(),
        stdin: Mutex::new(stdin),
        child: Mutex::new(child),
        next: AtomicU64::new(1),
        pending: Mutex::default(),
        alive: AtomicBool::new(true),
    });
    let (ready_tx, ready_rx) = mpsc::channel::<Value>();
    let reader = Arc::downgrade(&conn);
    std::thread::spawn(move || {
        let mut ready_tx = Some(ready_tx);
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            // The box's shell profile may print before the server starts.
            let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
            if let Some(tx) = ready_tx.take_if(|_| v["ready"] == true) {
                let _ = tx.send(v);
                continue;
            }
            if ready_tx.is_none()
                && let Some(c) = reader.upgrade()
            {
                c.route(&v);
            }
        }
        if let Some(c) = reader.upgrade() {
            c.lost();
        }
    });
    match ready_rx.recv_timeout(READY_TIMEOUT) {
        Ok(ready) if ready["protocol"] == PROTOCOL => Ok(conn),
        Ok(ready) => Err(AppError::TooOld(format!(
            "WireCat Desktop on {host} ({}) speaks another version of the protocol: update WireCat on both computers.",
            ready["version"].as_str().unwrap_or("unknown version")
        ))),
        Err(mpsc::RecvTimeoutError::Timeout) => Err(AppError::Failed(format!(
            "WireCat Desktop on {host} did not start within {} s.",
            READY_TIMEOUT.as_secs()
        ))),
        Err(mpsc::RecvTimeoutError::Disconnected) => {
            let code = conn.child.lock().unwrap().wait().ok().and_then(|s| s.code());
            Err(not_started(host, code, &said.join().unwrap_or_default()))
        }
    }
}

fn last_line(s: &str) -> &str {
    s.lines().rev().map(str::trim).find(|l| !l.is_empty()).unwrap_or("")
}

/// Why the box never said ready, from ssh's exit code.
fn not_started(host: &str, code: Option<i32>, stderr: &str) -> AppError {
    match code {
        // ssh's own failure: the address, the key or the host key.
        Some(255) => AppError::Failed(format!(
            "Could not reach {host} over SSH: {}. Check that `ssh {host}` works in a terminal without a password prompt.",
            last_line(stderr)
        )),
        Some(127) => AppError::NotInstalled(format!(
            "WireCat Desktop is not installed on {host}: install its .deb there, then try again."
        )),
        _ => AppError::TooOld(format!(
            "WireCat Desktop on {host} does not answer as a server: update it there to {} or newer.",
            env!("CARGO_PKG_VERSION")
        )),
    }
}

fn answer_of(line: &Value) -> Result<Value, AppError> {
    if let Some(ok) = line.get("ok") {
        return Ok(ok.clone());
    }
    let message = line["error"]["message"].as_str().unwrap_or("The command failed on the other computer.").to_string();
    Err(match line["error"]["kind"].as_str() {
        Some("not_installed") => AppError::NotInstalled(message),
        Some("too_old") => AppError::TooOld(message),
        Some("busy") => AppError::Busy(message),
        _ => AppError::Failed(message),
    })
}

/// One of the box's commands, by name from `SERVED` only. Progress events reach `on_event`; a browser sign-in's page
/// gets an SSH port forward first, so its answer reaches the CLI waiting on the box (`forward`).
pub fn invoke(
    host: &str,
    cmd: &str,
    args: &Value,
    on_event: impl Fn(Value) + Send + Sync + 'static,
) -> Result<Value, AppError> {
    let host = valid_host(host)?;
    if !SERVED.contains(&cmd) {
        return Err(AppError::Failed(format!("{cmd} is not available on another computer yet.")));
    }
    let conn = connection(host)?;
    if !STREAMS.contains(&cmd) {
        return conn.request(cmd, args, None);
    }
    let forwards: Arc<Mutex<Vec<Forward>>> = Arc::default();
    let relay: OnEvent = if cmd == "sign_in" {
        let (host, forwards) = (host.to_string(), Arc::clone(&forwards));
        Arc::new(move |event| {
            if let Some(port) = event["url"].as_str().filter(|_| event["event"] == "openUrl").and_then(callback_port)
                && !forwards.lock().unwrap().iter().any(|f| f.port == port)
            {
                match Forward::open(&host, port) {
                    Ok(f) => forwards.lock().unwrap().push(f),
                    Err(why) => on_event(json!({ "event": "note", "text": why })),
                }
            }
            on_event(event);
        })
    } else {
        Arc::new(on_event)
    };
    let done = conn.request(cmd, args, Some(relay));
    drop(forwards);
    done
}

/// The port of a loopback `redirect_uri` in a sign-in page's address: the CLI on the box listens there for the
/// browser's answer. Only `127.0.0.1` or `localhost`, and not a port only an administrator may open.
fn callback_port(url: &str) -> Option<u16> {
    let page = tauri::Url::parse(url).ok()?;
    let (_, redirect) = page.query_pairs().find(|(k, _)| k == "redirect_uri")?;
    let redirect = tauri::Url::parse(&redirect).ok()?;
    let loopback = matches!(redirect.host_str(), Some("127.0.0.1" | "localhost"));
    let port = redirect.port()?;
    (redirect.scheme() == "http" && loopback && port >= 1024).then_some(port)
}

/// `ssh -L` from this computer's port to the same port on the box, for the length of one sign-in.
struct Forward {
    port: u16,
    child: Child,
}

impl Forward {
    fn open(host: &str, port: u16) -> Result<Self, String> {
        let taken = || std::net::TcpListener::bind(("127.0.0.1", port)).is_err();
        if taken() {
            return Err(format!(
                "Port {port} on this computer is used by another program, so the sign-in page cannot answer the \
                 remote computer. Close that program and sign in again."
            ));
        }
        let spec = format!("127.0.0.1:{port}:127.0.0.1:{port}");
        let argv = [
            "-o",
            "BatchMode=yes",
            "-o",
            "ConnectTimeout=10",
            "-o",
            "ExitOnForwardFailure=yes",
            "-N",
            "-L",
            &spec,
            "--",
            host,
        ];
        let ssh = ssh().map_err(|e| e.to_string())?;
        let mut cmd = run::command(&ssh, &argv, None);
        cmd.stdout(Stdio::null()).stderr(Stdio::null());
        let mut child = cmd.spawn().map_err(|e| format!("Could not start ssh for the sign-in page: {e}"))?;
        let started = Instant::now();
        // The port is ssh's once nothing else can open it.
        while started.elapsed() < Duration::from_secs(15) {
            if taken() {
                return Ok(Self { port, child });
            }
            if child.try_wait().ok().flatten().is_some() {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        let _ = child.kill();
        let _ = child.wait();
        Err(format!(
            "Could not forward port {port} to {host}, so the sign-in page cannot answer the remote computer. Check \
             the connection and sign in again."
        ))
    }
}

impl Drop for Forward {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Clone, Default)]
    struct Shared(Arc<Mutex<Vec<u8>>>);

    impl Write for Shared {
        fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
            self.0.lock().unwrap().write(buf)
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }

    fn served(input: &str) -> Vec<Value> {
        let out = Shared::default();
        serve(input.as_bytes(), out.clone());
        let bytes = out.0.lock().unwrap().clone();
        String::from_utf8(bytes).unwrap().lines().map(|l| serde_json::from_str(l).unwrap()).collect()
    }

    fn by_id(lines: &[Value], id: u64) -> &Value {
        lines.iter().find(|l| l["id"] == id && l.get("event").is_none()).expect("an answer for the id")
    }

    const READY: &str = r#"{"ready":true,"protocol":1,"version":"0.12.20"}"#;

    #[test]
    fn the_server_says_ready_first_with_its_protocol_and_version() {
        let lines = served("");
        assert_eq!(lines, vec![json!({ "ready": true, "protocol": 1, "version": env!("CARGO_PKG_VERSION") })]);
    }

    #[test]
    fn reads_the_keyring_setting_timers_start_with() {
        let environment = "HOME=/home/radxa\nWIRECAT_CREDENTIAL_STORAGE_X=file\nWIRECAT_CREDENTIAL_STORAGE=keyring\n";
        assert_eq!(manager_variable(environment, "WIRECAT_CREDENTIAL_STORAGE").as_deref(), Some("keyring"));
        assert_eq!(manager_variable("HOME=/home/radxa\n", "WIRECAT_CREDENTIAL_STORAGE"), None);
    }

    #[test]
    fn a_timer_on_the_box_needs_the_keyring_setting_and_lingering() {
        let ok = json!({ "credentialStorage": "keyring", "linger": true });
        assert_eq!(timer_refusal(&ok), None);
        assert_eq!(timer_refusal(&json!({ "credentialStorage": "keyring", "linger": null })), None);
        let unset = timer_refusal(&json!({ "credentialStorage": null, "linger": true })).unwrap();
        assert!(unset.contains("environment.d"), "{unset}");
        assert!(timer_refusal(&json!({ "credentialStorage": "file", "linger": true })).is_some());
        let alone = timer_refusal(&json!({ "credentialStorage": "keyring", "linger": false })).unwrap();
        assert!(alone.contains("enable-linger"), "{alone}");
        assert!(timer_refusal(&Value::Null).is_some(), "unknown is not a yes");
    }

    #[test]
    fn a_command_outside_the_list_is_refused_by_name() {
        let lines = served("{\"id\":7,\"cmd\":\"uninstall_tool\",\"args\":{\"id\":\"tg\"}}\n");
        assert_eq!(lines[1]["id"], 7);
        assert_eq!(lines[1]["error"]["kind"], "failed");
        assert!(lines[1]["error"]["message"].as_str().unwrap().starts_with("uninstall_tool is not available"));
    }

    #[test]
    fn the_box_validates_arguments_the_way_the_window_does() {
        let lines = served(concat!(
            "{\"id\":1,\"cmd\":\"list_profiles\",\"args\":{\"id\":\"no-such-tool\"}}\n",
            "{\"id\":2,\"cmd\":\"diagnose\",\"args\":{}}\n",
            "{\"id\":3,\"cmd\":\"sync_stop\",\"args\":{\"id\":\"tg\",\"profile\":\"../x\"}}\n",
            "{\"id\":4,\"cmd\":\"sign_in\",\"args\":{\"id\":\"tg\",\"method\":\"qr\",\"profile\":\"-x\"}}\n",
            "not json\n",
        ));
        assert_eq!(by_id(&lines, 1)["error"]["kind"], "unknown_tool");
        assert!(by_id(&lines, 2)["error"]["message"].as_str().unwrap().contains("missing field `id`"));
        assert_eq!(by_id(&lines, 3)["error"]["kind"], "invalid_profile");
        assert!(by_id(&lines, 4).get("error").is_some());
        assert!(lines.iter().any(|l| l["id"] == Value::Null));
    }

    #[test]
    fn an_answer_with_no_sign_in_running_is_refused() {
        let lines = served("{\"id\":1,\"cmd\":\"sign_in_answer\",\"args\":{\"id\":\"tg\",\"value\":\"12345\"}}\n");
        let refused = by_id(&lines, 1)["error"]["message"].as_str().unwrap();
        assert!(!refused.contains("12345"), "{refused}");
    }

    #[test]
    fn the_box_status_names_its_keyring() {
        let lines = served("{\"id\":1,\"cmd\":\"box_status\"}\n");
        let status = &by_id(&lines, 1)["ok"];
        assert_eq!(status["version"], env!("CARGO_PKG_VERSION"));
        assert!(["unlocked", "locked", "absent", "unknown"].contains(&status["keyring"].as_str().unwrap()));
    }

    #[test]
    fn the_box_health_answers_every_field_even_where_a_program_is_missing() {
        let lines = served("{\"id\":1,\"cmd\":\"box_health\"}\n");
        let health = by_id(&lines, 1)["ok"].as_object().unwrap().clone();
        let keys: Vec<&str> = health.keys().map(String::as_str).collect();
        for key in ["temperatureC", "memory", "disk", "uptimeS", "tailscale", "upgrades", "wifi"] {
            assert!(keys.contains(&key), "{key} in {keys:?}");
        }
    }

    #[test]
    fn joining_a_network_refuses_a_bad_name_and_never_says_the_password() {
        let lines = served(concat!(
            "{\"id\":1,\"cmd\":\"wifi_connect\",\"args\":{\"ssid\":\"-x\",\"password\":\"hunter2hunter2\"}}\n",
            "{\"id\":2,\"cmd\":\"wifi_connect\",\"args\":{\"ssid\":7,\"password\":\"hunter2hunter2\"}}\n",
            "{\"id\":3,\"cmd\":\"wifi_connect\",\"args\":{\"ssid\":\"Home\",\"password\":12345678}}\n",
        ));
        for id in 1..=3 {
            let error = by_id(&lines, id)["error"].to_string();
            assert!(!error.contains("hunter2") && !error.contains("12345678"), "{error}");
        }
        assert!(by_id(&lines, 1)["error"]["message"].as_str().unwrap().contains("not a Wi-Fi network name"));
    }

    #[test]
    fn a_channel_without_a_window_writes_its_events_as_lines_of_the_request() {
        let out = Shared::default();
        let shared: Out = Arc::new(Mutex::new(Box::new(out.clone())));
        let channel: Channel<Value> = events(9, &shared);
        channel.send(json!({ "event": "progress", "step": "fetch" })).unwrap();
        let text = String::from_utf8(out.0.lock().unwrap().clone()).unwrap();
        let line: Value = serde_json::from_str(text.trim()).unwrap();
        assert_eq!(line, json!({ "id": 9, "event": { "event": "progress", "step": "fetch" } }));
    }

    #[test]
    fn an_address_that_ssh_could_read_as_an_option_is_refused() {
        for good in ["radxa7a", "radxa@radxa7a.local", "radxa@100.64.0.7", "box-1.tail1234.ts.net", "a"] {
            assert_eq!(valid_host(good).unwrap(), good);
        }
        for bad in ["", "-oProxyCommand=sh", "radxa@-x", "a b", "a;b", "@host", "host-", "a@b@c", "user@", "x\ny"] {
            assert!(valid_host(bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn ssh_gets_fixed_words_and_the_address_after_the_end_of_options() {
        assert_eq!(
            ssh_args("radxa@box").join(" "),
            "-o BatchMode=yes -o ConnectTimeout=10 -T -- radxa@box env -u DISPLAY -u WAYLAND_DISPLAY wirecat-desktop \
             --serve-stdio"
        );
    }

    #[test]
    fn the_laptop_asks_only_for_served_commands() {
        let refused = invoke("box", "uninstall_tool", &json!({ "id": "tg" }), |_| ()).unwrap_err();
        assert!(refused.to_string().starts_with("uninstall_tool is not available"));
        assert!(invoke("-oProxyCommand=x", "detect_tools", &json!({}), |_| ()).is_err());
    }

    #[test]
    fn the_box_s_error_keeps_its_kind_and_words() {
        let line = json!({ "id": 1, "error": { "kind": "not_installed", "message": "the tool is not installed" } });
        let e = answer_of(&line).unwrap_err();
        assert_eq!((e.kind(), e.to_string().as_str()), ("not_installed", "the tool is not installed"));
        assert_eq!(answer_of(&json!({ "id": 1, "ok": [{ "id": "tg" }] })).unwrap(), json!([{ "id": "tg" }]));
    }

    #[test]
    fn each_way_of_not_reaching_the_server_says_what_to_do() {
        let unreachable = not_started("box", Some(255), "ssh: Could not resolve hostname box\n");
        assert!(unreachable.to_string().contains("Could not reach box over SSH: ssh: Could not resolve"));
        assert_eq!(not_started("box", Some(127), "env: 'wirecat-desktop': No such file").kind(), "not_installed");
        assert_eq!(not_started("box", Some(1), "Gtk-WARNING: cannot open display").kind(), "too_old");
    }

    /// A stand-in for `ssh … --serve-stdio`: a shell that says ready, then answers the first request with an event and
    /// its answer, and the second not at all before it exits.
    fn fake_box(script: &str) -> std::process::Command {
        let mut cmd = std::process::Command::new("sh");
        cmd.args(["-c", script]);
        cmd
    }

    #[test]
    fn a_kept_connection_routes_events_and_answers_by_request() {
        let conn = open_with(
            "box",
            fake_box(&format!(
                "echo 'Welcome to the box'; echo '{READY}'; read a; \
                 echo '{{\"id\":1,\"event\":{{\"event\":\"progress\",\"step\":\"fetch\"}}}}'; \
                 echo '{{\"id\":1,\"ok\":{{\"done\":true}}}}'; read b"
            )),
        )
        .unwrap();
        let seen = Arc::new(Mutex::new(Vec::new()));
        let sink = Arc::clone(&seen);
        let got =
            conn.request("sync_run", &json!({ "id": "tg" }), Some(Arc::new(move |e| sink.lock().unwrap().push(e))));
        assert_eq!(got.unwrap(), json!({ "done": true }));
        assert_eq!(*seen.lock().unwrap(), vec![json!({ "event": "progress", "step": "fetch" })]);
        let lost = conn.request("sync_run", &json!({ "id": "tg" }), Some(Arc::new(|_| ()))).unwrap_err();
        assert!(lost.to_string().contains("The connection to box was lost"), "{lost}");
        assert!(!conn.alive.load(Ordering::SeqCst));
    }

    #[test]
    fn a_box_that_never_says_ready_is_explained_from_ssh_s_exit() {
        let e = open_with("box", fake_box("echo 'ssh: Could not resolve hostname box' >&2; exit 255")).err().unwrap();
        assert!(e.to_string().contains("Could not reach box over SSH: ssh: Could not resolve hostname box"), "{e}");
        let other = r#"{"ready":true,"protocol":2,"version":"9.0.0"}"#;
        let newer = open_with("box", fake_box(&format!("echo '{other}'; read a"))).err().unwrap();
        assert!(newer.to_string().contains("(9.0.0) speaks another version"), "{newer}");
    }

    #[test]
    fn only_a_loopback_callback_on_an_ordinary_port_is_forwarded() {
        let page = |redirect: &str| {
            format!("https://accounts.example.com/o/oauth2/auth?client_id=1&redirect_uri={redirect}&state=x")
        };
        assert_eq!(callback_port(&page("http%3A%2F%2F127.0.0.1%3A53682%2F")), Some(53682));
        assert_eq!(callback_port(&page("http://localhost:4199/callback")), Some(4199));
        for refused in
            ["http://127.0.0.1:80/", "http://127.0.0.1/", "http://evil.example:5000/", "https://127.0.0.1:5000/"]
        {
            assert_eq!(callback_port(&page(refused)), None, "{refused}");
        }
        assert_eq!(callback_port("https://zoom.us/oauth/authorize?client_id=1"), None);
        assert_eq!(callback_port("not a url"), None);
    }

    #[test]
    fn a_forward_to_a_port_already_in_use_says_so_before_starting_ssh() {
        let held = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = held.local_addr().unwrap().port();
        let why = Forward::open("box", port).err().unwrap();
        assert!(why.contains(&format!("Port {port} on this computer is used by another program")), "{why}");
    }
}
