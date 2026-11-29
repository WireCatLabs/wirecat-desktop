//! The quick search window: memo's own `search all` over every kind at once and its `search people`, as the owner
//! types, and the system-wide shortcut that brings the window forward with it open. Only Rust registers the shortcut; the webview has no
//! global-shortcut permission, so it can never take another key. The query goes after `--` and the run is never
//! recorded: a recorded run keeps the typed words in memo's run log. Hits are the owner's own data on the owner's own
//! screen, as on the Search page: not masked, never logged.

use crate::cache::REFUSED;
use crate::catalog::{SearchShape, Tool};
use crate::search::{self, Answer};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use std::time::Duration;
use tauri::ipc::Channel;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Modifiers, Shortcut};

const COMMAND: &str = "search all";
/// Kept apart from the full search: a wcat that refuses the typing flag still answers the search with meaning.
const TYPING_COMMAND: &str = "search all while typing";
const PEOPLE_COMMAND: &str = "search people";
const TIMEOUT: Duration = Duration::from_secs(45);
const MAX_SHORTCUT: usize = 64;
/// What a second launch passes to open the window with the search, for a desktop that gives apps no global shortcut:
/// the owner binds it to this command in the system's own keyboard settings.
pub const OPEN_ARG: &str = "--quick-search";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickSearchSource {
    /// `{limit}` and `{query}` filled here; `{typing}` becomes `typing` while the owner types, else it is left out.
    pub args: Vec<String>,
    /// The flag of wcat's quick mode for typing (words only, word starts kept). Empty until cli-core ships it:
    /// `--exact` is no stand-in, it also drops word starts and word forms.
    #[serde(default)]
    pub typing: Vec<String>,
    /// `search people`, with `{limit}` and `{query}`.
    pub people: Vec<String>,
}

fn fill(template: &[String], typing: &[String], query: &str, limit: u32) -> Result<Vec<String>, String> {
    search::validate_query(query)?;
    if !(1..=search::MAX_LIMIT).contains(&limit) {
        return Err(format!("limit must be 1 to {}", search::MAX_LIMIT));
    }
    Ok(template
        .iter()
        .flat_map(|a| match a.as_str() {
            "{query}" => vec![query.to_string()],
            "{limit}" => vec![limit.to_string()],
            "{typing}" => typing.to_vec(),
            _ => vec![a.clone()],
        })
        .collect())
}

pub fn args(src: &QuickSearchSource, query: &str, limit: u32, typing: bool) -> Result<Vec<String>, String> {
    fill(&src.args, if typing { &src.typing } else { &[] }, query, limit)
}

pub fn people_args(src: &QuickSearchSource, query: &str, limit: u32) -> Result<Vec<String>, String> {
    fill(&src.people, &[], query, limit)
}

fn ask(tool: &Tool, command: &'static str, args: &[String], limit: u32) -> Result<Answer, String> {
    let bin = crate::tools::program(&tool.bin).ok_or("the tool is not installed")?;
    if let Some(message) = REFUSED.known(&tool.id, command, &bin) {
        return Ok(Answer::Old { message });
    }
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let out = crate::memo_server::run_tool(tool, &bin, &refs, TIMEOUT).map_err(|e| e.to_string())?;
    let answer = search::read_shaped(SearchShape::Items, false, &out, limit);
    if let Answer::Old { message } = &answer {
        REFUSED.remember(&tool.id, command, &bin, message);
    }
    Ok(answer)
}

fn source(tool: &Tool) -> Result<&QuickSearchSource, String> {
    tool.quick_search.as_ref().ok_or_else(|| "This tool has no search across everything.".into())
}

/// `typing` adds the catalog's typing flag, for the answers while the owner types.
pub fn search(tool: &Tool, query: &str, limit: u32, typing: bool) -> Result<Answer, String> {
    let src = source(tool)?;
    let args = args(src, query, limit, typing)?;
    ask(tool, if typing && !src.typing.is_empty() { TYPING_COMMAND } else { COMMAND }, &args, limit)
}

/// People by the start of any word of a name, username or alias; wcat takes one or two characters here.
pub fn people(tool: &Tool, query: &str, limit: u32) -> Result<Answer, String> {
    let args = people_args(source(tool)?, query, limit)?;
    ask(tool, PEOPLE_COMMAND, &args, limit)
}

/// What the system-wide shortcut is now.
#[derive(Debug, Serialize, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ShortcutAnswer {
    On {
        shortcut: String,
    },
    Off,
    /// A Wayland session: no app can take a key system-wide there; the system's own shortcut runs `command`.
    Unsupported {
        command: String,
    },
}

/// A shortcut the owner may choose: one key with Ctrl, Alt or Cmd (Shift alone would take a typed capital).
pub fn parse(text: &str) -> Result<Shortcut, String> {
    if text.len() > MAX_SHORTCUT || text.chars().any(char::is_control) {
        return Err("not a keyboard shortcut".into());
    }
    let shortcut: Shortcut = text.parse().map_err(|e| format!("not a keyboard shortcut: {e}"))?;
    let held = Modifiers::CONTROL | Modifiers::ALT | Modifiers::SUPER | Modifiers::META;
    if !shortcut.mods.intersects(held) {
        return Err("a system-wide shortcut needs Ctrl, Alt or Cmd, or it would take a key from every app".into());
    }
    Ok(shortcut)
}

/// The global-hotkey crate grabs keys through X11 only, and a Wayland compositor gives no app a system-wide key.
fn wayland(session_type: Option<&str>, wayland_display: bool) -> bool {
    cfg!(target_os = "linux") && (session_type == Some("wayland") || wayland_display)
}

fn on_wayland() -> bool {
    let session = std::env::var("XDG_SESSION_TYPE").ok();
    wayland(session.as_deref(), std::env::var_os("WAYLAND_DISPLAY").is_some())
}

/// The line a system shortcut runs to open the quick search. An `AppImage` runs from a mount that changes every launch,
/// so its own file is named instead.
fn open_command(appimage: Option<std::ffi::OsString>) -> String {
    let program = appimage.map(std::path::PathBuf::from).or_else(|| std::env::current_exe().ok()).unwrap_or_default();
    let program = program.to_string_lossy();
    if program.contains(' ') { format!("\"{program}\" {OPEN_ARG}") } else { format!("{program} {OPEN_ARG}") }
}

/// Whether a launch's arguments ask for the quick search.
pub fn wants_open<S: AsRef<str>>(argv: &[S]) -> bool {
    argv.iter().skip(1).any(|a| a.as_ref() == OPEN_ARG)
}

/// The interface's listener, the shortcut the app holds, and a press that came before the listener.
#[derive(Default)]
pub struct QuickSearch {
    listener: Mutex<Option<Channel<()>>>,
    pending: Mutex<bool>,
    current: Mutex<Option<Shortcut>>,
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

impl QuickSearch {
    fn deliver(&self) {
        if lock(&self.listener).as_ref().is_some_and(|c| c.send(()).is_ok()) {
            return;
        }
        *lock(&self.pending) = true;
    }

    pub fn listen(&self, channel: Channel<()>) {
        if std::mem::take(&mut *lock(&self.pending)) {
            let _ = channel.send(());
        }
        *lock(&self.listener) = Some(channel);
    }

    /// Replaces only the shortcut this app registered; `None` turns it off.
    pub fn set(&self, app: &tauri::AppHandle, text: Option<&str>) -> Result<ShortcutAnswer, String> {
        let next = text.map(parse).transpose()?;
        let keys = app.global_shortcut();
        let mut current = lock(&self.current);
        let previous = current.take();
        if let Some(old) = previous {
            let _ = keys.unregister(old);
        }
        let Some(next) = next else { return Ok(ShortcutAnswer::Off) };
        if on_wayland() {
            return Ok(ShortcutAnswer::Unsupported { command: open_command(std::env::var_os("APPIMAGE")) });
        }
        if let Err(e) = keys.register(next) {
            // The owner keeps the shortcut that worked rather than none at all.
            if let Some(old) = previous
                && keys.register(old).is_ok()
            {
                *current = Some(old);
            }
            return Err(format!("the system or another app holds this shortcut: {e}"));
        }
        *current = Some(next);
        Ok(ShortcutAnswer::On { shortcut: next.into_string() })
    }
}

/// The window comes forward and the interface opens the quick search.
pub fn open(app: &tauri::AppHandle) {
    use tauri::Manager;
    crate::deep_link::show_window(app);
    app.state::<QuickSearch>().deliver();
}

#[cfg(test)]
mod tests {
    use super::*;

    fn src() -> &'static QuickSearchSource {
        crate::catalog::tool("memo").unwrap().quick_search.as_ref().unwrap()
    }

    #[test]
    fn searches_everything_unrecorded_with_the_query_after_the_options() {
        let full = args(src(), "-from:ana budget", 20, false).unwrap();
        assert_eq!(full.join(" "), "search all --limit 20 --no-record --json -- -from:ana budget");
        assert!(!full.iter().any(|a| a == "--harder" || a == "--record" || a.starts_with('{')));
        // No typing flag until cli-core ships its quick mode: typing asks the same search.
        assert_eq!(args(src(), "budget", 20, true).unwrap(), args(src(), "budget", 20, false).unwrap());
        let quick = QuickSearchSource {
            args: src().args.clone(),
            people: src().people.clone(),
            typing: vec!["--quick".into()],
        };
        assert_eq!(
            args(&quick, "budget", 20, true).unwrap().join(" "),
            "search all --limit 20 --quick --no-record --json -- budget"
        );
    }

    #[test]
    fn people_are_searched_unrecorded_from_one_letter() {
        let found = people_args(src(), "an", 8).unwrap();
        assert_eq!(found.join(" "), "search people --limit 8 --no-record --json -- an");
        assert_eq!(people_args(src(), "-a", 8).unwrap().last().map(String::as_str), Some("-a"));
        assert!(people_args(src(), " ", 8).is_err());
    }

    #[test]
    fn short_queries_reach_the_tool_and_bad_ones_do_not() {
        assert!(args(src(), "si", 20, true).is_ok());
        for bad in ["", "   ", "a\nb"] {
            assert!(args(src(), bad, 20, false).is_err(), "{bad:?}");
        }
        assert!(args(src(), "budget", 0, false).is_err());
        assert!(args(src(), "budget", search::MAX_LIMIT + 1, false).is_err());
    }

    #[test]
    fn a_shortcut_needs_a_held_modifier_and_one_key() {
        assert!(parse("CommandOrControl+Shift+Space").is_ok());
        assert!(parse("Alt+Shift+KeyK").is_ok());
        for bad in ["Shift+Space", "Space", "Ctrl+Shift", "Ctrl+Nope", &"Ctrl+".repeat(20), "Ctrl+\nK"] {
            assert!(parse(bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn wayland_is_told_by_the_session() {
        let linux = cfg!(target_os = "linux");
        assert_eq!(wayland(Some("wayland"), false), linux);
        assert_eq!(wayland(None, true), linux);
        assert!(!wayland(Some("x11"), false));
    }

    #[test]
    fn the_system_shortcut_runs_the_appimage_file_not_its_mount() {
        assert_eq!(open_command(Some("/home/a/WireCat.AppImage".into())), "/home/a/WireCat.AppImage --quick-search");
        assert_eq!(open_command(Some("/home/a b/W.AppImage".into())), "\"/home/a b/W.AppImage\" --quick-search");
        assert!(open_command(None).ends_with(" --quick-search"));
    }

    #[test]
    fn a_launch_asks_for_the_search_by_its_own_argument() {
        assert!(wants_open(&["wirecat-desktop", OPEN_ARG]));
        assert!(!wants_open(&[OPEN_ARG]));
        assert!(!wants_open(&["wirecat-desktop", "wirecat://open/v1/task/1"]));
    }
}
