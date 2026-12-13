use crate::catalog::Tool;
use crate::community::Source;
use crate::provenance::{self, Refusal};
use crate::{node, npm_prefix, own_pnpm, paths, redact, run, skills, system, tools};
use serde::Serialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::ipc::Channel;

const PNPM_WIRECAT_NOW: &str = "--config.minimum-release-age-exclude=@wirecat/*";
const INSTALL_TIMEOUT: Duration = Duration::from_mins(15);

#[derive(specta::Type, Serialize, Clone)]
// `rename_all` renames only the variants; the fields need `rename_all_fields` to reach the interface as camelCase.
#[serde(rename_all = "camelCase", rename_all_fields = "camelCase", tag = "event")]
pub enum InstallEvent {
    Step {
        step: Step,
    },
    /// What the verify step does now, so the interface says it instead of one long "Verifying".
    Check {
        what: Check,
    },
    Log {
        line: String,
        stderr: bool,
    },
    Done {
        version: String,
        path: String,
        shadowed_by: Option<String>,
        skills: skills::SkillRefresh,
        path_fix: Option<crate::terminal_path::PathFix>,
    },
    Removed,
    Failed {
        reason: Reason,
        message: String,
        hint: Option<String>,
    },
}

#[derive(specta::Type, Serialize, Clone, Copy)]
#[serde(rename_all = "camelCase")]
#[serde(rename = "InstallCheck")]
pub enum Check {
    /// Putting the tool's folder on the PATH and asking the shells whether they find it.
    Path,
    /// Running the tool once for its version.
    Start,
    /// Refreshing the copies of its skill, after an update.
    Skills,
}

#[derive(specta::Type, Serialize, Clone, Copy)]
#[serde(rename_all = "camelCase")]
#[serde(rename = "InstallStep")]
pub enum Step {
    Check,
    Install,
    Remove,
    Verify,
}

#[derive(specta::Type, Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
#[serde(rename = "FailReason")]
pub enum Reason {
    Requirements,
    Permission,
    Network,
    Timeout,
    /// No space left on the drive (ENOSPC).
    Disk,
    /// A proxy or a company certificate sits between the computer and the registry.
    Proxy,
    /// Windows refused a path that is too long.
    LongPath,
    /// bun installed an own tool, and bun cannot be pointed at the registry its review read.
    OwnToolBun,
    Cancelled,
    Verify,
    /// The release could not be confirmed as built by the tool's own release workflow (`provenance.rs`).
    Unconfirmed,
    /// A community tool, while the signed list it comes from has expired or is gone (`registry.rs`).
    ListExpired,
    /// A sync of the package runs: npm would replace the program under it.
    Syncing,
    /// A sign-in to one of the package's tools runs.
    SigningIn,
    /// Another install, update or removal of the package runs.
    Busy,
    Failed,
}

/// What runs, and what was asked to stop but has not exited yet. A stopped run keeps its slot until it finishes: a
/// sign-in started in its grace time would get the answers typed for the old one, and an install or a reset would run
/// under a sync or a backup that is still writing.
#[derive(Default)]
pub struct Running(Mutex<Keys>);

#[derive(Default)]
struct Keys {
    live: HashSet<String>,
    stopping: HashSet<String>,
}

impl Keys {
    fn busy(&self, id: &str) -> bool {
        self.live.contains(id) || self.stopping.contains(id)
    }
}

impl Running {
    pub fn start(&self, id: &str) -> bool {
        self.start_unless(id, |_| false)
    }
    /// Starts `id` unless it, or any running or stopping key `conflicts` names, is busy; checked under one lock.
    pub fn start_unless(&self, id: &str, conflicts: impl Fn(&str) -> bool) -> bool {
        self.start_or_holder(id, conflicts).is_ok()
    }
    /// `start_unless` that names the run in the way: `id` itself, or the first key `conflicts` names.
    pub fn start_or_holder(&self, id: &str, conflicts: impl Fn(&str) -> bool) -> Result<(), String> {
        let mut keys = self.0.lock().unwrap();
        if keys.busy(id) {
            return Err(id.to_string());
        }
        if let Some(holder) = keys.live.iter().chain(&keys.stopping).find(|k| conflicts(k)) {
            return Err(holder.clone());
        }
        keys.live.insert(id.to_string());
        Ok(())
    }
    pub fn finish(&self, id: &str) {
        let mut keys = self.0.lock().unwrap();
        keys.live.remove(id);
        keys.stopping.remove(id);
    }
    /// False once the run was asked to stop: the run's own loop reads this to end.
    pub fn is_running(&self, id: &str) -> bool {
        self.0.lock().unwrap().live.contains(id)
    }
    /// Running, or stopped and not yet exited.
    pub fn busy(&self, id: &str) -> bool {
        self.0.lock().unwrap().busy(id)
    }
    pub fn cancel(&self, id: &str) {
        let mut keys = self.0.lock().unwrap();
        if keys.live.remove(id) {
            keys.stopping.insert(id.to_string());
        }
    }
    /// Every run is asked to stop, as when the computer that started them over SSH went away.
    pub fn cancel_all(&self) {
        let mut keys = self.0.lock().unwrap();
        let live = std::mem::take(&mut keys.live);
        keys.stopping.extend(live);
    }
}

#[derive(Debug)]
struct Failure(Reason, String, Option<String>);

/// Installs or updates an official tool with the app's pnpm, moving an npm copy there; another tool, or a copy from the
/// user's own pnpm, bun or Volta, with the manager that owns it, so an update never leaves a second copy behind.
pub fn install(tool: &Tool, running: &Running, events: &Channel<InstallEvent>) {
    guarded(tool, running, events, &|t, r, e| install_steps(t, r, e, None));
}

/// The release the owner reviewed: its version, and its `dist.integrity`, which install checks the registry still
/// gives before anything runs.
pub struct Pin<'a> {
    pub version: &'a str,
    pub integrity: &'a str,
}

/// Installs exactly `version`, the one the owner reviewed, then runs `verify` on what was installed before the install
/// counts as done; an own tool's first run is checked against its review this way (`own_tools.rs`).
/// Whether the install ended done; `verify` failing counts as not.
pub fn install_reviewed(
    tool: &Tool,
    pin: &Pin,
    running: &Running,
    events: &Channel<InstallEvent>,
    verify: &dyn Fn() -> Result<(), String>,
) -> bool {
    guarded(tool, running, events, &|t, r, e| {
        let done = install_steps(t, r, e, Some(pin))?;
        verify().map_err(|why| Failure(Reason::Verify, why, None))?;
        Ok(done)
    })
}

/// Removes every copy of the tool, each with the manager that installed it. Data stays; see `storage.rs`.
pub fn uninstall(tool: &Tool, running: &Running, events: &Channel<InstallEvent>) {
    guarded(tool, running, events, &uninstall_steps);
}

/// What the refusal says, in English for a report; the interface words each reason in the owner's language.
fn held_message(reason: Reason) -> &'static str {
    match reason {
        Reason::Syncing => {
            "A sync of this tool is running, and npm would replace the program under it. Wait until the sync finishes, \
             or stop it, then try again."
        }
        Reason::SigningIn => "A sign-in to this tool is running. Finish or cancel it, then try again.",
        _ => "This tool is already being installed, updated or removed. Wait until that finishes, then try again.",
    }
}

/// Starts the package's install key unless a sync of it or a sign-in to one of its tools runs: npm would replace the
/// program under either, which then fails halfway (or, on Windows, npm fails because the program is open). The
/// refusal names which one holds it, so the owner is told what to wait for or stop.
fn claim(tool: &Tool, running: &Running) -> Result<(), Reason> {
    let syncs = crate::sync::package_prefix(&tool.id);
    let signs_in = |k: &str| {
        crate::signin::signing_in(k)
            .and_then(|id| crate::catalog::tool(id).ok())
            .is_some_and(|t| crate::catalog::owner(t).id == tool.id)
    };
    running.start_or_holder(&tool.id, |k| k.starts_with(&syncs) || signs_in(k)).map_err(|holder| {
        if holder.starts_with(&syncs) {
            Reason::Syncing
        } else if signs_in(&holder) {
            Reason::SigningIn
        } else {
            Reason::Busy
        }
    })
}

type Steps<'a> = &'a dyn Fn(&Tool, &Running, &Channel<InstallEvent>) -> Result<InstallEvent, Failure>;

fn guarded(tool: &Tool, running: &Running, events: &Channel<InstallEvent>, steps: Steps) -> bool {
    if let Err(reason) = claim(tool, running) {
        let _ = events.send(InstallEvent::Failed { reason, message: held_message(reason).into(), hint: None });
        return false;
    }
    // A command server keeps running the program npm is about to replace, and may hold its files open.
    let _paused = crate::cli_server::pause();
    let result = steps(tool, running, events);
    running.finish(&tool.id);
    let ok = result.is_ok();
    let _ = events.send(match result {
        Ok(done) => done,
        Err(Failure(reason, message, hint)) => InstallEvent::Failed { reason, message, hint },
    });
    ok
}

fn install_steps(
    tool: &Tool,
    running: &Running,
    events: &Channel<InstallEvent>,
    pinned: Option<&Pin>,
) -> Result<InstallEvent, Failure> {
    let send = |e| {
        let _ = events.send(e);
    };
    send(InstallEvent::Step { step: Step::Check });
    listed_release_allowed(tool.source, crate::registry::list_state())?;
    let ready = system::readiness();
    if !ready.node.ok {
        return Err(Failure(
            Reason::Requirements,
            format!("Node.js {}.", ready.node.problem.as_deref().unwrap_or("is missing")),
            Some(
                "Let WireCat set up Node.js for you, or install Node.js 22.16 or newer (24 recommended) yourself."
                    .into(),
            ),
        ));
    }
    let detected = tools::detect(tool, false);
    let switching = detected.installs.is_empty() && detected.switch_from.is_some();
    let installs = if switching { tools::replaced_installs(tool, false) } else { detected.installs };
    let owned = |i: &&tools::Install| !switching && own_pnpm::owns(&paths::untilde(&i.path));
    let previous = installs.iter().find(owned).and_then(|i| i.version.clone());
    let existing = installs.into_iter().next();
    let shared = shared_install(tool.source, existing.as_ref());
    let manager = if shared { "pnpm" } else { existing.as_ref().map_or("npm", |i| i.manager) };
    // The exact version, not `@latest`: it is the one whose provenance is checked, and a manager that still holds new
    // releases back then fails loudly instead of quietly installing an older one.
    let wanted = match pinned {
        Some(pin) => pin.version.to_string(),
        None => retry_on_network(&|| !running.is_running(&tool.id), &send, "npm view", || {
            let latest = tools::latest_version_checked(&tool.package).map_err(|log| classify_registry(&log))?;
            let viewed =
                semver::Version::parse(&latest).map_err(|_| classify_registry("network: unreadable version"))?;
            Ok(newer_of(viewed, crate::preflight::newest_version(&tool.package)).to_string())
        })?,
    };
    let spec = format!("{}@{wanted}", tool.package);
    let scope = (tool.source == Source::Own).then(|| tool.package.split('/').next().unwrap_or_default());
    let (program_path, args, uses_npm) = install_program(shared, manager, &spec, scope, &ready)?;
    let args: Vec<&str> = args.iter().map(String::as_str).collect();

    confirm_release(tool, &wanted, pinned.map(|p| p.integrity), &send)?;
    let prefix = uses_npm.then(|| install_prefix(existing.as_ref())).flatten();

    send(InstallEvent::Step { step: Step::Install });
    install_notes_tool(tool, switching, running, events)?;
    let program_path = match program_path {
        Some(path) => path,
        None => set_up_pnpm(tool, running, &send)?,
    };
    let install = |what: &str| {
        retry_on_network(&|| !running.is_running(&tool.id), &send, "the installation", || {
            run_manager(&program_path, &args, prefix.as_deref(), tool, running, &send, what)
        })
    };
    install("Installation")?;

    send(InstallEvent::Step { step: Step::Verify });
    send(InstallEvent::Check { what: Check::Path });
    let mut path_fix = prefix.as_deref().and_then(|p| npm_prefix::reachable_from_terminal(p, &tool.id, &tool.bin));
    let extra: Vec<_> = if shared {
        own_pnpm::bin_dir().into_iter().collect()
    } else {
        prefix.clone().or_else(system::npm_prefix).map(|p| npm_prefix::bin_dir(&p)).into_iter().collect()
    };
    paths::refresh(&extra);
    send(InstallEvent::Check { what: Check::Start });
    let mut state = tools::detect(tool, true);
    if shared {
        let shared = Shared { wanted: &wanted, previous: previous.as_deref(), again: &|| install("Installing again") };
        state = move_to_shared(tool, &shared, state, running, &send)?;
        path_fix = own_pnpm::bin_dir().and_then(|dir| reachable_own(&tool.id, &dir));
        prune_store(&send);
    }
    let first = state.installs.first().ok_or_else(|| {
        Failure(
            Reason::Verify,
            format!("The install finished, but `{}` is not on your PATH.", tool.bin),
            Some(path_hint(&extra)),
        )
    })?;
    let version = first.version.clone().ok_or_else(|| {
        Failure(
            Reason::Verify,
            format!("`{} --version` did not run: {}", tool.bin, first.problem.clone().unwrap_or_default()),
            None,
        )
    })?;
    let ours = state
        .installs
        .iter()
        .find(|i| if shared { own_pnpm::owns(&paths::untilde(&i.path)) } else { i.manager == manager })
        .unwrap_or(first);
    held_back(manager, tool, &wanted, ours)?;
    retire_replaced(tool, running, &send);
    let shadowed_by = (ours.path != first.path).then(|| first.path.clone());
    // Only an update: copies left by an uninstalled version are the owner's to refresh, and a first install stays fast.
    let skills = if existing.is_some() {
        send(InstallEvent::Check { what: Check::Skills });
        skills::refresh(tool, &version, |line| send(InstallEvent::Log { line, stderr: false }))
    } else {
        skills::SkillRefresh::default()
    };
    Ok(InstallEvent::Done { version, path: ours.path.clone(), shadowed_by, skills, path_fix })
}

/// The version the manager installed, against the one asked for.
fn held_back(manager: &str, tool: &Tool, wanted: &str, ours: &tools::Install) -> Result<(), Failure> {
    if let Some(got) = ours.version.as_deref()
        && wanted != got
    {
        return Err(Failure(
            Reason::Verify,
            format!("{manager} installed {} {got}, not {wanted}.", tool.bin),
            Some(format!(
                "{manager} may hold back new releases for a while. Try again later, or run `{manager} add --global {}@{wanted}` yourself.",
                tool.package
            )),
        ));
    }
    Ok(())
}

/// The program and words that install `spec`, and whether it is npm. `None` is the app's pnpm, set up once the
/// release is confirmed.
fn install_program(
    shared: bool,
    manager: &str,
    spec: &str,
    scope: Option<&str>,
    ready: &system::Readiness,
) -> Result<(Option<PathBuf>, Vec<String>, bool), Failure> {
    Ok(if shared {
        (None, own_pnpm::add_args(spec, &[PNPM_WIRECAT_NOW]), false)
    } else {
        let (program, args) = install_command(manager, spec, scope)?;
        let path = paths::find(program).ok_or_else(|| {
            Failure(
                Reason::Requirements,
                format!("{program} was not found."),
                Some(format!("{manager} installed this tool; reinstall {program} or install Node.js again.")),
            )
        })?;
        if program == "npm" && ready.npm_prefix_writable == Some(false) {
            return Err(Failure(
                Reason::Permission,
                format!("npm installs into {}, which needs administrator rights.", ready.npm_prefix.clone().unwrap_or_default()),
                Some("Let WireCat set up its own Node.js in your home folder, or point npm at one: npm config set prefix ~/.npm-global.".into()),
            ));
        }
        (Some(path), args, program == "npm")
    })
}

/// Official tools go through the app's pnpm, also when npm installed them before: the next update moves them (owner,
/// 2026-11-27). A copy from the user's own pnpm, bun or Volta stays with that manager. Own and community tools keep
/// npm: their releases are checked against what npm reports, and their builds are not on the app's list.
fn shared_install(source: Source, existing: Option<&tools::Install>) -> bool {
    source == Source::Official
        && existing.is_none_or(|copy| copy.manager == "npm" || own_pnpm::owns(&paths::untilde(&copy.path)))
}

/// Installs the app's pnpm the first time a tool needs it, after checking that pnpm's own release workflow built it.
fn set_up_pnpm(tool: &Tool, running: &Running, send: &dyn Fn(InstallEvent)) -> Result<PathBuf, Failure> {
    if let Some(program) = own_pnpm::working() {
        return Ok(program);
    }
    if own_pnpm::program().is_some() {
        send(InstallEvent::Log { line: "WireCat's pnpm does not start; installing it again.".into(), stderr: false });
    }
    let npm = paths::find("npm").ok_or_else(|| {
        Failure(
            Reason::Requirements,
            "npm was not found, so pnpm cannot be set up.".into(),
            Some("Let WireCat set up Node.js for you, or install Node.js again.".into()),
        )
    })?;
    send(InstallEvent::Log {
        line: format!("Setting up pnpm {}, so the tools share one copy of their files…", own_pnpm::VERSION),
        stderr: false,
    });
    provenance::confirm_built_by(&npm, "pnpm", own_pnpm::VERSION, own_pnpm::BUILT_BY).map_err(
        |refusal| match refusal {
            Refusal::Unreachable(detail) => specific(&detail, cfg!(windows)).unwrap_or_else(|| {
                Failure(
                    Reason::Network,
                    "Could not check pnpm with the npm registry.".into(),
                    Some("Check your internet connection or proxy, then try again.".into()),
                )
            }),
            Refusal::Unconfirmed(detail) => Failure(
                Reason::Unconfirmed,
                format!("pnpm {} could not be confirmed as built by its release workflow: {detail}", own_pnpm::VERSION),
                Some("Try again later. If it keeps happening, tell WireCat with Report a problem.".into()),
            ),
        },
    )?;
    let (prefix, args) = own_pnpm::setup_args()
        .ok_or_else(|| Failure(Reason::Requirements, "There is no folder for the app's data.".into(), None))?;
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    retry_on_network(&|| !running.is_running(&tool.id), send, "the pnpm setup", || {
        run_manager(&npm, &args, Some(&prefix), tool, running, send, "Setting up pnpm")
    })?;
    own_pnpm::working().ok_or_else(|| {
        Failure(Reason::Verify, format!("npm finished, but pnpm {} does not start.", own_pnpm::VERSION), None)
    })
}

/// `--version` alone proves little: pnpm skips build scripts it was not told to run, and the tool then starts and
/// fails only once a command opens its store. So the store driver's build is checked, and the tool lists its commands,
/// which loads every command it has. A tool with no doctor is not built on cli-core and has no `commands`.
fn check_shared(tool: &Tool, wanted: &str, state: &tools::ToolState) -> Result<PathBuf, Failure> {
    let copy = state.installs.iter().find(|i| own_pnpm::owns(&paths::untilde(&i.path))).ok_or_else(|| {
        Failure(Reason::Verify, format!("pnpm finished, but `{}` is not in its folder.", tool.bin), None)
    })?;
    if copy.version.as_deref() != Some(wanted) {
        return Err(Failure(
            Reason::Verify,
            format!(
                "pnpm installed {} {}, not {wanted}.",
                tool.bin,
                copy.version.as_deref().unwrap_or("that does not start")
            ),
            copy.problem.clone(),
        ));
    }
    if let Some(unbuilt) = own_pnpm::unbuilt_drivers_of(&tool.package).first() {
        return Err(Failure(
            Reason::Verify,
            format!("The database driver at {} was not built.", paths::tilde(&unbuilt.to_string_lossy())),
            Some("Try again. If it keeps happening, tell WireCat with Report a problem.".into()),
        ));
    }
    let program = paths::untilde(&copy.path);
    if tool.doctor.is_empty() {
        return Ok(program);
    }
    let out = run::run(&program, &["commands", "--json"], Some(&paths::search_path()), Duration::from_mins(1))
        .map_err(|e| Failure(Reason::Verify, format!("`{} commands` did not run: {e}", tool.bin), None))?;
    if out.code != Some(0) || out.json().is_none() {
        let said = redact::text(out.stderr.lines().last().unwrap_or_default());
        return Err(Failure(Reason::Verify, format!("`{} commands` failed: {said}", tool.bin), None));
    }
    Ok(program)
}

/// What `move_to_shared` needs from the install: the version it asked for, the version the app's pnpm had before,
/// and the same install once more.
struct Shared<'a> {
    wanted: &'a str,
    previous: Option<&'a str>,
    again: &'a dyn Fn() -> Result<(), Failure>,
}

/// After the app's pnpm installed: the check, then the npm copies go, background units first. A copy that fails the
/// check is installed once more, which runs a build that did not finish; one that fails again goes, and the copy from
/// before stays or comes back, so the tool is never left without one.
fn move_to_shared(
    tool: &Tool,
    shared: &Shared,
    state: tools::ToolState,
    running: &Running,
    send: &dyn Fn(InstallEvent),
) -> Result<tools::ToolState, Failure> {
    let new_copy = match check_shared(tool, shared.wanted, &state) {
        Ok(copy) => copy,
        Err(Failure(_, why, _)) => {
            send(InstallEvent::Log { line: format!("{why} Installing it once more."), stderr: false });
            let again = (shared.again)().and_then(|()| {
                paths::refresh(&own_pnpm::bin_dir().into_iter().collect::<Vec<_>>());
                check_shared(tool, shared.wanted, &tools::detect(tool, true))
            });
            match again {
                Ok(copy) => copy,
                Err(Failure(reason, message, hint)) => {
                    let kept = undo_shared(tool, shared, running, send);
                    return Err(Failure(reason, message, kept.or(hint)));
                }
            }
        }
    };
    if npm_copies(tool).next().is_none() {
        return Ok(state);
    }
    repoint_background(tool, &new_copy, send);
    retire_npm_copies(tool, running, send);
    paths::refresh(&own_pnpm::bin_dir().into_iter().collect::<Vec<_>>());
    Ok(tools::detect(tool, true))
}

/// A copy that failed its check would win over the npm copy as the newer one, so it goes; the npm copy keeps working.
/// When the app's pnpm held the tool before, that version is installed back instead: removing it would leave none.
/// What the owner keeps, for the failure's hint.
fn undo_shared(tool: &Tool, shared: &Shared, running: &Running, send: &dyn Fn(InstallEvent)) -> Option<String> {
    let pnpm = own_pnpm::program()?;
    let (args, what, kept) = match shared.previous {
        Some(version) if version == shared.wanted => return None,
        Some(version) => (
            own_pnpm::add_args(&format!("{}@{version}", tool.package), &[PNPM_WIRECAT_NOW]),
            "Installing the version from before",
            format!("{} {version}, the version from before, is installed back and keeps working.", tool.bin),
        ),
        None => (
            own_pnpm::remove_args(&tool.package),
            "Removing the copy that failed its check",
            "The copy from before keeps working.".to_string(),
        ),
    };
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let undone = run_manager(&pnpm, &args, None, tool, running, send, what);
    paths::refresh(&own_pnpm::bin_dir().into_iter().collect::<Vec<_>>());
    undone.ok().map(|()| kept)
}

/// Removes the files of versions no tool uses any more. Best effort: skipped while another tool installs, as pnpm
/// would remove packages under that install.
fn prune_store(send: &dyn Fn(InstallEvent)) {
    let (Some(pnpm), Some(args)) = (own_pnpm::program(), own_pnpm::prune_args()) else { return };
    let Ok(_alone) = own_pnpm::RUNS.try_write() else { return };
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let mut cmd = run::command(&pnpm, &args, Some(&paths::search_path()));
    own_pnpm::configure(&mut cmd);
    let line = match run::run_command(cmd, Duration::from_mins(5)) {
        Ok(out) if out.code == Some(0) => {
            let said = format!("{}\n{}", out.stdout, out.stderr);
            let freed = said.lines().map(str::trim).find(|l| l.starts_with("Removed") && l.contains(" files ("));
            format!("Tidied the tools' shared files{}.", freed.map_or_else(String::new, |f| format!(": {f}")))
        }
        Ok(out) => {
            format!("The shared files were not tidied: {}", redact::text(out.stderr.lines().last().unwrap_or_default()))
        }
        Err(e) => format!("The shared files were not tidied: {e}"),
    };
    send(InstallEvent::Log { line, stderr: false });
}

/// A background unit runs the program path it was written with, and the npm copy is about to go: each profile's unit
/// is written again by the new copy (`server install` rewrites it), and a running server restarts on it.
fn repoint_background(tool: &Tool, new_copy: &Path, send: &dyn Fn(InstallEvent)) {
    use crate::background::{self, Background, BackgroundAction};
    if tool.background.is_none() {
        return;
    }
    let Ok(Some(profiles)) = tools::profiles(tool) else { return };
    for profile in profiles {
        let Ok(before) = background::status(tool, &profile.name) else { continue };
        let running = matches!(before, Background::Running { .. });
        // `server install` also turns on the start at login, so a unit the owner turned off is left: the app writes it
        // again when they start the server from the Tools page.
        let unit = matches!(
            before,
            Background::Running { starts_at_login: Some(true), .. }
                | Background::Stopped { starts_at_login: Some(true), .. }
        );
        let mut steps = Vec::new();
        if running {
            steps.push(BackgroundAction::Stop);
        }
        if unit {
            steps.push(BackgroundAction::Keep);
        }
        if running {
            steps.push(BackgroundAction::Start);
        }
        for action in steps {
            let line = match background::rerun(tool, new_copy, &profile.name, action) {
                Ok(()) => continue,
                Err(why) => format!("The background server of {} did not move to the new copy: {why}", profile.name),
            };
            send(InstallEvent::Log { line, stderr: true });
            break;
        }
    }
}

/// Takes the notes folders over from the package a switch replaces.
const NOTES_TOOL: &str = "files";

/// The notes tool goes in before the switch when the old program reads notes folders and the notes tool is missing:
/// its first start takes the folders from the old program's settings, which the new program's first start moves.
fn install_notes_tool(
    tool: &Tool,
    switching: bool,
    running: &Running,
    events: &Channel<InstallEvent>,
) -> Result<(), Failure> {
    let Some(notes) = crate::catalog::tool(NOTES_TOOL).ok().filter(|_| switching) else { return Ok(()) };
    let Some(src) = notes.notes_setup.as_ref() else { return Ok(()) };
    let Some(old) = tool.replaces.as_ref() else { return Ok(()) };
    if tools::installed(notes) {
        return Ok(());
    }
    let Some(program) = tools::program(&old.bin) else { return Ok(()) };
    let words: Vec<&str> = src.folders.iter().map(String::as_str).collect();
    let listed = run::run(&program, &words, Some(&paths::search_path()), Duration::from_secs(30)).ok();
    let folders = listed.and_then(|o| o.json()).map_or(0, |v| v["items"].as_array().map_or(0, Vec::len));
    if folders == 0 {
        return Ok(());
    }
    let _ = events.send(InstallEvent::Log {
        line: format!("Your notes folders move to {}: installing {} first.", notes.name, notes.package),
        stderr: false,
    });
    if !running.start(&notes.id) {
        return Err(Failure(Reason::Busy, held_message(Reason::Busy).into(), None));
    }
    let result = install_steps(notes, running, events, None);
    running.finish(&notes.id);
    result.map(|_| ())
}

/// Removes the copies of the package this tool replaced, also when they were left beside the new one, each with the
/// manager that put it there. One that cannot go stays, with a line that says why.
fn retire_replaced(tool: &Tool, running: &Running, send: &dyn Fn(InstallEvent)) {
    let copies = tools::replaced_copies(tool);
    if copies.is_empty() {
        return;
    }
    let pnpm_home = paths::pnpm_home().map(PathBuf::from);
    for (copy, package) in copies {
        let shown = paths::tilde(&copy.to_string_lossy());
        let removed = copy_removal(&copy, package, pnpm_home.as_deref()).and_then(|plan| {
            let program = if own_pnpm::owns(&copy) {
                own_pnpm::working()
            } else {
                plan.beside(&copy).or_else(|| paths::find(plan.program))
            };
            let program = program.ok_or_else(|| format!("{} was not found", plan.program))?;
            let args: Vec<&str> = plan.args.iter().map(String::as_str).collect();
            run_manager(&program, &args, plan.prefix.as_deref(), tool, running, send, "Removing the old package")
                .map_err(|Failure(_, message, _)| message)
        });
        let line = match removed {
            Ok(()) => format!("Removed {package} at {shown}."),
            Err(why) => format!("{package} at {shown} stays: {why}"),
        };
        send(InstallEvent::Log { line, stderr: false });
    }
    paths::refresh(&[]);
}

fn npm_copies(tool: &Tool) -> impl Iterator<Item = PathBuf> {
    paths::find_all(&tool.bin).into_iter().filter(|c| paths::manager_for(c) == "npm" && !own_pnpm::owns(c))
}

/// Removes every npm copy, each with the npm it belongs to. One that cannot go stays and is listed on the tool's row,
/// with the command to remove it.
fn retire_npm_copies(tool: &Tool, running: &Running, send: &dyn Fn(InstallEvent)) {
    for copy in npm_copies(tool).collect::<Vec<_>>() {
        let shown = paths::tilde(&copy.to_string_lossy());
        let removed = copy_removal(&copy, &tool.package, None).and_then(|plan| {
            let npm = plan.beside(&copy).or_else(|| paths::find(plan.program)).ok_or("npm was not found")?;
            let args: Vec<&str> = plan.args.iter().map(String::as_str).collect();
            run_manager(&npm, &args, plan.prefix.as_deref(), tool, running, send, "Removing the npm copy")
                .map_err(|Failure(_, message, _)| message)
        });
        let line = match removed {
            Ok(()) => format!("Removed the npm copy at {shown}."),
            Err(why) => format!("The npm copy at {shown} stays: {why}"),
        };
        send(InstallEvent::Log { line, stderr: false });
    }
}

/// The app's tool folder on the terminal's PATH, once; `None` when it is there already.
fn reachable_own(id: &str, dir: &Path) -> Option<crate::terminal_path::PathFix> {
    if crate::profile::plan_folder(dir).added {
        return None;
    }
    let missing = [(id.to_string(), dir.to_path_buf())];
    Some(crate::terminal_path::apply(&missing, crate::profile::plan_folder, crate::profile::add_folder))
}

/// The manager's install line. An own tool installs from the public registry, the one its review read, for its own
/// scope too, since a scoped registry in `.npmrc` wins over `--registry`: npm takes `--@<scope>:registry=<url>` and
/// pnpm `--config.@<scope>:registry=<url>` (both checked against a scoped `.npmrc`, npm 11 and pnpm 12). bun's
/// `--registry` loses to a scope in `bunfig.toml` and it has no scoped flag, so an own tool is not installed with bun.
fn install_command(manager: &str, spec: &str, own_scope: Option<&str>) -> Result<(&'static str, Vec<String>), Failure> {
    let (program, words): (&str, Vec<&str>) = match manager {
        // pnpm 11+ waits a day before installing a new release; WireCat's own packages are exempt (owner, NEED-26).
        "pnpm" => ("pnpm", vec!["add", "--global", spec, PNPM_WIRECAT_NOW]),
        "bun" => ("bun", vec!["add", "--global", spec]),
        // `http` prints a line per package looked up and per package fetched: the only progress npm reports while it
        // downloads; at its default level it is silent until the end (`install-progress.ts` reads these lines).
        _ => ("npm", vec!["install", "--global", spec, "--no-fund", "--no-audit", "--loglevel", "http"]),
    };
    let mut args: Vec<String> = words.into_iter().map(str::to_string).collect();
    if let Some(scope) = own_scope {
        let scoped = match program {
            "npm" => format!("--{scope}:registry={OWN_REGISTRY}"),
            "pnpm" => format!("--config.{scope}:registry={OWN_REGISTRY}"),
            _ => {
                return Err(Failure(
                    Reason::OwnToolBun,
                    "bun installed this tool, and bun cannot be told which registry your own tools come from.".into(),
                    Some(
                        "Uninstall it, then add it again with Check package and Add: WireCat installs it with npm."
                            .into(),
                    ),
                ));
            }
        };
        args.push(format!("--registry={OWN_REGISTRY}"));
        args.push(scoped);
    }
    Ok((program, args))
}

/// Without a current list nothing vouches for a listed tool's newer release, or for a tool the list has dropped since.
fn listed_release_allowed(source: Source, list: crate::registry::ListState) -> Result<(), Failure> {
    use crate::registry::ListState;
    if source != Source::Community || matches!(list, ListState::Fresh | ListState::Expiring) {
        return Ok(());
    }
    Err(Failure(
        Reason::ListExpired,
        "The list of community tools is out of date, so community tools cannot be installed or updated. Installed ones keep working.".into(),
        Some("WireCat refreshes the list every day while it runs and is online. Try again after it has.".into()),
    ))
}

const OWN_REGISTRY: &str = "https://registry.npmjs.org/";

/// Checked with npm whichever manager installs: npm comes with every Node.js.
fn confirm_release(
    tool: &Tool,
    version: &str,
    integrity: Option<&str>,
    send: &impl Fn(InstallEvent),
) -> Result<(), Failure> {
    // The end-to-end test's package comes from a registry inside the test, which signs nothing.
    #[cfg(test)]
    if tool.package == crate::install_e2e::PACKAGE {
        return Ok(());
    }
    send(InstallEvent::Log {
        line: if tool.repo.is_empty() {
            format!("Checking the registry's signatures of {} {version}…", tool.package)
        } else {
            format!("Checking that {} {version} was built by {}…", tool.package, tool.repo)
        },
        stderr: false,
    });
    let npm = paths::find("npm").ok_or_else(|| {
        Failure(
            Reason::Requirements,
            "npm was not found, so this release cannot be checked.".into(),
            Some("Let WireCat set up Node.js for you, or install Node.js again.".into()),
        )
    })?;
    let checked = if tool.source == Source::Own {
        let integrity = integrity
            .ok_or_else(|| Failure(Reason::Unconfirmed, "An own tool installs only from its review.".into(), None))?;
        provenance::confirm_own(&npm, &tool.package, version, &tool.repo, integrity).map(|built| {
            let line = match built {
                provenance::Built::By { repo, workflow } => format!("Built by {repo} ({workflow}) on GitHub Actions."),
                provenance::Built::Unknown(why) => format!("No record of where npm built it ({why})."),
            };
            send(InstallEvent::Log { line, stderr: false });
        })
    } else {
        provenance::confirm(&npm, &tool.package, version, &tool.repo)
    };
    checked.map_err(|refusal| match refusal {
        Refusal::Unreachable(detail) => {
            send(InstallEvent::Log { line: redact::text(&detail), stderr: true });
            specific(&detail, cfg!(windows)).unwrap_or_else(|| {
                Failure(
                    Reason::Network,
                    "Could not check this release with the npm registry.".into(),
                    Some("Check your internet connection or proxy, then try again.".into()),
                )
            })
        }
        Refusal::Unconfirmed(detail) => {
            send(InstallEvent::Log { line: redact::text(&detail), stderr: true });
            // A certificate or disk problem stops the check itself; the release is not at fault.
            if let Some(failure) = specific(&detail, cfg!(windows)) {
                return failure;
            }
            Failure(
                Reason::Unconfirmed,
                format!(
                    "{} {version} could not be confirmed as built by {}, so it was not installed.",
                    tool.package,
                    if tool.repo.is_empty() { "the repository it was reviewed with" } else { &tool.repo }
                ),
                Some("Try again later. If it keeps happening, tell WireCat with Report a problem.".into()),
            )
        }
    })
}

fn install_prefix(existing: Option<&tools::Install>) -> Option<std::path::PathBuf> {
    let own = system::npm_prefix();
    match existing {
        Some(copy) => npm_prefix::for_update(&paths::untilde(&copy.path), own),
        None => npm_prefix::for_install(own),
    }
}

fn uninstall_steps(tool: &Tool, running: &Running, events: &Channel<InstallEvent>) -> Result<InstallEvent, Failure> {
    let _ = events.send(InstallEvent::Step { step: Step::Check });
    let send = |e| {
        let _ = events.send(e);
    };
    let mut plan = Vec::new();
    let mut own = false;
    let copies = paths::find_all(&tool.bin).into_iter().map(|c| (c, tool.package.as_str()));
    for (copy, package) in copies.chain(tools::replaced_copies(tool)) {
        if own_pnpm::owns(&copy) {
            own = true;
            // A tool whose folder is already gone has only its programs left, which pnpm no longer knows.
            if own_pnpm::package_dir(package).is_some() {
                let pnpm = set_up_pnpm(tool, running, &send)?;
                plan.push((pnpm, own_pnpm::remove_args(package), None));
            }
            continue;
        }
        let manager = paths::manager_for(&copy);
        let (program, args): (&str, Vec<&str>) = match manager {
            "pnpm" => ("pnpm", vec!["remove", "--global", package]),
            "bun" => ("bun", vec!["remove", "--global", package]),
            "volta" => ("volta", vec!["uninstall", package]),
            _ => ("npm", vec!["uninstall", "--global", package]),
        };
        // An nvm copy belongs to the npm of that Node version, which sits beside it.
        let beside = copy.parent().and_then(|dir| paths::which_in(program, dir.as_os_str()));
        let path = beside.or_else(|| paths::find(program)).ok_or_else(|| {
            Failure(
                Reason::Requirements,
                format!("{program} was not found, so {} cannot be removed.", paths::tilde(&copy.to_string_lossy())),
                None,
            )
        })?;
        let prefix = (program == "npm").then(|| npm_prefix::of_copy(&copy)).flatten();
        plan.push((path, args.into_iter().map(str::to_string).collect(), prefix));
    }

    let _ = events.send(InstallEvent::Step { step: Step::Remove });
    for (program, args, prefix) in &plan {
        let args: Vec<&str> = args.iter().map(String::as_str).collect();
        run_manager(program, &args, prefix.as_deref(), tool, running, &send, "Uninstalling")?;
    }
    if own {
        let old = tool.replaces.iter().map(|r| r.package.as_str());
        for shim in std::iter::once(tool.package.as_str()).chain(old).flat_map(own_pnpm::shims_of) {
            let line = match std::fs::remove_file(&shim) {
                Ok(()) => format!("Removed {}, left without its tool.", paths::tilde(&shim.to_string_lossy())),
                Err(e) => format!("{} stays: {e}", paths::tilde(&shim.to_string_lossy())),
            };
            send(InstallEvent::Log { line, stderr: false });
        }
        prune_store(&send);
    }

    let _ = events.send(InstallEvent::Step { step: Step::Verify });
    paths::refresh(&[]);
    let old = tool.replaces.as_ref().and_then(|r| paths::find(&r.bin));
    if let Some(left) = paths::find(&tool.bin).or(old) {
        return Err(Failure(
            Reason::Verify,
            format!("`{}` is still at {}.", tool.bin, paths::tilde(&left.to_string_lossy())),
            Some("It was not installed by npm or pnpm. Remove it the way you installed it.".into()),
        ));
    }
    Ok(InstallEvent::Removed)
}

#[derive(specta::Type, Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CopyRemoval {
    pub removed: bool,
    /// Why nothing ran, for the interface to say in the reader's language; `message` is the English fallback.
    pub refused: Option<CopyRefusal>,
    pub log: Vec<String>,
    pub message: Option<String>,
    pub hint: Option<String>,
}

/// Removes one unused copy of a tool, the one at `shown` (as `tools::detect` reports it), with the manager that put it
/// there. Never the copy the app runs, and only npm and pnpm: each is told exactly which global folder to act on, so the
/// other copy cannot be the one removed.
pub fn remove_copy(tool: &Tool, shown: &str, running: &Running) -> CopyRemoval {
    let refused = |why: CopyRefusal, message: String| CopyRemoval {
        removed: false,
        refused: Some(why),
        log: Vec::new(),
        message: Some(message),
        hint: None,
    };
    let target = paths::untilde(shown);
    let found = paths::find_all(&tool.bin);
    if !found.contains(&target) {
        return refused(CopyRefusal::Gone, format!("{shown} is no longer a copy of `{}`. Check again.", tool.bin));
    }
    if tools::program(&tool.bin).as_ref() == Some(&target) {
        return refused(CopyRefusal::Runs, format!("{shown} is the copy WireCat runs, so it stays."));
    }
    let plan = match copy_removal(&target, &tool.package, paths::pnpm_home().map(PathBuf::from).as_deref()) {
        Ok(plan) => plan,
        Err(message) => return refused(CopyRefusal::Manager, message),
    };
    let program = if own_pnpm::owns(&target) {
        own_pnpm::working()
    } else {
        plan.beside(&target).or_else(|| paths::find(plan.program))
    };
    let Some(program) = program else {
        return refused(
            CopyRefusal::Manager,
            format!("{} was not found, so {shown} cannot be removed here.", plan.program),
        );
    };

    if let Err(reason) = claim(tool, running) {
        return refused(CopyRefusal::Busy, held_message(reason).into());
    }
    let log = Mutex::new(Vec::new());
    let send = |e| {
        if let InstallEvent::Log { line, .. } = e {
            log.lock().unwrap().push(line);
        }
    };
    let args: Vec<&str> = plan.args.iter().map(String::as_str).collect();
    let result = run_manager(&program, &args, plan.prefix.as_deref(), tool, running, &send, "Removing the copy");
    running.finish(&tool.id);
    paths::refresh(&[]);
    let log = log.into_inner().unwrap();
    match result {
        Err(Failure(_, message, hint)) => {
            CopyRemoval { removed: false, refused: None, log, message: Some(message), hint }
        }
        Ok(()) if paths::find_all(&tool.bin).contains(&target) => CopyRemoval {
            removed: false,
            refused: None,
            log,
            message: Some(format!("{} finished, but {shown} is still there.", plan.program)),
            hint: Some("Remove it with the program that installed it.".into()),
        },
        Ok(()) => CopyRemoval { removed: true, refused: None, log, message: None, hint: None },
    }
}

#[derive(specta::Type, Serialize, Debug, PartialEq, Clone, Copy)]
#[serde(rename_all = "camelCase")]
pub enum CopyRefusal {
    /// No longer one of the copies on PATH.
    Gone,
    /// The copy the app runs.
    Runs,
    /// Not an npm or pnpm copy the app can place, or its manager is missing.
    Manager,
    /// A sync or another install holds the tool.
    Busy,
}

#[derive(Debug, PartialEq)]
struct CopyPlan {
    program: &'static str,
    args: Vec<String>,
    /// npm's global folder for this copy, given to npm as its prefix.
    prefix: Option<PathBuf>,
}

impl CopyPlan {
    /// An nvm copy belongs to the npm of that Node version, which sits beside it.
    fn beside(&self, copy: &Path) -> Option<PathBuf> {
        (self.program == "npm").then(|| copy.parent().and_then(|dir| paths::which_in("npm", dir.as_os_str()))).flatten()
    }
}

/// Whether an install can remove this copy of a package, as `retire_replaced` would.
pub fn removable(copy: &Path, package: &str) -> bool {
    copy_removal(copy, package, paths::pnpm_home().map(PathBuf::from).as_deref()).is_ok()
}

fn copy_removal(copy: &Path, package: &str, pnpm_home: Option<&Path>) -> Result<CopyPlan, String> {
    let shown = paths::tilde(&copy.to_string_lossy());
    if own_pnpm::owns(copy) {
        return Ok(CopyPlan { program: "pnpm", args: own_pnpm::remove_args(package), prefix: None });
    }
    match paths::manager_for(copy) {
        // pnpm acts on its one global folder; a copy outside it belongs to another pnpm.
        "pnpm" if pnpm_home.is_some_and(|home| copy.starts_with(home)) => Ok(CopyPlan {
            program: "pnpm",
            args: vec!["remove".into(), "--global".into(), package.into()],
            prefix: None,
        }),
        "npm" => match npm_prefix::of_copy(copy) {
            Some(prefix) => Ok(CopyPlan {
                program: "npm",
                args: vec!["uninstall".into(), "--global".into(), package.into()],
                prefix: Some(prefix),
            }),
            None => Err(format!("WireCat cannot tell which npm folder {shown} belongs to.")),
        },
        manager => Err(format!("WireCat removes only npm and pnpm copies; remove {shown} with {manager}.")),
    }
}

/// Runs npm, pnpm, bun or volta with streamed, masked output; `what` names the operation in errors. `prefix` is the
/// global folder npm acts on, whatever its own config says.
fn run_manager(
    program: &std::path::Path,
    args: &[&str],
    prefix: Option<&std::path::Path>,
    tool: &Tool,
    running: &Running,
    send: &dyn Fn(InstallEvent),
    what: &str,
) -> Result<(), Failure> {
    let name = program.file_stem().unwrap_or_default().to_string_lossy().to_string();
    send(InstallEvent::Log { line: format!("$ {name} {}", args.join(" ")), stderr: false });
    let mut tail: Vec<String> = Vec::new();
    let _shared =
        own_pnpm::is_program(program).then(|| own_pnpm::RUNS.read().unwrap_or_else(std::sync::PoisonError::into_inner));
    let mut cmd = run::command(program, args, Some(&paths::search_path()));
    if own_pnpm::is_program(program) {
        own_pnpm::configure(&mut cmd);
    } else {
        if let Some(home) = paths::pnpm_home() {
            cmd.env("PNPM_HOME", home);
        }
        if let Some(prefix) = prefix.map(std::path::Path::to_path_buf).or_else(|| node::owner_of(program)) {
            cmd.env("npm_config_prefix", prefix);
        }
    }
    let code = run::stream(
        cmd,
        INSTALL_TIMEOUT,
        || !running.is_running(&tool.id),
        |line| {
            let (line, stderr) = match line {
                run::Line::Out(l) => (l, false),
                run::Line::Err(l) => (l, true),
            };
            let line = redact::text(&line);
            // A package URL such as `node-gyp-build` would otherwise pick the wrong failure in `classify`.
            if !line.starts_with("npm http ") {
                tail.push(line.clone());
            }
            if tail.len() > 40 {
                tail.remove(0);
            }
            send(InstallEvent::Log { line, stderr });
        },
    )
    .map_err(|e| match e {
        run::RunError::Cancelled => Failure(Reason::Cancelled, format!("{what} cancelled."), None),
        run::RunError::TimedOut => Failure(
            Reason::Timeout,
            format!("{what} took longer than 15 minutes and was stopped."),
            Some("Check your connection and try again.".into()),
        ),
        other => Failure(Reason::Failed, other.to_string(), None),
    })?;
    if code == Some(0) { Ok(()) } else { Err(classify(&tail.join("\n"), &name)) }
}

fn classify(log: &str, program: &str) -> Failure {
    classify_on(log, program, cfg!(windows))
}

/// The `npm view` step has no program name in its text: Network unless the words say otherwise.
/// The store check (`preflight.rs`) reads the registry directly; installing an older version that `npm view` can still
/// show right after a publish would leave a tool it promised to update unable to read the store.
fn newer_of(viewed: semver::Version, fresh: Option<String>) -> semver::Version {
    fresh.and_then(|v| semver::Version::parse(&v).ok()).filter(|v| *v > viewed).unwrap_or(viewed)
}

fn classify_registry(log: &str) -> Failure {
    specific(log, cfg!(windows)).unwrap_or_else(|| {
        Failure(
            Reason::Network,
            "Could not reach the npm registry.".into(),
            Some("Check your internet connection or proxy, then try again.".into()),
        )
    })
}

/// Causes that stop an install or a check whichever step meets them, and that more tries do not cure. Disk first: a
/// full drive breaks every later step. Certificates before the generic network words, as a proxy that rewrites
/// certificates also shows up as a failed fetch.
fn specific(log: &str, windows: bool) -> Option<Failure> {
    let l = log.to_lowercase();
    let has = |words: &[&str]| words.iter().any(|k| l.contains(k));
    if has(&["enospc", "no space left"]) {
        Some(Failure(
            Reason::Disk,
            "There is not enough free space on the drive.".into(),
            Some("A tool needs about 200 MB. Free some space on the drive npm installs to, then try again.".into()),
        ))
    } else if has(&["path too long", "max_path", "filename or extension is too long"])
        || (windows && has(&["enametoolong"]))
    {
        Some(Failure(
            Reason::LongPath,
            "Windows refused a file path because it is too long.".into(),
            Some(
                "Turn on long paths in Settings > System > For developers (Enable long paths), then try again. \
                 No command line is needed."
                    .into(),
            ),
        ))
    } else if has(&[
        "self_signed_cert_in_chain",
        "self-signed certificate",
        "unable_to_get_issuer_cert_locally",
        "unable_to_verify_leaf_signature",
        "cert_has_expired",
        "e407",
        "proxy",
    ]) {
        Some(Failure(
            Reason::Proxy,
            "A proxy or a security certificate blocks the connection to the npm registry.".into(),
            Some(
                "Ask your IT team for the company certificate file, then run `npm config set cafile <file>`. If a \
                 proxy is needed, run `npm config set proxy <address>` and `npm config set https-proxy <address>`. \
                 Then try again."
                    .into(),
            ),
        ))
    } else {
        None
    }
}

/// One more try after a short wait when the first failed on the network and nothing else: a dropped connection often
/// is gone a moment later, any other cause comes back the same.
fn retry_on_network<T>(
    cancelled: &dyn Fn() -> bool,
    send: &dyn Fn(InstallEvent),
    what: &str,
    mut attempt: impl FnMut() -> Result<T, Failure>,
) -> Result<T, Failure> {
    let first = attempt();
    if !matches!(first, Err(Failure(Reason::Network, ..))) {
        return first;
    }
    send(InstallEvent::Log {
        line: format!("The network failed during {what}. Trying once more in 3 s."),
        stderr: false,
    });
    for _ in 0..30 {
        if cancelled() {
            return first;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    attempt()
}

/// On Windows npm writes only to folders in the user's profile, so EPERM and EBUSY there mean a running program holds
/// the tool's files, not a missing administrator right.
fn classify_on(log: &str, program: &str, windows: bool) -> Failure {
    let log = &without_deprecations(log);
    let l = log.to_lowercase();
    if let Some(failure) = specific(log, windows) {
        failure
    } else if windows && (l.contains("ebusy") || l.contains("eperm")) {
        Failure(
            Reason::Failed,
            format!("{program} could not replace the tool's files: a running program still uses them."),
            Some("Close the AI apps and terminals that run this tool, then try again.".into()),
        )
    } else if l.contains("eacces") || l.contains("eperm") || l.contains("permission denied") {
        Failure(
            Reason::Permission,
            format!("{program} could not write to its global folder."),
            Some("Use a global folder in your home instead of a system one, then try again.".into()),
        )
    } else if ["enotfound", "etimedout", "econnreset", "eai_again", "network", "fetch failed"]
        .iter()
        .any(|k| l.contains(k))
    {
        Failure(
            Reason::Network,
            "Could not reach the npm registry.".into(),
            Some("Check your internet connection or proxy, then try again.".into()),
        )
    } else if l.contains("node-gyp") || l.contains("gyp err") {
        Failure(
            Reason::Failed,
            "A native part of the tool could not be built.".into(),
            Some("Install build tools for your system (on Windows: Visual Studio Build Tools), then try again.".into()),
        )
    } else {
        Failure(Reason::Failed, format!("{program} stopped with an error."), Some("Open the log for details.".into()))
    }
}

/// npm and pnpm print a warning for every deprecated package they install, the tool's own included, and still succeed.
/// Its words are a package's (`https-proxy-agent`, "use the native fetch") and would pick the wrong failure.
fn without_deprecations(log: &str) -> String {
    log.lines()
        .filter(|l| {
            let l = l.to_lowercase();
            !(l.contains("warn") && l.contains("deprecated"))
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn path_hint(extra: &[std::path::PathBuf]) -> String {
    match extra.first() {
        Some(dir) => format!("Add {} to your PATH, then open a new terminal.", paths::tilde(&dir.to_string_lossy())),
        None => "Add npm's global folder to your PATH, then open a new terminal.".into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_own_tool_installs_from_the_registry_its_review_read_for_its_scope_too() {
        let (_, npm) = install_command("npm", "@example/acme-crm-cli@0.3.0", Some("@example")).unwrap();
        assert!(npm.ends_with(&[
            "--registry=https://registry.npmjs.org/".to_string(),
            "--@example:registry=https://registry.npmjs.org/".to_string()
        ]));
        let (_, pnpm) = install_command("pnpm", "@example/acme-crm-cli@0.3.0", Some("@example")).unwrap();
        assert_eq!(pnpm.last().unwrap(), "--config.@example:registry=https://registry.npmjs.org/");
        let refused = install_command("bun", "@example/acme-crm-cli@0.3.0", Some("@example"));
        assert!(matches!(refused, Err(Failure(Reason::OwnToolBun, ..))));
        for manager in ["npm", "pnpm", "bun"] {
            let (_, ours) = install_command(manager, "@wirecat/tg-cli@1.0.0", None).unwrap();
            assert!(!ours.iter().any(|a| a.contains("registry")), "{manager}");
        }
    }

    #[test]
    fn a_community_tool_is_neither_installed_nor_updated_without_a_current_list() {
        use crate::registry::ListState;
        for state in [ListState::Expired, ListState::NeverFetched] {
            assert!(matches!(listed_release_allowed(Source::Community, state), Err(Failure(Reason::ListExpired, ..))));
            assert!(listed_release_allowed(Source::Own, state).is_ok(), "own tools do not use the list");
            assert!(listed_release_allowed(Source::Official, state).is_ok());
        }
        for state in [ListState::Fresh, ListState::Expiring] {
            assert!(listed_release_allowed(Source::Community, state).is_ok());
        }
    }

    #[test]
    fn installs_the_registry_s_fresher_version_never_an_older_one() {
        let v = |s: &str| semver::Version::parse(s).unwrap();
        assert_eq!(newer_of(v("0.88.0"), Some("0.89.0".into())), v("0.89.0"));
        assert_eq!(newer_of(v("0.89.0"), Some("0.88.0".into())), v("0.89.0"));
        assert_eq!(newer_of(v("0.89.0"), Some("garbage".into())), v("0.89.0"));
        assert_eq!(newer_of(v("0.89.0"), None), v("0.89.0"));
    }

    #[test]
    fn a_stopped_run_keeps_its_slot_until_it_finishes() {
        let running = Running::default();
        assert!(running.start("sign-in:tg"));
        running.cancel("sign-in:tg");
        assert!(!running.is_running("sign-in:tg"), "the run's own loop must see the stop");
        assert!(running.busy("sign-in:tg"));
        assert!(!running.start("sign-in:tg"), "a second run waits until the first exits");
        assert!(!running.start_unless("install:tg", |k| k.starts_with("sign-in:")));
        running.finish("sign-in:tg");
        assert!(running.start("sign-in:tg"));
    }

    #[test]
    fn an_install_waits_for_a_sign_in_to_the_same_package() {
        let tg = crate::catalog::tool("tg").unwrap();
        let running = Running::default();
        assert!(running.start(&crate::signin::key("tg")));
        assert_eq!(claim(tg, &running), Err(Reason::SigningIn), "npm would replace tg under its sign-in");
        running.finish(&crate::signin::key("tg"));
        assert_eq!(claim(tg, &running), Ok(()));
        assert_eq!(claim(tg, &running), Err(Reason::Busy), "a second update waits for the first");
        running.finish("tg");
        let other = crate::catalog::catalog().tools.iter().find(|t| crate::catalog::owner(t).id != "tg").unwrap();
        assert!(running.start(&crate::signin::key(&other.id)));
        assert_eq!(claim(tg, &running), Ok(()), "a sign-in to another package does not hold this one");
    }

    #[test]
    fn an_update_under_a_running_sync_says_the_sync_holds_it() {
        let tg = crate::catalog::tool("tg").unwrap();
        let running = Running::default();
        assert!(running.start(&crate::sync::key(tg, Some("personal"))));
        assert_eq!(claim(tg, &running), Err(Reason::Syncing));
        assert!(held_message(Reason::Syncing).contains("sync"));
    }

    #[test]
    fn a_reset_never_starts_under_a_backup_that_is_still_copying() {
        let running = Running::default();
        assert!(running.start("backup"));
        running.cancel("backup");
        assert!(!running.start_unless("reset", |k| k == "backup"));
        running.finish("backup");
        assert!(running.start_unless("reset", |k| k == "backup"));
        running.cancel("never-started");
        assert!(!running.busy("never-started"));
    }

    #[test]
    fn events_reach_the_interface_in_camel_case() {
        let skills = skills::SkillRefresh { refreshed: vec!["claude".into()], failed: None };
        let done = InstallEvent::Done {
            version: "0.91.0".into(),
            path: "~/bin/tg".into(),
            shadowed_by: None,
            skills,
            path_fix: None,
        };
        let json = serde_json::to_value(&done).unwrap();
        assert_eq!(json["event"], "done");
        assert!(json.get("shadowedBy").is_some(), "{json}");
        assert_eq!(json["skills"], serde_json::json!({"refreshed": ["claude"], "failed": null}));
    }

    #[test]
    fn classifies_npm_failures() {
        assert_eq!(classify_on("npm ERR! code EACCES", "npm", false).0, Reason::Permission);
        assert_eq!(classify("npm ERR! code ENOTFOUND registry", "npm").0, Reason::Network);
        assert_eq!(classify("something odd", "npm").0, Reason::Failed);
        assert_eq!(classify_on("npm error code EPERM", "npm", false).0, Reason::Permission);
        let busy = classify_on("npm error code EPERM\nnpm error syscall unlink", "npm", true);
        assert_eq!(busy.0, Reason::Failed);
        assert!(busy.1.contains("running program"), "{}", busy.1);
    }

    #[test]
    fn classifies_disk_proxy_and_long_path_failures() {
        assert_eq!(classify_on("npm error code ENOSPC\nnpm error nospc", "npm", false).0, Reason::Disk);
        assert_eq!(classify_on("write failed: No space left on device", "npm", false).0, Reason::Disk);
        for code in [
            "SELF_SIGNED_CERT_IN_CHAIN",
            "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
            "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
            "CERT_HAS_EXPIRED",
            "E407 Proxy Authentication Required",
        ] {
            let log = format!("npm error code {code}\nnpm error network request failed");
            assert_eq!(classify_on(&log, "npm", false).0, Reason::Proxy, "{code}");
        }
        assert_eq!(classify_on("npm error code ENAMETOOLONG", "npm", true).0, Reason::LongPath);
        assert_eq!(classify_on("npm error code ENAMETOOLONG", "npm", false).0, Reason::Failed);
        assert_eq!(classify_on("The specified path is too long (MAX_PATH)", "npm", false).0, Reason::LongPath);
        assert_eq!(classify_registry("npm error code UNABLE_TO_VERIFY_LEAF_SIGNATURE").0, Reason::Proxy);
        assert_eq!(classify_registry("npm error code ENOTFOUND").0, Reason::Network);
    }

    #[test]
    fn a_deprecation_warning_never_decides_the_failure() {
        let log = " WARN  deprecated https-proxy-agent@5.0.1: network code moved to undici\n \
                   WARN  3 deprecated subdependencies found: node-domexception@1.0.0, glob@7.2.3, inflight@1.0.6\n\
                   npm warn deprecated @wirecat/cli-memo@0.157.0: memo is now wcat\n\
                   ERR_PNPM_NO_MATCHING_VERSION No matching version found for @wirecat/x@9.9.9";
        let failure = classify_on(log, "pnpm", false);
        assert_eq!(failure.0, Reason::Failed);
        assert!(failure.1.contains("pnpm stopped"), "{}", failure.1);
    }

    #[test]
    fn reasons_reach_the_interface_in_camel_case() {
        let name = |r: Reason| serde_json::to_value(r).unwrap();
        assert_eq!(name(Reason::Disk), "disk");
        assert_eq!(name(Reason::Proxy), "proxy");
        assert_eq!(name(Reason::LongPath), "longPath");
        assert_eq!(name(Reason::OwnToolBun), "ownToolBun");
    }

    #[test]
    fn only_a_network_failure_is_tried_again() {
        let tries = std::cell::Cell::new(0);
        let net = || {
            tries.set(tries.get() + 1);
            Err::<(), _>(Failure(Reason::Network, String::new(), None))
        };
        assert!(retry_on_network(&|| false, &|_| {}, "x", net).is_err());
        assert_eq!(tries.get(), 2);
        tries.set(0);
        let other = || {
            tries.set(tries.get() + 1);
            Err::<(), _>(Failure(Reason::Proxy, String::new(), None))
        };
        assert!(retry_on_network(&|| false, &|_| {}, "x", other).is_err());
        assert_eq!(tries.get(), 1);
    }

    #[cfg(not(windows))]
    #[test]
    fn a_copy_is_removed_by_the_manager_of_its_own_folder() {
        let pkg = "@wirecat/tg-cli";
        let home = Path::new("/home/o/.local/share/pnpm");
        let nvm = Path::new("/home/o/.nvm/versions/node/v24.19.0/bin/tg");
        assert_eq!(
            copy_removal(nvm, pkg, Some(home)),
            Ok(CopyPlan {
                program: "npm",
                args: vec!["uninstall".into(), "--global".into(), pkg.into()],
                prefix: Some(PathBuf::from("/home/o/.nvm/versions/node/v24.19.0")),
            })
        );
        let pnpm = copy_removal(&home.join("bin/tg"), pkg, Some(home)).unwrap();
        assert_eq!((pnpm.program, pnpm.args), ("pnpm", vec!["remove".into(), "--global".into(), pkg.into()]));
    }

    #[cfg(not(windows))]
    #[test]
    fn a_copy_of_unknown_origin_is_refused() {
        let pkg = "@wirecat/tg-cli";
        let other_pnpm = Path::new("/opt/pnpm/bin/tg");
        assert!(copy_removal(other_pnpm, pkg, Some(Path::new("/home/o/.local/share/pnpm"))).is_err());
        assert!(copy_removal(other_pnpm, pkg, None).is_err());
        assert!(copy_removal(Path::new("/home/o/.bun/bin/tg"), pkg, None).unwrap_err().contains("bun"));
        assert!(copy_removal(Path::new("/home/o/.volta/bin/tg"), pkg, None).is_err());
        assert!(copy_removal(Path::new("/home/o/tools/tg"), pkg, None).is_err(), "not in a bin folder");
    }
}
