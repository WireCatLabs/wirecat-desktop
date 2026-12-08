use crate::catalog::{self, Tool};
use crate::install::Running;
use crate::paths;
use crate::run::{self, RunError};
use crate::signin_steps::Parser;
pub use crate::signin_steps::SignInEvent;
use serde::Deserialize;
use std::collections::HashMap;
use std::io::Write;
use std::path::PathBuf;
use std::process::ChildStdin;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::ipc::Channel;

/// `wa` ends its history wait on SIGTERM and then answers with what it kept; this is its time to do so.
pub const GRACE: Duration = Duration::from_secs(5);
/// The code renews until someone scans it, then the phone's history can take minutes on a large account; a code sent
/// by Telegram or a page approved in the browser fits inside it too.
const TIMEOUT: Duration = Duration::from_mins(15);
/// The code a run past `TIMEOUT` fails with; not `timeout`, which the tools use for a QR code nobody scanned.
pub const TOOK_TOO_LONG: &str = "took_too_long";

pub type Answer = zeroize::Zeroizing<String>;

const KEY: &str = "sign-in:";

/// The running sign-in of one tool, in `Running`; its stop removes the key.
pub fn key(id: &str) -> String {
    format!("{KEY}{id}")
}

/// The tool a `Running` key signs in to, if it is a sign-in's.
pub fn signing_in(key: &str) -> Option<&str> {
    key.strip_prefix(KEY)
}

/// Starts the tool's sign-in key unless a sign-in to it, or an install or update of its package, runs; the refusal is
/// the sentence the window shows.
fn claim(tool: &'static Tool, running: &Running) -> Result<String, String> {
    let key = key(&tool.id);
    let package = &catalog::owner(tool).id;
    if running.start_unless(&key, |k| k == package) {
        return Ok(key);
    }
    Err(if running.busy(package) {
        format!("{} is being installed or updated. Sign in when it is done.", tool.name)
    } else {
        format!("A {} sign-in is still running or stopping. Try again in a few seconds.", tool.name)
    })
}

/// One sign-in per tool, none while its package installs; steps and the result arrive on `events`.
pub fn run_guarded(tool: &'static Tool, prepared: &Prepared, running: &Running, events: &Channel<SignInEvent>) {
    let send = |e: SignInEvent| {
        let _ = events.send(e);
    };
    match claim(tool, running) {
        Err(message) => send(failed(message)),
        Ok(key) => {
            run(tool, prepared, &|| !running.is_running(&key), &send);
            running.finish(&key);
        }
    }
}

/// Each running sign-in's stdin, open for its answers; dropped, and so closed, when the run ends.
fn answers() -> &'static Mutex<HashMap<String, ChildStdin>> {
    static A: OnceLock<Mutex<HashMap<String, ChildStdin>>> = OnceLock::new();
    A.get_or_init(Mutex::default)
}

/// What the owner typed in the window before the run: each reaches the tool only if the method names its flag.
#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Inputs {
    pub address: Option<String>,
    pub password: Option<String>,
    /// The text of the owner's own OAuth client JSON, not a path: the window has no file paths.
    pub client_file: Option<String>,
    /// Sign in in the browser with the tool's own app, which a new mail profile for Gmail would not do by itself.
    #[serde(default)]
    pub oauth: bool,
    /// The owner turned "Allow changes" off: the provider is asked for reading only.
    #[serde(default)]
    pub read_only: bool,
    /// The portal a local application signs in to; its id and key come with it, the key in `password`.
    pub portal: Option<String>,
    pub app_id: Option<String>,
    /// The site and the user name an application password belongs to; the password comes in `password`.
    pub site: Option<String>,
    pub login: Option<String>,
    /// The GitHub user or organization the sign-in reads, typed in the plan or picked from the tool's own list.
    pub owner: Option<String>,
}

/// A run ready to start: its words, the variables it reads, and the client file it may name, removed with this.
pub struct Prepared {
    pub args: Vec<String>,
    env: Vec<(String, Answer)>,
    /// The whole stdin of a method that reads its secret until EOF; nothing else is ever written to it.
    stdin: Option<Answer>,
    /// Variables the tool would read ahead of what the owner typed; removed from this run.
    unset: Vec<String>,
    _client: Option<ClientFile>,
    /// A setup flow's answers: stdin's first line, then stdin stays open for the tool's `needs` questions.
    first: Option<Answer>,
}

/// A setup flow's `apply` run (`setup_flow.rs`): the answers of the path reach the tool on stdin, never as arguments.
pub fn setup_apply(profile: &str, answers: Answer) -> Result<Prepared, String> {
    if answers.contains(['\n', '\r']) {
        return Err("The answers are one line of JSON.".into());
    }
    let args = crate::setup_flow::apply_args(profile)?;
    Ok(Prepared { args, env: Vec::new(), stdin: None, unset: Vec::new(), _client: None, first: Some(answers) })
}

/// The catalog's words for the method with the profile the owner chose or named; never a default one.
pub fn args(tool: &Tool, method: &str, profile: &str, inputs: Inputs) -> Result<Prepared, String> {
    let method = tool
        .sign_in
        .as_ref()
        .and_then(|s| s.methods.iter().find(|m| m.id == method))
        .ok_or_else(|| format!("{} cannot sign in from the app this way", tool.name))?;
    let mut args = catalog::with_profile(&method.words, Some(profile))?;
    let mut env = Vec::new();
    let mut stdin = None;
    let mut client = None;
    let mut unset = Vec::new();
    if let Some(address) = inputs.address {
        args.extend([flag(method.address.as_ref(), "an address")?.clone(), valid_address(&address)?]);
    }
    if (method.site.is_some() && inputs.site.is_none()) || (method.login.is_some() && inputs.login.is_none()) {
        return Err("This sign-in needs the site's address and your user name.".into());
    }
    if let Some(site) = inputs.site {
        args.extend([flag(method.site.as_ref(), "a site")?.clone(), valid_site(&site)?]);
    }
    if let Some(login) = inputs.login {
        args.extend([flag(method.login.as_ref(), "a user name")?.clone(), valid_login(&login)?]);
    }
    if method.owner.is_some() && !method.is_device() && inputs.owner.is_none() {
        return Err("This sign-in needs the account or organization it reads.".into());
    }
    if let Some(owner) = inputs.owner {
        args.extend([flag(method.owner.as_ref(), "an account or organization")?.clone(), valid_owner(&owner)?]);
    }
    let app = method.portal.is_some();
    if app && (inputs.portal.is_none() || inputs.app_id.is_none() || inputs.password.is_none()) {
        return Err("A local application signs in with its portal, Application ID and Application key.".into());
    }
    if let Some(portal) = inputs.portal {
        args.extend([flag(method.portal.as_ref(), "a portal")?.clone(), valid_portal(&portal)?]);
    }
    if app {
        // b24 takes these ahead of --client-id and stdin, so one left in the owner's shell would win silently.
        unset.extend([
            format!("{}_BITRIX24_CLIENT_ID", tool.storage.env),
            format!("{}_BITRIX24_CLIENT_SECRET", tool.storage.env),
        ]);
    }
    if let Some(id) = inputs.app_id {
        args.extend([flag(method.app_id.as_ref(), "an application")?.clone(), valid_app_id(&id)?]);
    }
    if let Some(password) = inputs.password {
        let password = Answer::new(password);
        if app {
            stdin = Some(valid_app_key(&password)?);
        } else if method.stdin && method.id == "webhook" {
            stdin = Some(valid_webhook(&password)?);
        } else if password.is_empty() || password.len() > 1024 || password.chars().any(char::is_control) {
            return Err("The password is one line of at most 1024 characters.".into());
        } else if method.stdin {
            stdin = Some(password);
        } else {
            env.push((flag(method.password.as_ref(), "a password")?.clone(), password));
        }
    }
    // A tool that reads its secret until EOF would wait forever on a pipe kept open for answers.
    if method.stdin && stdin.is_none() {
        return Err("This sign-in needs the password. Type it and start again.".into());
    }
    if let Some(json) = inputs.client_file {
        let name = flag(method.client_file.as_ref(), "an app of your own")?;
        let file = ClientFile::write(&json)?;
        args.extend([name.clone(), file.path().to_string_lossy().into_owned()]);
        client = Some(file);
    } else if inputs.oauth {
        args.extend(method.oauth.clone().ok_or_else(|| "This sign-in takes no browser choice.".to_string())?);
    }
    if inputs.read_only {
        args.extend(read_only_words(tool, method, || crate::tools::installed_version(tool))?);
    }
    Ok(Prepared { args, env, stdin, unset, _client: client, first: None })
}

/// An older copy refuses the option it does not know, and one whose version cannot be read counts as older, as the
/// window's switch does.
fn read_only_words(
    tool: &Tool,
    method: &catalog::SignInMethod,
    version: impl FnOnce() -> Option<String>,
) -> Result<Vec<String>, String> {
    let words = method.read_only.clone().ok_or_else(|| "This sign-in cannot ask for reading only.".to_string())?;
    if let Some(min) = &method.read_only_min_version
        && crate::tools::older(version().as_deref(), min)
    {
        return Err(format!("{} signs in for reading only from version {min}. Update it first.", tool.name));
    }
    Ok(words)
}

fn flag<'a>(name: Option<&'a String>, what: &str) -> Result<&'a String, String> {
    name.ok_or_else(|| format!("This sign-in takes no {what}."))
}

/// One address, never a flag: the tool's discovery takes it from here.
fn valid_address(address: &str) -> Result<String, String> {
    let address = address.trim();
    let shaped = address.split_once('@').is_some_and(|(user, domain)| {
        !user.is_empty()
            && domain.contains('.')
            && !domain.starts_with('.')
            && !domain.ends_with('.')
            && !domain.contains('@')
    });
    if !shaped
        || address.len() > 254
        || address.starts_with('-')
        || address.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return Err("Type the whole mail address, such as name@example.com.".into());
    }
    Ok(address.to_string())
}

/// A profile already signed in to the portal the owner is about to sign in to, and whose webhook it holds.
#[derive(specta::Type, serde::Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Signed {
    pub profile: String,
    /// The employee's id the portal names; None when the portal did not answer.
    pub user: Option<String>,
}

const IDENTITY: Duration = Duration::from_secs(30);

/// Every profile of the tool on `host`, with the employee its webhook acts as. The portal is asked only for a profile
/// on the same host; the address never leaves the tool.
pub fn on_portal(tool: &Tool, host: &str) -> Result<Vec<Signed>, String> {
    let sign_in = tool.sign_in.as_ref();
    let words = sign_in.and_then(|s| s.identity.as_ref()).ok_or_else(|| format!("{} keeps no portal", tool.name))?;
    let host = host.trim().to_ascii_lowercase();
    let mut found = Vec::new();
    for profile in crate::tools::profiles(tool)?.unwrap_or_default() {
        if profile.signed_in == Some(false) {
            continue;
        }
        let args = catalog::with_profile(words, Some(&profile.name))?;
        let Ok((_, Some(local))) = crate::skills::call(tool, &args, IDENTITY) else { continue };
        if local["item"]["portal"].as_str().map(str::to_ascii_lowercase).as_deref() != Some(host.as_str()) {
            continue;
        }
        let user = sign_in.and_then(|s| s.identity_check.as_ref()).and_then(|check| {
            let asked: Vec<String> = args.iter().cloned().chain([check.clone()]).collect();
            let (_, json) = crate::skills::call(tool, &asked, IDENTITY).ok()?;
            user_id(&json?["item"]["user"]["id"])
        });
        found.push(Signed { profile: profile.name, user });
    }
    Ok(found)
}

/// What a profile's sign-in lets the tool do at the provider, so signing in again starts from it and never widens it
/// unasked.
#[derive(specta::Type, serde::Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SignInAccess {
    /// The tool keeps a sign-in for the profile.
    pub saved: bool,
    /// The tool's `access.provider` (`read-write`, `read`, `unknown`); None when it did not say.
    pub provider: Option<String>,
}

/// From the tool's own `session status` (the catalog's `identity` words); the profile list first, so a new profile is
/// not asked.
pub fn access(tool: &Tool, profile: &str) -> Result<SignInAccess, String> {
    let words = tool.sign_in.as_ref().and_then(|s| s.identity.as_ref());
    let words = words.ok_or_else(|| format!("{} does not report its sign-in", tool.name))?;
    let profiles = crate::tools::profiles(tool)?.unwrap_or_default();
    if !profiles.iter().any(|p| p.name == profile && p.signed_in != Some(false)) {
        return Ok(SignInAccess { saved: false, provider: None });
    }
    let (out, json) = crate::skills::call(tool, &catalog::with_profile(words, Some(profile))?, IDENTITY)?;
    match json {
        Some(v) if out.code == Some(0) => Ok(access_of(&v)),
        _ => Err(crate::skills::failure(&out, json.as_ref())),
    }
}

fn access_of(json: &serde_json::Value) -> SignInAccess {
    let item = &json["item"];
    let said = item["access"]["provider"].as_str().filter(|p| ["read-write", "read", "unknown"].contains(p));
    let provider = said.or_else(|| calendar_access(&item["scopes"]));
    SignInAccess { saved: item["state"] != "missing", provider: provider.map(str::to_string) }
}

/// gcal names its access only after asking Google (`--check`), which fails on an expired sign-in, the usual reason to
/// sign in again; the scopes its plain status lists say the same offline.
fn calendar_access(scopes: &serde_json::Value) -> Option<&'static str> {
    const SCOPE: &str = "https://www.googleapis.com/auth/calendar";
    let held: Vec<&str> = scopes.as_array()?.iter().filter_map(serde_json::Value::as_str).collect();
    if held.iter().any(|s| *s == SCOPE || *s == format!("{SCOPE}.events")) {
        Some("read-write")
    } else if held.iter().any(|s| *s == format!("{SCOPE}.readonly")) {
        Some("read")
    } else {
        None
    }
}

fn user_id(v: &serde_json::Value) -> Option<String> {
    v.as_str().map(str::to_string).or_else(|| v.as_u64().map(|n| n.to_string())).filter(|s| !s.is_empty())
}

/// A Bitrix24 incoming webhook as the portal shows it, `https://<portal>/rest/<user id>/<secret>/`. The error never
/// repeats it: the secret is part of the address.
fn valid_webhook(address: &Answer) -> Result<Answer, String> {
    let refused = || "This is not an incoming webhook address. Copy the whole address Bitrix24 shows.".to_string();
    let text = address.trim();
    let rest = text.strip_prefix("https://").ok_or_else(refused)?;
    let (host, path) = rest.split_once('/').ok_or_else(refused)?;
    // REST 3.0 pastes carry `api/` after `rest/`; b24 takes both.
    let mut parts = path.split('/').filter(|p| *p != "api");
    let shaped = !host.is_empty()
        && host.contains('.')
        && host.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':'))
        && parts.next() == Some("rest")
        && parts.next().is_some_and(|user| !user.is_empty() && user.chars().all(|c| c.is_ascii_digit()))
        && parts.next().is_some_and(|key| {
            !key.is_empty() && key.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-'))
        });
    if !shaped || text.len() > 512 || text.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err(refused());
    }
    Ok(Answer::new(text.to_string()))
}

/// A site as cli-core's `siteValue` takes it (`service-api-manifest.ts`): `https://` in any case or none, then a host
/// with an optional port and path. Never `http`, a user, a password, a query or a flag, so nothing but the site's
/// address reaches `--site`; the tool lower-cases the host and checks what a URL makes of it.
fn valid_site(site: &str) -> Result<String, String> {
    static SHAPE: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| {
        regex::Regex::new(r"^(?i:https://)?[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*(:\d{1,5})?(/[A-Za-z0-9._~%-]+)*/*$").unwrap()
    });
    let site = site.trim();
    if site.len() > 253 || site.starts_with('-') || !SHAPE.is_match(site) {
        return Err("Type the site's address, such as blog.example.com or https://example.com/blog.".into());
    }
    Ok(site.to_string())
}

/// An owner as cli-core's `checkOwner` takes it: a letter or digit, then letters, digits, `.`, `_` and `-`. Never a
/// flag, a space or a path, so nothing but the name reaches `--owner`.
pub(crate) fn valid_owner(owner: &str) -> Result<String, String> {
    static SHAPE: std::sync::LazyLock<regex::Regex> =
        std::sync::LazyLock::new(|| regex::Regex::new(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$").unwrap());
    let owner = owner.trim();
    if !SHAPE.is_match(owner) {
        return Err("Type the account or organization name as the service shows it, such as octo-org.".into());
    }
    Ok(owner.to_string())
}

/// The user name the application password belongs to: one line, never a flag, and no colon, which Basic sign-in would
/// read as the start of the password.
fn valid_login(login: &str) -> Result<String, String> {
    let login = login.trim();
    if login.is_empty()
        || login.chars().count() > 100
        || login.starts_with('-')
        || login.contains(':')
        || login.chars().any(char::is_control)
    {
        return Err("Type your user name: one line, without a colon.".into());
    }
    Ok(login.to_string())
}

/// A portal's host as b24's `--portal` takes it: no scheme, port or path, so nothing but a name reaches the flag.
fn valid_portal(portal: &str) -> Result<String, String> {
    let host = portal.trim().to_ascii_lowercase();
    let shaped = host.len() <= 253
        && host.contains('.')
        && !host.starts_with(['-', '.'])
        && !host.ends_with('.')
        && host.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '.' | '-'));
    if !shaped {
        return Err("Type the portal's address, such as mycompany.bitrix24.ru.".into());
    }
    Ok(host)
}

/// Bitrix24 shows the Application ID as `local.<hex>.<digits>`; any shape of id is let through, never one that reads
/// as a flag.
fn valid_app_id(id: &str) -> Result<String, String> {
    let id = id.trim();
    let shaped = !id.is_empty()
        && id.len() <= 128
        && !id.starts_with('-')
        && id.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'));
    if !shaped {
        return Err("This is not an Application ID. Copy the client_id Bitrix24 shows for the application.".into());
    }
    Ok(id.to_string())
}

/// The application's key; the error never repeats it.
fn valid_app_key(key: &Answer) -> Result<Answer, String> {
    let text = key.trim();
    if text.is_empty() || text.len() > 256 || text.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("This is not an Application key. Copy the client_secret Bitrix24 shows for the application.".into());
    }
    Ok(Answer::new(text.to_string()))
}

/// The owner's client JSON in a folder only they can open, for one run; the tool keeps the client with its sign-in,
/// so the file goes when the run ends.
struct ClientFile {
    dir: PathBuf,
}

impl ClientFile {
    const MAX: usize = 64 * 1024;

    fn write(json: &str) -> Result<Self, String> {
        let refused =
            || "This is not an OAuth client file. Download the JSON of a Desktop app client again.".to_string();
        if json.len() > Self::MAX {
            return Err(refused());
        }
        let value: serde_json::Value = serde_json::from_str(json).map_err(|_| refused())?;
        let client = value.get("installed").or_else(|| value.get("web")).ok_or_else(refused)?;
        if client["client_id"].as_str().is_none_or(|id| id.trim().is_empty()) {
            return Err(refused());
        }
        let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_nanos());
        let dir = std::env::temp_dir().join(format!("wirecat-client-{}-{nanos}", std::process::id()));
        let mut folder = std::fs::DirBuilder::new();
        #[cfg(unix)]
        std::os::unix::fs::DirBuilderExt::mode(&mut folder, 0o700);
        folder.create(&dir).map_err(|e| format!("Could not keep the client file for the sign-in: {e}"))?;
        let file = Self { dir };
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
        options
            .open(file.path())
            .and_then(|mut f| f.write_all(json.as_bytes()))
            .map_err(|e| format!("Could not keep the client file for the sign-in: {e}"))?;
        Ok(file)
    }

    fn path(&self) -> PathBuf {
        self.dir.join("client.json")
    }
}

impl Drop for ClientFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

/// Writes one answer and a newline to the running sign-in. The error never repeats the answer: it may reach the
/// window's error list.
pub fn answer(id: &str, value: &Answer) -> Result<(), String> {
    // A line break would answer the next question too, before the owner saw it.
    if value.chars().any(char::is_control) {
        return Err("An answer is one line, without tabs or line breaks.".into());
    }
    let mut kept = answers().lock().unwrap();
    let stdin = kept.get_mut(&key(id)).ok_or("The sign-in has already ended.")?;
    stdin
        .write_all(value.as_bytes())
        .and_then(|()| stdin.write_all(b"\n"))
        .and_then(|()| stdin.flush())
        .map_err(|_| "The tool stopped before it read the answer.".to_string())
}

pub fn run(tool: &Tool, prepared: &Prepared, stopped: &dyn Fn() -> bool, send: &dyn Fn(SignInEvent)) {
    let Some(bin) = crate::tools::program(&tool.bin) else {
        return send(failed(format!("{} is not installed.", tool.name)));
    };
    let refs: Vec<&str> = prepared.args.iter().map(String::as_str).collect();
    let mut cmd = run::command(&bin, &refs, Some(&paths::search_path()));
    for (name, value) in &prepared.env {
        cmd.env(name, value.as_str());
    }
    for name in &prepared.unset {
        cmd.env_remove(name);
    }
    let mut parser = if prepared.first.is_some() { Parser::setup() } else { Parser::default() };
    let mut outcome = None;
    let k = key(&tool.id);
    let result = run::stream_stoppable(
        cmd,
        TIMEOUT,
        stopped,
        GRACE,
        |stdin| hand_stdin(prepared, &k, stdin),
        |line| match parser.read(line) {
            Some(e @ (SignInEvent::Done { .. } | SignInEvent::Failed { .. })) => outcome = Some(e),
            Some(e) => send(e),
            None => {}
        },
    );
    answers().lock().unwrap().remove(&k);
    send(finish(&tool.name, result, outcome, stopped()));
}

/// A secret read until EOF is written and stdin closed; otherwise stdin stays open for answers, after a setup flow's
/// answers on its first line.
fn hand_stdin(prepared: &Prepared, key: &str, mut stdin: ChildStdin) {
    if let Some(secret) = &prepared.stdin {
        let _ = stdin.write_all(secret.as_bytes()).and_then(|()| stdin.write_all(b"\n"));
        return;
    }
    if let Some(first) = &prepared.first {
        let _ = stdin.write_all(first.as_bytes()).and_then(|()| stdin.write_all(b"\n")).and_then(|()| stdin.flush());
    }
    answers().lock().unwrap().insert(key.to_string(), stdin);
}

/// What the run ended with. A stop during the history wait still answers `done` with what was kept; a stop before
/// that, or a kill after the grace, is `stopped`, whatever the tool said on its way out.
fn finish(
    name: &str,
    result: Result<Option<i32>, RunError>,
    outcome: Option<SignInEvent>,
    stopped: bool,
) -> SignInEvent {
    match (result, outcome) {
        (Ok(_), Some(done @ SignInEvent::Done { .. })) => done,
        (Err(RunError::Cancelled) | Ok(_), _) if stopped => SignInEvent::Stopped,
        (Ok(_), Some(failure)) => failure,
        (Ok(code), None) => failed(match code {
            Some(code) => format!("{name} stopped with exit code {code} and said nothing about the sign-in."),
            None => format!("{name} was stopped by the system before the sign-in finished."),
        }),
        (Err(RunError::TimedOut), _) => SignInEvent::Failed {
            message: format!("The sign-in took longer than {} minutes.", TIMEOUT.as_secs() / 60),
            code: Some(TOOK_TOO_LONG.into()),
            reason: None,
            details: None,
        },
        (Err(e), _) => failed(format!("Could not run {name}: {e}.")),
    }
}

fn failed(message: String) -> SignInEvent {
    let code = crate::memo_cli::unknown_to_cli(&message).then(|| crate::signin_steps::NEEDS_UPDATE.to_string());
    SignInEvent::Failed { message, code, reason: None, details: None }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::run::Line;

    #[test]
    fn a_sign_in_waits_for_an_install_of_its_package() {
        let tg = catalog::tool("tg").unwrap();
        let running = Running::default();
        assert!(running.start("tg"));
        assert!(claim(tg, &running).unwrap_err().contains("being installed"));
        running.finish("tg");
        assert_eq!(claim(tg, &running).unwrap(), key("tg"));
        assert!(claim(tg, &running).unwrap_err().contains("still running"));
    }

    #[test]
    fn an_answer_with_a_line_break_never_reaches_the_tool() {
        for bad in ["123\n456", "code\r", "a\tb"] {
            let refused = answer("tg", &Answer::new(bad.into())).unwrap_err();
            assert!(refused.contains("one line"), "{bad:?}: {refused}");
            assert!(!refused.contains(bad), "the error never repeats the answer");
        }
    }

    #[test]
    fn a_stop_is_done_only_when_the_tool_answered() {
        let done = SignInEvent::Done { already_linked: false, received: None };
        let refused = failed("cancelled".into());
        assert_eq!(finish("wa", Ok(Some(0)), Some(done.clone()), true), done);
        assert_eq!(finish("wa", Ok(Some(143)), Some(refused.clone()), true), SignInEvent::Stopped);
        assert_eq!(finish("wa", Err(RunError::Cancelled), None, true), SignInEvent::Stopped);
        assert_eq!(finish("wa", Ok(Some(2)), Some(refused.clone()), false), refused);
        assert!(matches!(finish("wa", Ok(Some(1)), None, false), SignInEvent::Failed { .. }));
        assert!(matches!(
            finish("wa", Err(RunError::TimedOut), None, false),
            SignInEvent::Failed { code: Some(c), .. } if c == TOOK_TOO_LONG
        ));
    }

    #[test]
    fn a_failure_naming_an_option_the_tool_lacks_asks_for_an_update() {
        let old = failed("error: unknown option '--answer-stdin'".into());
        assert!(matches!(old, SignInEvent::Failed { code: Some(c), .. } if c == crate::signin_steps::NEEDS_UPDATE));
        assert!(matches!(failed("cancelled".into()), SignInEvent::Failed { code: None, .. }));
    }

    fn words(tool: &str, method: &str, profile: &str) -> Result<Vec<String>, String> {
        args(catalog::tool(tool).unwrap(), method, profile, Inputs::default()).map(|p| p.args)
    }

    #[test]
    fn runs_the_catalogs_words_for_a_method_and_a_profile_the_owner_named() {
        assert_eq!(words("wa", "qr", "personal").unwrap(), ["personal", "session", "start", "qr", "--json"]);
        assert_eq!(
            words("tg", "phone", "work").unwrap(),
            ["work", "session", "start", "phone", "--json", "--answer-stdin"]
        );
        for bad in ["", "--help", "a;rm -rf ~", "../x y"] {
            assert!(words("wa", "qr", bad).is_err(), "{bad}");
        }
        assert_eq!(
            words("wa", "phone", "personal").unwrap(),
            ["personal", "session", "start", "phone", "--json", "--answer-stdin"]
        );
        assert!(words("memo", "qr", "personal").is_err());
        assert!(catalog::tool("nope").is_err());
    }

    #[test]
    fn what_the_owner_typed_goes_only_where_the_method_names_it() {
        let email = catalog::tool("email").unwrap();
        let typed = |address: &str, password: Option<&str>| Inputs {
            address: Some(address.into()),
            password: password.map(str::to_string),
            ..Inputs::default()
        };
        let imap = args(email, "imap", "work", typed(" me@example.com ", None)).unwrap();
        assert_eq!(imap.args, ["work", "session", "start", "--json", "--answer-stdin", "--address", "me@example.com"]);
        for bad in ["--help@x.com", "me", "me@localhost", "a b@x.com", "me\n@x.com", "@x.com"] {
            assert!(args(email, "imap", "work", typed(bad, None)).is_err(), "{bad}");
        }
        for method in ["microsoft", "gmail", "imap"] {
            let refused = args(email, method, "work", typed("me@example.com", Some("x")));
            assert!(refused.is_err(), "{method}: the tool asks the password on stdin");
        }
        assert!(args(catalog::tool("tg").unwrap(), "qr", "work", typed("me@x.com", None)).is_err());
    }

    #[test]
    fn a_webhook_goes_only_to_stdin_and_a_bad_one_is_never_repeated() {
        let b24 = catalog::tool("bitrix").unwrap();
        let hook = "https://acme.bitrix24.ru/rest/12/s3cr3tk3y/";
        let typed = |text: &str| Inputs { password: Some(text.into()), ..Inputs::default() };
        assert!(args(b24, "webhook", "work", typed("https://acme.bitrix24.ru/rest/api/12/s3cr3tk3y/")).is_ok());
        let prepared = args(b24, "webhook", "work", typed(&format!(" {hook} "))).unwrap();
        assert_eq!(prepared.args, ["work", "session", "start", "--json"]);
        assert_eq!(prepared.env.len(), 0);
        assert_eq!(prepared.unset.len(), 0);
        assert_eq!(prepared.stdin.as_deref().map(String::as_str), Some(hook));
        for bad in [
            "http://acme.bitrix24.ru/rest/12/s3cr3tk3y/",
            "https://acme.bitrix24.ru/rest/x/s3cr3tk3y/",
            "https://acme.bitrix24.ru/crm/12/s3cr3tk3y/",
            "https://acme.bitrix24.ru/rest/12/",
            "https://acme.bitrix24.ru/rest/12/s3cr3t k3y/",
            "--help",
        ] {
            let error = args(b24, "webhook", "work", typed(bad)).err().unwrap();
            assert!(!error.contains("s3cr3t"), "{error}");
        }
        assert!(
            args(b24, "webhook", "work", Inputs { address: Some("me@x.com".into()), ..Inputs::default() }).is_err()
        );
    }

    #[test]
    fn an_application_password_goes_only_to_stdin_with_the_site_and_user_as_flags() {
        let wordpress = catalog::tool("wordpress").unwrap();
        let typed = |site: &str, login: &str, password: &str| Inputs {
            site: Some(site.into()),
            login: Some(login.into()),
            password: Some(password.into()),
            ..Inputs::default()
        };
        let prepared =
            args(wordpress, "app-password", "blog", typed(" blog.example.com ", "editor", "abcd efgh ijkl")).unwrap();
        assert_eq!(
            prepared.args,
            ["blog", "session", "start", "--json", "--site", "blog.example.com", "--login", "editor"]
        );
        assert_eq!(prepared.env.len(), 0);
        assert_eq!(prepared.stdin.as_deref().map(String::as_str), Some("abcd efgh ijkl"));
        let path = args(wordpress, "app-password", "blog", typed("https://example.com/blog", "Jo Doe", "x")).unwrap();
        assert_eq!(path.args[5], "https://example.com/blog");
        for site in ["HTTPS://Blog.Example.com/", "localhost:8443", "blog.example.com/news/"] {
            assert!(args(wordpress, "app-password", "blog", typed(site, "editor", "x")).is_ok(), "{site}");
        }
        for (site, login) in [
            ("http://blog.example.com", "editor"),
            ("https://me:pw@blog.example.com", "editor"),
            ("--help", "editor"),
            ("-blog.example.com", "editor"),
            ("blog.example.com/a b", "editor"),
            ("blog.example.com?x=1", "editor"),
            ("blog.example.com", "a:b"),
            ("blog.example.com", "--help"),
            ("blog.example.com", ""),
        ] {
            let error = args(wordpress, "app-password", "blog", typed(site, login, "s3cr3t")).err().unwrap();
            assert!(!error.contains("s3cr3t"), "{error}");
        }
        let no_site = Inputs { login: Some("editor".into()), password: Some("x".into()), ..Inputs::default() };
        assert!(args(wordpress, "app-password", "blog", no_site).is_err());
        let no_password =
            Inputs { site: Some("blog.example.com".into()), login: Some("editor".into()), ..Inputs::default() };
        assert!(args(wordpress, "app-password", "blog", no_password).is_err(), "wordpress would wait for stdin");
        let linear = catalog::tool("linear").unwrap();
        let site = Inputs { site: Some("blog.example.com".into()), password: Some("x".into()), ..Inputs::default() };
        assert!(args(linear, "token", "work", site).is_err(), "a method without --site takes no site");
    }

    fn github() -> Tool {
        let mut entry = crate::community::tests::sample();
        entry["signIn"]["methods"] = serde_json::json!([
            { "id": "app", "label": "WireCat App", "words": ["{profile}", "session", "start", "--json"],
              "kind": "device", "owner": "--owner" },
            { "id": "token", "label": "Token", "words": ["{profile}", "session", "start", "token", "--json"],
              "stdin": true, "owner": "--owner" },
        ]);
        serde_json::from_value(entry).unwrap()
    }

    #[test]
    fn an_owner_is_a_flag_the_token_needs_and_the_device_sign_in_takes_when_chosen() {
        let github = github();
        let owner = |name: &str| Inputs { owner: Some(name.into()), ..Inputs::default() };
        assert_eq!(
            args(&github, "app", "work", Inputs::default()).unwrap().args,
            ["work", "session", "start", "--json"]
        );
        assert_eq!(
            args(&github, "app", "work", owner(" Octo-Org ")).unwrap().args,
            ["work", "session", "start", "--json", "--owner", "Octo-Org"]
        );
        let token = Inputs { password: Some("t0ken".into()), ..owner("octo.org_2") };
        let prepared = args(&github, "token", "work", token).unwrap();
        assert_eq!(prepared.args, ["work", "session", "start", "token", "--json", "--owner", "octo.org_2"]);
        assert_eq!(prepared.stdin.as_deref().map(String::as_str), Some("t0ken"));
        let no_owner = Inputs { password: Some("t0ken".into()), ..Inputs::default() };
        assert!(args(&github, "token", "work", no_owner).err().unwrap().contains("account or organization"));
        for bad in ["--help", "-x", "a b", "a/b", "", "octo;id", &"a".repeat(101)] {
            assert!(args(&github, "app", "work", owner(bad)).is_err(), "{bad}");
        }
        let linear = catalog::tool("linear").unwrap();
        let typed = Inputs { password: Some("x".into()), ..owner("octo-org") };
        assert!(args(linear, "token", "work", typed).is_err(), "a method without --owner takes no owner");
    }

    #[test]
    fn a_database_password_goes_only_to_stdin_and_a_csv_file_needs_none() {
        let asterisk = catalog::tool("pbx").unwrap();
        let typed = |text: &str| Inputs { password: Some(text.into()), ..Inputs::default() };
        for method in ["mysql", "postgres"] {
            let prepared = args(asterisk, method, "office", typed("pa ss;word")).unwrap();
            assert_eq!(prepared.args, ["office", "session", "start", "--json"]);
            assert_eq!(prepared.env.len(), 0);
            assert_eq!(prepared.stdin.as_deref().map(String::as_str), Some("pa ss;word"));
            for bad in ["", "s3cr3t\nx"] {
                let error = args(asterisk, method, "office", typed(bad)).err().unwrap();
                assert!(!error.contains("s3cr3t"), "{error}");
            }
        }
        for method in ["mysql", "postgres"] {
            assert!(args(asterisk, method, "office", Inputs::default()).is_err(), "{method}: pbx would wait for stdin");
        }
        let csv = args(asterisk, "csv", "office", Inputs::default()).unwrap();
        assert_eq!(csv.args, ["office", "session", "start", "--json"]);
        assert!(csv.stdin.is_none());
        assert!(args(asterisk, "csv", "office", typed("x")).is_err(), "Master.csv takes no password");
    }

    #[test]
    fn a_local_application_passes_its_portal_and_id_as_flags_and_its_key_only_on_stdin() {
        let b24 = catalog::tool("bitrix").unwrap();
        let typed = |portal: &str, id: &str, key: &str| Inputs {
            portal: Some(portal.into()),
            app_id: Some(id.into()),
            password: Some(key.into()),
            ..Inputs::default()
        };
        let prepared =
            args(b24, "app", "work", typed(" Acme.Bitrix24.ru ", "local.0123abcd.45678901", " k3y5ecr3t ")).unwrap();
        assert_eq!(
            prepared.args,
            [
                "work",
                "session",
                "start",
                "--json",
                "--portal",
                "acme.bitrix24.ru",
                "--client-id",
                "local.0123abcd.45678901"
            ]
        );
        assert_eq!(prepared.env.len(), 0);
        assert_eq!(prepared.stdin.as_deref().map(String::as_str), Some("k3y5ecr3t"));
        assert!(!prepared.args.iter().any(|a| a.contains("k3y5ecr3t")));
        assert_eq!(prepared.unset, ["WCB24_BITRIX24_CLIENT_ID", "WCB24_BITRIX24_CLIENT_SECRET"]);
        for (portal, id) in [
            ("https://acme.bitrix24.ru/", "local.1"),
            ("acme", "local.1"),
            ("-x.ru", "local.1"),
            ("acme.ru:8443", "local.1"),
            ("acme.ru", "--help"),
            ("acme.ru", "local 1"),
            ("acme.ru", ""),
        ] {
            assert!(args(b24, "app", "work", typed(portal, id, "k")).is_err(), "{portal} {id}");
        }
        for bad in ["s3cr3t key", "s3cr3t\nx", ""] {
            let error = args(b24, "app", "work", typed("acme.ru", "local.1", bad)).err().unwrap();
            assert!(bad.is_empty() || !error.contains("s3cr3t"), "{error}");
        }
        let without_key =
            Inputs { portal: Some("acme.ru".into()), app_id: Some("local.1".into()), ..Inputs::default() };
        assert!(args(b24, "app", "work", without_key).is_err(), "b24 would read an empty key as a webhook");
        let hook = Inputs { portal: Some("acme.ru".into()), ..Inputs::default() };
        assert!(args(b24, "webhook", "work", hook).is_err(), "the webhook takes no portal");
    }

    #[test]
    fn gmail_by_browser_asks_for_oauth_unless_an_own_client_file_already_does() {
        let email = catalog::tool("email").unwrap();
        let google = Inputs { oauth: true, ..Inputs::default() };
        let words = args(email, "gmail", "work", google).unwrap().args;
        assert_eq!(words, ["work", "session", "start", "--json", "--answer-stdin", "--method", "oauth"]);
        let json = r#"{"installed":{"client_id":"1.apps.googleusercontent.com","client_secret":"s"}}"#;
        let own = Inputs { oauth: true, client_file: Some(json.into()), ..Inputs::default() };
        let prepared = args(email, "gmail", "work", own).unwrap();
        assert!(!prepared.args.contains(&"--method".to_string()));
        assert!(args(email, "imap", "work", Inputs { oauth: true, ..Inputs::default() }).is_err());
    }

    #[test]
    fn reading_only_adds_the_methods_own_words_from_its_version_and_is_refused_where_it_has_none() {
        for (id, min) in [("drive", "0.82.0"), ("gcal", "0.42.0")] {
            let tool = catalog::tool(id).unwrap();
            let method = &tool.sign_in.as_ref().unwrap().methods[0];
            assert_eq!(read_only_words(tool, method, || Some(min.into())).unwrap(), ["--access", "read"], "{id}");
            assert!(read_only_words(tool, method, || Some("0.1.0".into())).unwrap_err().contains(min), "{id}");
            assert!(read_only_words(tool, method, || None).is_err(), "{id}: an unread version counts as older");
        }
        let read = Inputs { read_only: true, ..Inputs::default() };
        assert!(args(catalog::tool("tg").unwrap(), "qr", "work", read).is_err());
    }

    #[test]
    fn the_access_a_sign_in_holds_is_the_tools_own_word_and_a_missing_one_is_not_saved() {
        use serde_json::json;
        let status = |item: serde_json::Value| access_of(&json!({ "item": item }));
        let read = status(json!({"state": "saved", "access": {"provider": "read", "wirecat": "on"}}));
        assert_eq!(read, SignInAccess { saved: true, provider: Some("read".into()) });
        assert_eq!(status(json!({"state": "saved", "scopes": []})).provider, None, "a version that does not say");
        assert_eq!(status(json!({"state": "saved", "access": {"provider": "admin"}})).provider, None);
        assert!(!status(json!({"state": "missing", "verified": false})).saved);
        let scopes = |list: &[&str]| status(json!({"state": "saved", "scopes": list})).provider;
        let calendar = "https://www.googleapis.com/auth/calendar";
        let events = format!("{calendar}.events");
        let readonly = format!("{calendar}.readonly");
        assert_eq!(scopes(&[&readonly, &events]).as_deref(), Some("read-write"), "gcal offline, no --check");
        assert_eq!(scopes(&[calendar]).as_deref(), Some("read-write"));
        assert_eq!(scopes(&["openid", &readonly]).as_deref(), Some("read"));
        assert_eq!(scopes(&["openid"]), None);
    }

    #[test]
    fn an_own_client_file_is_private_and_gone_after_the_run() {
        let gcal = catalog::tool("gcal").unwrap();
        let json = r#"{"installed":{"client_id":"1.apps.googleusercontent.com","client_secret":"s"}}"#;
        let own = |text: &str| Inputs { client_file: Some(text.into()), ..Inputs::default() };
        let prepared = args(gcal, "browser", "personal", own(json)).unwrap();
        let path = PathBuf::from(prepared.args.last().unwrap());
        assert_eq!(prepared.args[prepared.args.len() - 2], "--client-file");
        assert_eq!(std::fs::read_to_string(&path).unwrap(), json);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(std::fs::metadata(&path).unwrap().permissions().mode() & 0o777, 0o600);
        }
        drop(prepared);
        assert!(!path.exists());
        for bad in ["{}", "not json", r#"{"installed":{"client_id":""}}"#] {
            assert!(args(gcal, "browser", "personal", own(bad)).is_err(), "{bad}");
        }
        assert!(args(catalog::tool("zm").unwrap(), "browser", "personal", own(json)).is_err());
    }

    #[test]
    fn a_setup_flows_answers_go_only_to_stdin_as_one_line() {
        let prepared = setup_apply("office", Answer::new(r#"{"db":"pa ss;word"}"#.into())).unwrap();
        assert_eq!(prepared.args, ["office", "setup", "run", "apply", "--json", "--answer-stdin"]);
        assert!(prepared.env.is_empty() && prepared.stdin.is_none());
        assert!(setup_apply("office", Answer::new("{}\n{}".into())).is_err());
        assert!(setup_apply("--help", Answer::new("{}".into())).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn a_setup_run_reads_its_answers_first_and_its_questions_after() {
        let prepared = setup_apply("office", Answer::new(r#"{"db":"x"}"#.into())).unwrap();
        let k = key("pbx");
        let cmd = run::command(
            std::path::Path::new("sh"),
            &[
                "-c",
                r#"read a; echo '{"event":"needs","field":"code","secret":false,"prompt":"code"}' >&2; read b; echo "{\"item\":{\"a\":${#a},\"b\":${#b}}}""#,
            ],
            None,
        );
        let mut out = String::new();
        let result = run::stream_stoppable(
            cmd,
            Duration::from_secs(10),
            || false,
            GRACE,
            |stdin| hand_stdin(&prepared, &k, stdin),
            |line| match line {
                Line::Err(_) => answer("pbx", &Answer::new("12345".into())).unwrap(),
                Line::Out(l) => out.push_str(&l),
            },
        );
        answers().lock().unwrap().remove(&k);
        assert_eq!(result.unwrap(), Some(0));
        assert_eq!(out.trim(), r#"{"item":{"a":10,"b":5}}"#);
    }

    #[test]
    fn an_answer_to_no_running_sign_in_fails_without_repeating_it() {
        let error = answer("drive", &Answer::new("not-a-real-password".into())).unwrap_err();
        assert!(!error.contains("not-a-real-password"), "{error}");
    }

    #[cfg(unix)]
    #[test]
    fn answers_reach_the_tool_one_line_each() {
        let tool = catalog::tool("zm").unwrap();
        let k = key(&tool.id);
        let cmd = run::command(
            std::path::Path::new("sh"),
            &[
                "-c",
                r#"echo '{"event":"needs","field":"code","secret":false,"prompt":"code"}' >&2; read a; echo "{\"item\":{\"len\":${#a}}}""#,
            ],
            None,
        );
        let mut seen = Vec::new();
        let result = run::stream_stoppable(
            cmd,
            Duration::from_secs(10),
            || false,
            GRACE,
            |stdin| {
                answers().lock().unwrap().insert(k.clone(), stdin);
            },
            |line| {
                let mut parser = Parser::default();
                if let Some(e) = parser.read(line) {
                    if matches!(e, SignInEvent::Needs { .. }) {
                        answer("zm", &Answer::new("12345".into())).unwrap();
                    }
                    seen.push(e);
                }
            },
        );
        answers().lock().unwrap().remove(&k);
        assert_eq!(result.unwrap(), Some(0));
        assert!(matches!(seen.last(), Some(SignInEvent::Done { .. })), "{seen:?}");
    }
}
