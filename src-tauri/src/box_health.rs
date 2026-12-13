//! The `WireCat` Box itself, read and served over the same connection as its tools (`remote.rs`): how warm, full and
//! up to date it is, and its Wi-Fi. Every program is a fixed path with fixed words; the only input is a network's name
//! and its password when the owner joins one. Each read gives `null` when its program is missing or does not answer.

use crate::error::AppError;
use crate::run;
use serde_json::{Value, json};
use std::path::Path;
use std::time::Duration;
use zeroize::Zeroize;

const NMCLI: &str = "/usr/bin/nmcli";
const TAILSCALE: &str = "/usr/bin/tailscale";
const APT_GET: &str = "/usr/bin/apt-get";
const QUICK: Duration = Duration::from_secs(10);
/// `nmcli --wait`; the run gets a little longer so nmcli's own message arrives.
const JOIN_WAIT: &str = "40";
const JOIN_TIMEOUT: Duration = Duration::from_secs(50);
/// Joining a network changes the box's system settings, so `NetworkManager` asks polkit for these. Over SSH it answers
/// `auth` until the wirecat-box package adds its rule, and `auth` with nobody to ask is a refusal.
const JOIN_NEEDS: [&str; 3] = [
    "org.freedesktop.NetworkManager.wifi.scan",
    "org.freedesktop.NetworkManager.network-control",
    "org.freedesktop.NetworkManager.settings.modify.system",
];

pub fn health() -> Value {
    json!({
        "temperatureC": temperature(),
        "memory": memory(),
        "disk": disk(),
        "uptimeS": uptime(),
        "tailscale": tailscale(),
        "upgrades": upgrades(),
        "wifi": wifi(),
    })
}

/// A program's stdout when it exits 0, in the C locale so its words are the ones parsed here.
fn read(program: &str, args: &[&str], timeout: Duration) -> Option<String> {
    let mut cmd = run::command(Path::new(program), args, None);
    cmd.env("LC_ALL", "C");
    let out = run::run_command(cmd, timeout).ok()?;
    (out.code == Some(0)).then_some(out.stdout)
}

/// The warmest CPU zone, in °C: boards name their zones differently (`cpul_thermal_zone`, `cpu-thermal`…).
fn temperature() -> Option<f64> {
    let zones = std::fs::read_dir("/sys/class/thermal").ok()?;
    let readings = zones.filter_map(Result::ok).filter_map(|zone| {
        let kind = std::fs::read_to_string(zone.path().join("type")).ok()?;
        let milli = std::fs::read_to_string(zone.path().join("temp")).ok()?;
        Some((kind, milli))
    });
    cpu_temperature(readings)
}

fn cpu_temperature(zones: impl Iterator<Item = (String, String)>) -> Option<f64> {
    zones
        .filter(|(kind, _)| kind.to_ascii_lowercase().contains("cpu"))
        .filter_map(|(_, milli)| milli.trim().parse::<i32>().ok())
        .max()
        .map(|m| (f64::from(m) / 100.0).round() / 10.0)
}

/// What programs can still get (`MemAvailable`), not what is unused (`MemFree`): Linux fills free memory with cache.
fn memory() -> Value {
    std::fs::read_to_string("/proc/meminfo").ok().and_then(|s| meminfo(&s)).unwrap_or(Value::Null)
}

fn meminfo(text: &str) -> Option<Value> {
    let kib = |name: &str| {
        text.lines()
            .find_map(|l| l.strip_prefix(name)?.strip_prefix(':'))
            .and_then(|v| v.trim().trim_end_matches("kB").trim().parse::<u64>().ok())
            .map(|k| k * 1024)
    };
    Some(json!({ "available": kib("MemAvailable")?, "total": kib("MemTotal")? }))
}

/// The disk the tools keep their data on: the home folder's.
fn disk() -> Value {
    let Some(home) = crate::paths::home() else { return Value::Null };
    match (fs4::available_space(&home), fs4::total_space(&home)) {
        (Ok(available), Ok(total)) => json!({ "available": available, "total": total }),
        _ => Value::Null,
    }
}

fn uptime() -> Option<u64> {
    let text = std::fs::read_to_string("/proc/uptime").ok()?;
    text.split(['.', ' ']).next()?.parse().ok()
}

/// Only whether it runs: its status also holds addresses and keys, which never leave the box (rule 4).
fn tailscale() -> Option<bool> {
    let out = read(TAILSCALE, &["status", "--json", "--peers=false"], QUICK)?;
    let status: Value = serde_json::from_str(&out).ok()?;
    Some(status["BackendState"] == "Running")
}

/// Upgrades apt already knows about from the box's last package list update; a simulation, so no root and no lock.
fn upgrades() -> Option<usize> {
    let out = read(APT_GET, &["-s", "-o", "Debug::NoLocking=1", "upgrade"], Duration::from_secs(30))?;
    Some(out.lines().filter(|l| l.starts_with("Inst ")).count())
}

fn wifi() -> Value {
    // The scan may take a few seconds; without the polkit rule nmcli lists what NetworkManager saw last.
    let Some(list) = read(NMCLI, &["-t", "-f", "ACTIVE,SSID,SIGNAL,SECURITY", "dev", "wifi", "list"], QUICK) else {
        return Value::Null;
    };
    let can_join = read(NMCLI, &["-t", "general", "permissions"], QUICK).map(|p| may_join(&p));
    json!({ "networks": networks(&list), "canJoin": can_join })
}

/// nmcli's terse lines escape `:` and `\` in a value with a backslash.
fn fields(line: &str) -> Vec<String> {
    let (mut out, mut cur, mut chars) = (Vec::new(), String::new(), line.chars());
    while let Some(c) = chars.next() {
        match c {
            '\\' => cur.extend(chars.next()),
            ':' => out.push(std::mem::take(&mut cur)),
            _ => cur.push(c),
        }
    }
    out.push(cur);
    out
}

/// One row per name, the strongest access point; a hidden network has no name and cannot be chosen here.
fn networks(list: &str) -> Vec<Value> {
    let mut seen: Vec<(String, u64, String, bool)> = Vec::new();
    for line in list.lines() {
        let [active, ssid, signal, security] = fields(line).try_into().unwrap_or_default();
        if ssid.is_empty() {
            continue;
        }
        let (signal, active) = (signal.parse().unwrap_or(0), active == "yes");
        match seen.iter_mut().find(|n| n.0 == ssid) {
            Some(n) => {
                n.3 |= active;
                if signal > n.1 {
                    (n.1, n.2) = (signal, security);
                }
            }
            None => seen.push((ssid, signal, security, active)),
        }
    }
    seen.sort_by(|a, b| b.3.cmp(&a.3).then(b.1.cmp(&a.1)));
    seen.into_iter()
        .map(|(ssid, signal, security, active)| {
            json!({ "ssid": ssid, "signal": signal, "security": security, "active": active })
        })
        .collect()
}

fn may_join(permissions: &str) -> bool {
    JOIN_NEEDS.iter().all(|need| permissions.lines().any(|l| l.strip_prefix(need) == Some(":yes")))
}

const NEEDS_PACKAGE: &str = "The remote computer does not let WireCat change its Wi-Fi over SSH: NetworkManager \
                                 there asks for a password nobody can type. A setup package that allows it is coming \
                                 later.";

/// A name nmcli takes as a network, never as one of its own words or options.
fn valid_ssid(ssid: &str) -> Result<&str, AppError> {
    if ssid.is_empty() || ssid.len() > 32 || ssid.starts_with('-') || ssid.chars().any(char::is_control) {
        return Err(AppError::Failed("That is not a Wi-Fi network name the remote computer can join.".into()));
    }
    Ok(ssid)
}

/// Joins a network on the box. The password goes to nmcli as an argument, never through `--ask`: with `--ask` nmcli
/// also answers polkit's own password prompt from the same input. Nothing here logs the arguments (`run::timed` counts
/// them), and the password is wiped from nmcli's answer and from memory before anything is returned.
pub fn connect(ssid: &str, mut password: Option<String>) -> Result<(), AppError> {
    let result = join(ssid, password.as_deref());
    password.zeroize();
    result
}

fn join(ssid: &str, password: Option<&str>) -> Result<(), AppError> {
    let ssid = valid_ssid(ssid)?;
    if !read(NMCLI, &["-t", "general", "permissions"], QUICK).is_some_and(|p| may_join(&p)) {
        return Err(AppError::Failed(NEEDS_PACKAGE.into()));
    }
    let mut argv = vec!["--wait", JOIN_WAIT, "dev", "wifi", "connect", ssid];
    if let Some(p) = password.filter(|p| !p.is_empty()) {
        argv.extend(["password", p]);
    }
    let mut cmd = run::command(Path::new(NMCLI), &argv, None);
    cmd.env("LC_ALL", "C");
    let out = run::run_command(cmd, JOIN_TIMEOUT)
        .map_err(|e| AppError::Failed(format!("nmcli on the remote computer: {e}.")))?;
    if out.code == Some(0) {
        return Ok(());
    }
    let why = scrub(out.stderr.trim().lines().last().unwrap_or_default(), password);
    Err(AppError::Failed(format!("The remote computer could not join {ssid}: {why}")))
}

fn scrub(text: &str, password: Option<&str>) -> String {
    match password.filter(|p| !p.is_empty()) {
        Some(p) => text.replace(p, "•••"),
        None => text.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_warmest_cpu_zone_in_degrees() {
        let zones =
            [("cpul_thermal_zone\n", "45508\n"), ("gpu_thermal_zone\n", "52000\n"), ("cpub_thermal_zone\n", "47120\n")]
                .map(|(k, t)| (k.to_string(), t.to_string()));
        assert_eq!(cpu_temperature(zones.into_iter()), Some(47.1));
        assert_eq!(cpu_temperature(std::iter::once(("skin_zone".into(), "33424".into()))), None);
    }

    #[test]
    fn memory_counts_what_programs_can_still_get() {
        let text = "MemTotal:        6057108 kB\nMemFree:          753884 kB\nMemAvailable:    3715932 kB\n";
        assert_eq!(meminfo(text), Some(json!({ "available": 3_715_932_u64 * 1024, "total": 6_057_108_u64 * 1024 })));
        assert_eq!(meminfo("MemTotal: 1 kB\n"), None);
    }

    #[test]
    fn networks_read_nmcli_s_escapes_and_keep_one_row_per_name() {
        let list = "no:Cafe\\:Guest:40:\nyes:Digi-Ultra:72:WPA2 WPA3\nno:Digi-Ultra:80:WPA2 WPA3\nno::90:WPA2\n";
        assert_eq!(
            networks(list),
            vec![
                json!({ "ssid": "Digi-Ultra", "signal": 80, "security": "WPA2 WPA3", "active": true }),
                json!({ "ssid": "Cafe:Guest", "signal": 40, "security": "", "active": false }),
            ]
        );
    }

    #[test]
    fn joining_needs_every_permission_at_yes() {
        let today = "org.freedesktop.NetworkManager.network-control:auth\n\
                     org.freedesktop.NetworkManager.settings.modify.system:auth\n\
                     org.freedesktop.NetworkManager.wifi.scan:auth\n";
        assert!(!may_join(today));
        assert!(may_join(&today.replace(":auth", ":yes")));
        assert!(!may_join(&today.replacen(":auth", ":yes", 2)));
    }

    #[test]
    fn a_name_nmcli_could_read_as_an_option_is_refused() {
        for bad in ["", "-h", "a\nb", &"x".repeat(33)] {
            assert!(valid_ssid(bad).is_err(), "{bad:?}");
        }
        assert!(valid_ssid("Cafe: Guest").is_ok());
    }

    #[test]
    fn the_password_never_comes_back_in_an_error() {
        let said = scrub("Error: 'hunter2hunter2' is not valid WPA PSK.", Some("hunter2hunter2"));
        assert!(!said.contains("hunter2"), "{said}");
    }
}
