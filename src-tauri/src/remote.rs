//! `WireCat` on another computer, the `WireCat` Box (plan `docs/dev/plans/2026-12-13-remote-box.md`). The box runs this
//! same binary without a window, `wirecat-desktop --serve-stdio`, and answers a few of the window's own commands; the
//! laptop reaches it through `ssh`, so the owner's SSH key is the only credential.
//!
//! Protocol 1, one JSON line each: the box first prints `{"ready":true,"protocol":1,"version":…}`; each request is
//! `{"id":n,"cmd":…,"args":{…}}` and each answer `{"id":n,"ok":…}` or `{"id":n,"error":{"kind","message"}}`, exactly
//! what the window would get from Tauri. The box ends when its stdin closes.

use crate::error::AppError;
use crate::{paths, run};
use serde::Deserialize;
use serde_json::{Value, json};
use std::io::{BufRead, Write};
use std::sync::LazyLock;
use std::time::Duration;

pub const FLAG: &str = "--serve-stdio";
const PROTOCOL: u64 = 1;
/// The box's own doctor may take its full 90 s (`tools::diagnose`), plus the connection.
const CALL_TIMEOUT: Duration = Duration::from_secs(120);
/// A box with a Desktop that predates the flag would open its window; with no display it fails at once instead.
const REMOTE_LINE: [&str; 7] = ["env", "-u", "DISPLAY", "-u", "WAYLAND_DISPLAY", "wirecat-desktop", FLAG];

/// The exit code when the app was started as a server, `None` for a normal start. Only the first argument counts, so
/// a `wirecat://` link the system passes can never start it.
pub fn from_command_line() -> Option<i32> {
    if std::env::args().nth(1).as_deref() != Some(FLAG) {
        return None;
    }
    serve(std::io::stdin().lock(), std::io::stdout().lock());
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

pub fn serve(input: impl BufRead, mut output: impl Write) {
    let ready = json!({ "ready": true, "protocol": PROTOCOL, "version": env!("CARGO_PKG_VERSION") });
    if writeln!(output, "{ready}").and_then(|()| output.flush()).is_err() {
        return;
    }
    for line in input.lines().map_while(Result::ok) {
        if line.trim().is_empty() {
            continue;
        }
        let answer = match serde_json::from_str::<Request>(&line) {
            Ok(r) => match dispatch(&r.cmd, r.args) {
                Ok(ok) => json!({ "id": r.id, "ok": ok }),
                Err(e) => json!({ "id": r.id, "error": e }),
            },
            Err(e) => json!({ "id": null, "error": AppError::Failed(format!("Not a request: {e}.")) }),
        };
        if writeln!(output, "{answer}").and_then(|()| output.flush()).is_err() {
            return;
        }
    }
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

fn args<T: serde::de::DeserializeOwned>(cmd: &str, args: Value) -> Result<T, AppError> {
    serde_json::from_value(args).map_err(|e| AppError::Failed(format!("{cmd}: {e}.")))
}

fn answer<T: serde::Serialize>(value: T) -> Result<Value, AppError> {
    serde_json::to_value(value).map_err(|e| AppError::Internal(e.to_string()))
}

/// The same functions the window's commands are, so validation, masking and the catalog are the box's own. Only
/// commands that take plain arguments and change nothing; each new one is checked for what it does on a computer the
/// owner is not sitting at.
fn dispatch(cmd: &str, raw: Value) -> Result<Value, AppError> {
    use crate::commands::tools;
    tauri::async_runtime::block_on(async move {
        match cmd {
            "detect_tools" => answer(tools::detect_tools(args::<Fresh>(cmd, raw)?.fresh).await?),
            "list_profiles" => answer(tools::list_profiles(args::<ToolArgs>(cmd, raw)?.id).await?),
            "diagnose" => {
                let a = args::<ToolArgs>(cmd, raw)?;
                answer(tools::diagnose(a.id, a.profile).await?)
            }
            _ => Err(AppError::Failed(format!("{cmd} is not available on another computer yet."))),
        }
    })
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
             radxa@radxa7a.local."
        )))
    }
}

fn ssh_args(host: &str) -> Vec<&str> {
    let mut argv = vec!["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-T", "--", host];
    argv.extend(REMOTE_LINE);
    argv
}

/// One request to the box over a new `ssh` connection.
pub fn call(host: &str, cmd: &str, args: &Value) -> Result<Value, AppError> {
    let host = valid_host(host)?;
    let ssh = paths::find("ssh").ok_or_else(|| {
        AppError::NotInstalled("ssh is not installed on this computer: install OpenSSH's client.".into())
    })?;
    let request = format!("{}\n", json!({ "id": 1, "cmd": cmd, "args": args }));
    let out =
        run::run_with_input(run::command(&ssh, &ssh_args(host), None), Some(request.as_bytes()), CALL_TIMEOUT, || {
            false
        })
        .map_err(|e| AppError::Failed(format!("Could not start ssh: {e}")))?;
    read_answer(host, &out)
}

fn last_line(s: &str) -> &str {
    s.lines().rev().map(str::trim).find(|l| !l.is_empty()).unwrap_or("")
}

fn read_answer(host: &str, out: &run::Output) -> Result<Value, AppError> {
    // The box's shell profile may print before the server starts.
    let mut lines = out.stdout.lines().filter_map(|l| serde_json::from_str::<Value>(l).ok());
    let Some(ready) = lines.find(|r| r["ready"] == true) else {
        return Err(match out.code {
            // ssh's own failure: the address, the key or the host key.
            Some(255) => AppError::Failed(format!(
                "Could not reach {host} over SSH: {}. Check that `ssh {host}` works in a terminal without a password \
                 prompt.",
                last_line(&out.stderr)
            )),
            Some(127) => AppError::NotInstalled(format!(
                "WireCat Desktop is not installed on {host}: install its .deb there, then try again."
            )),
            _ => AppError::TooOld(format!(
                "WireCat Desktop on {host} does not answer as a server: update it there to {} or newer.",
                env!("CARGO_PKG_VERSION")
            )),
        });
    };
    if ready["protocol"] != PROTOCOL {
        return Err(AppError::TooOld(format!(
            "WireCat Desktop on {host} ({}) speaks another version of the protocol: update WireCat on both computers.",
            ready["version"].as_str().unwrap_or("unknown version")
        )));
    }
    let answer = lines
        .find(|a| a["id"] == 1)
        .ok_or_else(|| AppError::Failed(format!("WireCat Desktop on {host} stopped without an answer.")))?;
    if let Some(ok) = answer.get("ok") {
        return Ok(ok.clone());
    }
    let message =
        answer["error"]["message"].as_str().unwrap_or("The command failed on the other computer.").to_string();
    Err(match answer["error"]["kind"].as_str() {
        Some("not_installed") => AppError::NotInstalled(message),
        Some("too_old") => AppError::TooOld(message),
        Some("busy") => AppError::Busy(message),
        _ => AppError::Failed(message),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn served(input: &str) -> Vec<Value> {
        let mut out = Vec::new();
        serve(input.as_bytes(), &mut out);
        String::from_utf8(out).unwrap().lines().map(|l| serde_json::from_str(l).unwrap()).collect()
    }

    fn output(code: Option<i32>, stdout: &str, stderr: &str) -> run::Output {
        run::Output { code, stdout: stdout.into(), stderr: stderr.into() }
    }

    const READY: &str = r#"{"ready":true,"protocol":1,"version":"0.12.20"}"#;

    #[test]
    fn the_server_says_ready_first_with_its_protocol_and_version() {
        let lines = served("");
        assert_eq!(lines, vec![json!({ "ready": true, "protocol": 1, "version": env!("CARGO_PKG_VERSION") })]);
    }

    #[test]
    fn a_command_outside_the_list_is_refused_by_name() {
        let lines = served("{\"id\":7,\"cmd\":\"install_tool\",\"args\":{\"id\":\"tg\"}}\n");
        assert_eq!(lines[1]["id"], 7);
        assert_eq!(lines[1]["error"]["kind"], "failed");
        assert!(lines[1]["error"]["message"].as_str().unwrap().starts_with("install_tool is not available"));
    }

    #[test]
    fn the_box_validates_arguments_the_way_the_window_does() {
        let lines = served(concat!(
            "{\"id\":1,\"cmd\":\"list_profiles\",\"args\":{\"id\":\"no-such-tool\"}}\n",
            "{\"id\":2,\"cmd\":\"diagnose\",\"args\":{}}\n",
            "not json\n",
        ));
        assert_eq!(lines[1]["error"]["kind"], "unknown_tool");
        assert_eq!(lines[2]["id"], 2);
        assert!(lines[2]["error"]["message"].as_str().unwrap().contains("missing field `id`"));
        assert_eq!(lines[3]["id"], Value::Null);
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
    fn the_answer_is_the_command_s_own_value() {
        let out = output(Some(0), &format!("{READY}\n{{\"id\":1,\"ok\":[{{\"id\":\"tg\"}}]}}\n"), "");
        assert_eq!(read_answer("box", &out).unwrap(), json!([{ "id": "tg" }]));
    }

    #[test]
    fn lines_the_box_s_shell_prints_before_the_server_are_skipped() {
        let out = output(Some(0), &format!("Welcome to radxa7a\n{READY}\n{{\"id\":1,\"ok\":true}}\n"), "");
        assert_eq!(read_answer("box", &out).unwrap(), json!(true));
    }

    #[test]
    fn the_box_s_error_keeps_its_kind_and_words() {
        let out = output(
            Some(0),
            &format!(
                "{READY}\n{{\"id\":1,\"error\":{{\"kind\":\"not_installed\",\"message\":\"the tool is not \
             installed\"}}}}\n"
            ),
            "",
        );
        let e = read_answer("box", &out).unwrap_err();
        assert_eq!((e.kind(), e.to_string().as_str()), ("not_installed", "the tool is not installed"));
    }

    #[test]
    fn each_way_of_not_reaching_the_server_says_what_to_do() {
        let unreachable = read_answer("box", &output(Some(255), "", "ssh: Could not resolve hostname box\n"));
        assert!(unreachable.unwrap_err().to_string().contains("Could not reach box over SSH: ssh: Could not resolve"));
        let missing = read_answer("box", &output(Some(127), "", "env: 'wirecat-desktop': No such file or directory"));
        assert_eq!(missing.unwrap_err().kind(), "not_installed");
        let old = read_answer("box", &output(Some(1), "", "Gtk-WARNING: cannot open display"));
        assert_eq!(old.unwrap_err().kind(), "too_old");
        let other = r#"{"ready":true,"protocol":2,"version":"9.0.0"}"#;
        let newer = read_answer("box", &output(Some(0), other, "")).unwrap_err();
        assert!(newer.to_string().contains("(9.0.0) speaks another version"));
        let cut = read_answer("box", &output(Some(0), READY, "")).unwrap_err();
        assert!(cut.to_string().contains("stopped without an answer"));
    }
}
