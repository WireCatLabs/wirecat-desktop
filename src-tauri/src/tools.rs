use crate::cache::Stamp;
use crate::catalog::{self, Tool};
use crate::{paths, redact, run};
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

#[derive(specta::Type, Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Install {
    pub path: String,
    pub version: Option<String>,
    pub manager: &'static str,
    pub problem: Option<String>,
}

#[derive(specta::Type, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolState {
    pub id: String,
    /// Newest first: the first one is the copy the app runs (`program`); the rest are left unused.
    pub installs: Vec<Install>,
    /// The program this tool replaced, still on PATH: the next install removes it. Its copies are never in
    /// `installs`, as every page would run them as this tool.
    pub switch_from: Option<String>,
}

/// A part reports its owner's copies: it is the same program.
/// `fresh` runs every copy's `--version` again; otherwise a copy whose program file is unchanged keeps its answer.
pub fn detect_all(fresh: bool) -> Vec<ToolState> {
    let owners = detect_owners(fresh);
    catalog::catalog()
        .tools
        .iter()
        .map(|t| {
            let owner = catalog::owner(t);
            let found = owners.iter().find(|o| o.id == owner.id);
            let installs = found.map_or_else(Default::default, |o| o.installs.clone());
            ToolState { id: t.id.clone(), installs, switch_from: found.and_then(|o| o.switch_from.clone()) }
        })
        .collect()
}

/// Tools that own their package; a part never runs a command of its own to install or detect.
pub fn owners() -> impl Iterator<Item = &'static Tool> {
    catalog::catalog().tools.iter().filter(|t| t.part_of.is_none())
}

/// One state per package, for what must not count a shared package twice: storage and bug reports.
pub fn detect_owners(fresh: bool) -> Vec<ToolState> {
    std::thread::scope(|s| {
        let handles: Vec<_> = owners().map(|t| s.spawn(move || detect(t, fresh))).collect();
        handles.into_iter().map(|h| h.join().expect("detect thread")).collect()
    })
}

/// Whether any copy is on PATH, which is what "installed" means in `detect`, found without starting the tool.
pub fn installed(tool: &Tool) -> bool {
    !paths::find_all(&tool.bin).is_empty()
}

pub fn detect(tool: &Tool, fresh: bool) -> ToolState {
    let installs: Vec<Install> = copies(&tool.bin, fresh).into_iter().map(|(_, i)| i).collect();
    let switch_from = tool
        .replaces
        .as_ref()
        .filter(|old| {
            let left = replaced_on_path(tool, old);
            // Beside the tool, a copy no install can remove would offer a switch that never ends.
            if installs.is_empty() {
                !left.is_empty()
            } else {
                left.iter().any(|c| crate::install::removable(c, &old.package))
            }
        })
        .map(|old| old.bin.clone());
    ToolState { id: tool.id.clone(), installs, switch_from }
}

/// The copies of the program this tool replaced, newest first, for an install that switches from them.
pub fn replaced_installs(tool: &Tool, fresh: bool) -> Vec<Install> {
    tool.replaces.iter().flat_map(|old| copies(&old.bin, fresh)).map(|(_, i)| i).collect()
}

/// The copies of the program this tool replaced, still on PATH.
pub fn replaced_copies(tool: &Tool) -> Vec<(PathBuf, &str)> {
    tool.replaces
        .iter()
        .flat_map(|old| replaced_on_path(tool, old).into_iter().map(|c| (c, old.package.as_str())))
        .collect()
}

/// A package that only renamed its program (linear-cli: `linear` became `lnr`) replaces itself. An old link left in the
/// new program's folder is then that same install, and removing its package would remove the new program too.
fn replaced_on_path(tool: &Tool, old: &catalog::Replaced) -> Vec<PathBuf> {
    let found = paths::find_all(&old.bin);
    if old.package != tool.package {
        return found;
    }
    not_beside(found, &paths::find_all(&tool.bin))
}

fn not_beside(old: Vec<PathBuf>, new: &[PathBuf]) -> Vec<PathBuf> {
    old.into_iter().filter(|c| !new.iter().any(|n| n.parent() == c.parent())).collect()
}

/// The copy of a tool the app runs. PATH order cannot say which one the owner's terminal runs: the login shell the
/// app asks starts from a launcher's bare PATH, and a profile that adds a folder only when it is missing then orders
/// the folders differently than a terminal does. So the newest copy that starts wins; one copy is never started.
pub fn program(bin: &str) -> Option<PathBuf> {
    let found = paths::find_all(bin);
    if found.len() < 2 {
        return found.into_iter().next();
    }
    copies(bin, false).into_iter().next().map(|(p, _)| p)
}

fn copies(bin: &str, fresh: bool) -> Vec<(PathBuf, Install)> {
    let mut copies = std::thread::scope(|s| {
        let handles: Vec<_> = paths::find_all(bin)
            .into_iter()
            .map(|p| s.spawn(move || (p.clone(), VERSIONS.inspect(&p, fresh))))
            .collect();
        handles.into_iter().map(|h| h.join().expect("inspect thread")).collect::<Vec<_>>()
    });
    newest_first(&mut copies);
    copies
}

/// Stable, so equal versions keep PATH order; a copy that does not start goes last.
fn newest_first(copies: &mut [(PathBuf, Install)]) {
    let version = |i: &Install| i.version.as_deref().and_then(|v| semver::Version::parse(v).ok());
    copies.sort_by_key(|c| std::cmp::Reverse(version(&c.1)));
}

/// A copy's `--version`, kept while its program file and the search path it ran with are unchanged (setting up
/// Node.js changes the second). It is still asked again after a while: a broken dependency changes neither.
struct Versions(Mutex<HashMap<PathBuf, (Stamp, OsString, Instant, Install)>>);

const VERSION_KEPT: Duration = Duration::from_mins(10);
/// A copy that fails to start is kept briefly too: `program` asks every copy, so an unkept failure cost up to 20 s on
/// every search. Briefly, because the failure may be a start that timed out on a busy machine.
const FAILURE_KEPT: Duration = Duration::from_mins(2);

static VERSIONS: LazyLock<Versions> = LazyLock::new(|| Versions(Mutex::new(HashMap::new())));

impl Versions {
    fn inspect(&self, path: &Path, fresh: bool) -> Install {
        self.answer(path, fresh, VERSION_KEPT, &paths::search_path(), inspect)
    }

    fn answer(
        &self,
        path: &Path,
        fresh: bool,
        kept: Duration,
        search: &OsStr,
        ask: impl FnOnce(&Path) -> Install,
    ) -> Install {
        let stamp = Stamp::of(path);
        if !fresh
            && let Some(now) = &stamp
            && let Some((known, with, at, install)) = self.0.lock().unwrap().get(path)
            && known == now
            && with == search
            && at.elapsed() < if install.problem.is_some() { kept.min(FAILURE_KEPT) } else { kept }
        {
            return install.clone();
        }
        let install = ask(path);
        let mut map = self.0.lock().unwrap();
        match stamp {
            Some(stamp) => {
                map.insert(path.to_path_buf(), (stamp, search.to_os_string(), Instant::now(), install.clone()));
            }
            None => {
                map.remove(path);
            }
        }
        install
    }
}

/// A version that cannot be read counts as older: the command it lacks would only fail.
pub fn older(version: Option<&str>, min: &str) -> bool {
    let Ok(min) = semver::Version::parse(min) else { return false };
    version.and_then(|v| semver::Version::parse(v).ok()).is_none_or(|v| v < min)
}

/// The version of the copy `WireCat` runs, from the same cache as the Tools page.
pub fn installed_version(tool: &Tool) -> Option<String> {
    detect(tool, false).installs.first().and_then(|i| i.version.clone())
}

/// The version a program answers, from the same cache as the Tools page.
pub fn version_of(path: &Path) -> Option<String> {
    VERSIONS.inspect(path, false).version
}

fn inspect(path: &Path) -> Install {
    let shown = paths::tilde(&path.to_string_lossy());
    let manager = paths::manager_for(path);
    match run::run(path, &["--version"], Some(&paths::search_path()), Duration::from_secs(20)) {
        Ok(o) if o.code == Some(0) => Install {
            path: shown,
            version: o.stdout.lines().next().map(|l| l.trim().trim_start_matches('v').to_string()),
            manager,
            problem: None,
        },
        Ok(o) => Install { path: shown, version: None, manager, problem: Some(redact::text(last_line(&o.stderr))) },
        Err(e) => Install { path: shown, version: None, manager, problem: Some(e.to_string()) },
    }
}

/// The registry's latest version of one package, via the user's npm so registry and proxy settings apply; npm's own
/// words when it fails, for `install::classify` to tell the cause.
pub fn latest_version_checked(package: &str) -> Result<String, String> {
    let npm = paths::find("npm").ok_or("npm was not found")?;
    let out = run::run(&npm, &["view", package, "version"], Some(&paths::search_path()), Duration::from_secs(20))
        .map_err(|e| format!("network: npm view did not finish: {e}"))?;
    let version = out.stdout.trim().to_string();
    if out.code == Some(0) && !version.is_empty() {
        Ok(version)
    } else {
        Err(format!("{}\n{}", out.stderr, out.stdout))
    }
}

/// The registry's latest release of a package, and npm's deprecation message when that release has one.
#[derive(Clone, Debug, PartialEq)]
struct Release {
    version: String,
    deprecated: Option<String>,
}

/// `npm view <package> version deprecated --json` prints the bare version when the release is not deprecated, and
/// both fields when it is.
fn parse_release(stdout: &str) -> Option<Release> {
    let release = match serde_json::from_str::<Value>(stdout).ok()? {
        Value::String(version) => Release { version, deprecated: None },
        v => Release {
            version: v["version"].as_str()?.to_string(),
            deprecated: v["deprecated"].as_str().filter(|m| !m.is_empty()).map(str::to_string),
        },
    };
    (!release.version.is_empty()).then_some(release)
}

fn latest_release(package: &str) -> Option<Release> {
    let npm = paths::find("npm")?;
    let args = ["view", package, "version", "deprecated", "--json"];
    let out = run::run(&npm, &args, Some(&paths::search_path()), Duration::from_secs(20)).ok()?;
    if out.code == Some(0) { parse_release(&out.stdout) } else { None }
}

/// Releases come a few times a day at most, and `npm view` is the slowest call on the Tools page.
const LATEST_KEPT: Duration = Duration::from_hours(1);

static LATEST: LazyLock<Mutex<HashMap<String, (Instant, Release)>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

/// Only an answer is kept: npm offline at launch must not hide updates for an hour.
fn latest_kept(package: &str, fresh: bool, ask: impl FnOnce(&str) -> Option<Release>) -> Option<Release> {
    if !fresh
        && let Some((at, release)) = LATEST.lock().unwrap().get(package)
        && at.elapsed() < LATEST_KEPT
    {
        return Some(release.clone());
    }
    let found = ask(package)?;
    LATEST.lock().unwrap().insert(package.to_string(), (Instant::now(), found.clone()));
    Some(found)
}

/// Latest published versions of every tool's package; `fresh` asks npm even when an answer is kept.
pub fn latest_versions(fresh: bool) -> Vec<(String, Option<String>)> {
    if paths::find("npm").is_none() {
        return catalog::catalog().tools.iter().map(|t| (t.id.clone(), None)).collect();
    }
    let found: Vec<(String, Option<String>)> = std::thread::scope(|s| {
        let handles: Vec<_> = owners()
            .map(|t| s.spawn(move || (t.id.clone(), latest_kept(&t.package, fresh, latest_release).map(|r| r.version))))
            .collect();
        handles.into_iter().map(|h| h.join().expect("npm view thread")).collect()
    });
    catalog::catalog()
        .tools
        .iter()
        .map(|t| {
            let owner = catalog::owner(t);
            (t.id.clone(), found.iter().find(|(id, _)| *id == owner.id).and_then(|(_, v)| v.clone()))
        })
        .collect()
}

/// npm's message for each tool whose latest release is deprecated, from the answers `latest_versions` kept: no call
/// of its own.
pub fn deprecations() -> HashMap<String, String> {
    let kept = LATEST.lock().unwrap();
    catalog::catalog()
        .tools
        .iter()
        .filter_map(|t| {
            let (_, release) = kept.get(&catalog::owner(t).package)?;
            Some((t.id.clone(), release.deprecated.clone()?))
        })
        .collect()
}

#[derive(specta::Type, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub name: String,
    /// What the tool remembers locally; None when the tool does not say.
    pub signed_in: Option<bool>,
}

pub fn profiles(tool: &Tool) -> Result<Option<Vec<Profile>>, String> {
    let Some(src) = &tool.profiles else { return Ok(None) };
    let bin = program(&tool.bin).ok_or("the tool is not installed")?;
    let args: Vec<&str> = src.args.iter().map(String::as_str).collect();
    let out = crate::cli_server::run(&bin, &args, Duration::from_secs(30)).map_err(|e| e.to_string())?;
    let value = out.json().ok_or_else(|| redact::text(last_line(&out.stderr)))?;
    Ok(Some(parse_profiles(&value, &src.shape)))
}

fn parse_profiles(v: &Value, shape: &str) -> Vec<Profile> {
    let list = match shape {
        // drive before 0.79.0 nested its rows under `item`.
        "items" if !v["items"].is_array() => &v["item"]["items"],
        "items" => &v["items"],
        "item.profiles" => &v["item"]["profiles"],
        "item.items" => &v["item"]["items"],
        _ => &Value::Null,
    };
    // A missing-profile error lists the profiles too; tools that fail that way still tell us.
    let list = if list.is_array() { list } else { &v["error"]["details"]["profiles"] };
    list.as_array()
        .into_iter()
        .flatten()
        .filter_map(|p| match p {
            Value::String(name) => Some(Profile { name: name.clone(), signed_in: None }),
            Value::Object(o) => Some(Profile {
                name: o.get("profile")?.as_str()?.to_string(),
                // cli-core 0.466 says it outright, and null when the keyring cannot be read; older tools only leave
                // `account` empty.
                signed_in: match o.get("signed_in") {
                    Some(said) => said.as_bool(),
                    None => o.get("account").map(|a| !a.is_null()),
                },
            }),
            _ => None,
        })
        .collect()
}

#[derive(specta::Type, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Diagnosis {
    pub command: String,
    pub exit_code: Option<i32>,
    pub duration_ms: u128,
    /// The tool's own JSON with identifiers masked; None when it printed none.
    #[specta(type = Option<specta_typescript::Unknown>)]
    pub report: Option<Value>,
    pub stderr: String,
}

pub fn diagnose(tool: &'static Tool, profile: Option<&str>) -> Result<Diagnosis, String> {
    let bin = program(&tool.bin).ok_or("the tool is not installed")?;
    let args = catalog::with_profile(&tool.doctor, profile)?;
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let started = Instant::now();
    let out = run::run(&bin, &refs, Some(&paths::search_path()), Duration::from_secs(90)).map_err(|e| e.to_string())?;
    let duration_ms = started.elapsed().as_millis();
    // After the doctor, not beside it: the listings would take the process slots the owner's own check waits for.
    let names = crate::names::known([tool]);
    let mut report = out.json();
    if let Some(r) = report.as_mut() {
        names.json(r);
        redact::json(r);
    }
    Ok(Diagnosis {
        command: format!("{} {}", tool.bin, args.join(" ")),
        exit_code: out.code,
        duration_ms,
        report,
        stderr: redact::text(&names.text(out.stderr.trim())),
    })
}

fn last_line(s: &str) -> &str {
    s.lines().rev().find(|l| !l.trim().is_empty()).unwrap_or("").trim()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cache::tests::TempProgram;
    use serde_json::json;
    use std::cell::Cell;

    #[test]
    fn a_version_below_the_minimum_or_unreadable_counts_as_older() {
        assert!(older(Some("0.115.0"), "0.116.0"));
        assert!(!older(Some("0.116.0"), "0.116.0"));
        assert!(older(None, "0.116.0"));
        assert!(!older(Some("0.1.0"), "not a version"));
    }

    #[test]
    fn an_old_program_beside_the_renamed_one_is_the_same_install() {
        let npm = PathBuf::from("/home/me/.npm-global/bin/linear");
        let pnpm = PathBuf::from("/home/me/.local/share/pnpm/linear");
        let new = [PathBuf::from("/home/me/.local/share/pnpm/lnr")];
        assert_eq!(not_beside(vec![npm.clone(), pnpm], &new), vec![npm]);
    }

    const PATH: &str = "/usr/bin";

    fn working(version: &str) -> Install {
        Install { path: "~/bin/zm".into(), version: Some(version.into()), manager: "npm", problem: None }
    }

    #[test]
    fn the_newest_copy_that_starts_is_run_and_equal_versions_keep_path_order() {
        let broken = Install { version: None, problem: Some("Cannot find module".into()), ..working("") };
        let mut copies = vec![
            (PathBuf::from("/pnpm/drive"), working("0.49.0")),
            (PathBuf::from("/broken/drive"), broken),
            (PathBuf::from("/nvm/drive"), working("0.54.3")),
            (PathBuf::from("/nvm-old/drive"), working("0.54.3")),
        ];
        newest_first(&mut copies);
        let order: Vec<_> = copies.iter().map(|(p, _)| p.to_str().unwrap()).collect();
        assert_eq!(order, ["/nvm/drive", "/nvm-old/drive", "/pnpm/drive", "/broken/drive"]);
    }

    #[test]
    fn a_changed_program_is_asked_again_and_an_unchanged_one_is_not() {
        let p = TempProgram::new("versions");
        let versions = Versions(Mutex::new(HashMap::new()));
        let asked = Cell::new(0);
        let ask = |v: &'static str| {
            let asked = &asked;
            move |_: &Path| {
                asked.set(asked.get() + 1);
                working(v)
            }
        };
        let kept = Duration::from_mins(10);
        assert_eq!(versions.answer(&p.0, false, kept, PATH.as_ref(), ask("1.0.0")).version.as_deref(), Some("1.0.0"));
        assert_eq!(versions.answer(&p.0, false, kept, PATH.as_ref(), ask("never")).version.as_deref(), Some("1.0.0"));
        assert_eq!(asked.get(), 1);

        p.update("2.0.0");
        assert_eq!(versions.answer(&p.0, false, kept, PATH.as_ref(), ask("2.0.0")).version.as_deref(), Some("2.0.0"));
        assert_eq!(asked.get(), 2);

        assert_eq!(
            versions.answer(&p.0, false, Duration::ZERO, PATH.as_ref(), ask("2.0.1")).version.as_deref(),
            Some("2.0.1")
        );
    }

    #[test]
    fn a_copy_that_fails_to_start_is_kept_briefly_and_asked_again_on_check_again() {
        let p = TempProgram::new("failing");
        let versions = Versions(Mutex::new(HashMap::new()));
        let asked = Cell::new(0);
        let broken = || {
            let asked = &asked;
            move |_: &Path| {
                asked.set(asked.get() + 1);
                Install { problem: Some("Cannot find module".into()), version: None, ..working("") }
            }
        };
        let kept = Duration::from_mins(10);
        assert!(versions.answer(&p.0, false, kept, PATH.as_ref(), broken()).problem.is_some());
        assert!(versions.answer(&p.0, false, kept, PATH.as_ref(), broken()).problem.is_some());
        assert_eq!(asked.get(), 1, "a search after a failed start does not wait for it again");

        let fixed = |_: &Path| working("2.0.0");
        assert_eq!(versions.answer(&p.0, true, kept, PATH.as_ref(), fixed).version.as_deref(), Some("2.0.0"));

        let entry = versions.0.lock().unwrap().get(&p.0).cloned().unwrap();
        let old = Instant::now().checked_sub(FAILURE_KEPT + Duration::from_secs(1)).unwrap();
        let timed_out = Install { problem: Some("timed out".into()), version: None, ..working("") };
        versions.0.lock().unwrap().insert(p.0.clone(), (entry.0, entry.1, old, timed_out));
        assert_eq!(
            versions.answer(&p.0, false, kept, PATH.as_ref(), fixed).version.as_deref(),
            Some("2.0.0"),
            "a failure expires"
        );
    }

    #[test]
    fn a_new_search_path_asks_a_failed_copy_again() {
        let p = TempProgram::new("node-switch");
        let versions = Versions(Mutex::new(HashMap::new()));
        let kept = Duration::from_mins(10);
        let broken = |_: &Path| Install { problem: Some("node: not found".into()), version: None, ..working("") };
        assert!(versions.answer(&p.0, false, kept, PATH.as_ref(), broken).problem.is_some());
        let with_node = OsStr::new("/home/me/.local/share/wirecat/node/bin:/usr/bin");
        let fixed = versions.answer(&p.0, false, kept, with_node, |_: &Path| working("2.0.0"));
        assert_eq!(fixed.version.as_deref(), Some("2.0.0"));
    }

    fn release(version: &str) -> Release {
        Release { version: version.into(), deprecated: None }
    }

    #[test]
    fn npm_answers_are_kept_and_its_silence_is_not() {
        let package = "@wirecat/kept-test";
        let version = |r: Option<Release>| r.map(|r| r.version);
        assert_eq!(latest_kept(package, false, |_| None), None);
        assert_eq!(version(latest_kept(package, false, |_| Some(release("1.0.0")))).as_deref(), Some("1.0.0"));
        assert_eq!(version(latest_kept(package, false, |_| panic!("asked twice"))).as_deref(), Some("1.0.0"));
        assert_eq!(version(latest_kept(package, true, |_| Some(release("1.1.0")))).as_deref(), Some("1.1.0"));
    }

    #[test]
    fn reads_the_latest_release_and_its_deprecation_as_npm_prints_them() {
        assert_eq!(parse_release("\"2.0.0\"\n"), Some(release("2.0.0")));
        let retired = r#"{"version": "0.157.0", "deprecated": "memo is now wcat: pnpm add -g @wirecat/wirecat"}"#;
        assert_eq!(
            parse_release(retired),
            Some(Release {
                version: "0.157.0".into(),
                deprecated: Some("memo is now wcat: pnpm add -g @wirecat/wirecat".into())
            })
        );
        assert_eq!(parse_release(r#"{"version": "1.0.0", "deprecated": ""}"#), Some(release("1.0.0")));
        assert_eq!(parse_release(""), None);
        assert_eq!(parse_release("npm error code E404"), None);
    }

    #[test]
    fn profiles_from_each_shape() {
        let tg = json!({"items": [{"profile": "personal", "account": "x"}, {"profile": "bot", "account": null}]});
        let p = parse_profiles(&tg, "items");
        assert_eq!((p[0].name.as_str(), p[0].signed_in), ("personal", Some(true)));
        assert_eq!(p[1].signed_in, Some(false));

        let zm = json!({"item": {"profiles": ["personal"]}});
        assert_eq!(parse_profiles(&zm, "item.profiles")[0].name, "personal");

        let drive = json!({"items": [{"profile": "work", "signed_in": true, "state": "saved"}]});
        assert_eq!(parse_profiles(&drive, "items")[0].signed_in, Some(true));
        let old_drive = json!({"item": {"items": [{"profile": "work"}]}});
        assert_eq!(parse_profiles(&old_drive, "items")[0].signed_in, None);
        assert_eq!(parse_profiles(&old_drive, "item.items")[0].name, "work");

        let unreadable = json!({"items": [{"profile": "work", "signed_in": null, "state": "unknown", "token_from": null,
            "account": null}]});
        assert_eq!(parse_profiles(&unreadable, "items")[0].signed_in, None);

        let mail = json!({"items": [{"profile": "work", "address": "a@b.c", "auth": "oauth"}]});
        assert_eq!(parse_profiles(&mail, "items")[0].signed_in, None);

        let err = json!({"error": {"details": {"profiles": ["a", "b"]}}});
        assert_eq!(parse_profiles(&err, "items").len(), 2);
    }
}
