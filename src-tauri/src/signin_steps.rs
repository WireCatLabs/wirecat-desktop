use crate::redact;
use crate::run::Line;
use serde::Serialize;
use serde_json::Value;

/// Steps of a sign-in for the window. A QR code, a pairing code and a sign-in link are login tokens while they are
/// valid: they travel on the Channel only and are never written to a log, an error or a report. Answers never pass
/// through here at all: they go from `sign_in_answer` straight to the tool's stdin.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase", rename_all_fields = "camelCase", tag = "event")]
pub enum SignInEvent {
    /// A new code replaces the one before it. `text` is the tool's half-block drawing; `expires_at` is null when the
    /// tool does not say.
    Qr {
        text: String,
        expires_at: Option<String>,
        scan: Option<String>,
    },
    /// A code the owner types into the phone, or, with `url`, on the provider's page (cli-core's device sign-in).
    PairingCode {
        code: String,
        place: Option<String>,
        expires_at: Option<String>,
        url: Option<String>,
    },
    /// A page the owner approves in the browser; the tool has usually opened it already.
    OpenUrl {
        url: String,
        purpose: Option<String>,
    },
    /// The tool waits for one answer, sent with `sign_in_answer`. `secret` answers are masked in the window.
    Needs {
        field: String,
        secret: bool,
        prompt: String,
        hint: Option<String>,
    },
    /// A line the tool wrote for people, masked, such as its warning before linking.
    Note {
        text: String,
    },
    /// `history` and `waiting` are `wa`'s wait for the phone's history; other steps come with the tool's message.
    Progress {
        step: String,
        message: Option<String>,
    },
    /// The account's id and name stay in Rust.
    Done {
        already_linked: bool,
        received: Option<Received>,
    },
    /// `reason` is cli-base's finer name for the failure (`device.in-use`, `command.timed-out`), when the tool sent one.
    Failed {
        message: String,
        code: Option<String>,
        reason: Option<String>,
        details: Option<FailureDetails>,
    },
    Stopped,
}

/// What a refusal's `details` give the window to act on, each checked: the accounts the tool can read, to pick one,
/// and the page that fixes the refusal (gthb's `install_url`, `configure_url`), `https://` only.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FailureDetails {
    pub owners: Vec<String>,
    pub page: Option<String>,
}

impl FailureDetails {
    /// At most 100 owners: a picker longer than that is not a choice anyone makes in a dialog.
    fn of(details: &Value) -> Option<Self> {
        let owners: Vec<String> = details["owners"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .filter_map(|o| crate::signin::valid_owner(o).ok())
            .take(100)
            .collect();
        let page = ["install_url", "configure_url"]
            .iter()
            .filter_map(|k| details[*k].as_str())
            .find(|u| u.starts_with("https://") && !u.contains(char::is_whitespace))
            .map(str::to_string);
        (!owners.is_empty() || page.is_some()).then_some(Self { owners, page })
    }
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct Received {
    pub chats: u64,
    pub messages: u64,
    pub people: u64,
}

pub const NEEDS_UPDATE: &str = "needs_update";

/// Reads the tool's lines into steps. Off a terminal the tool also prints each code as a plain drawing, with a note
/// for agents on pasting it, and the sign-in link as plain text; all are dropped here, so no form of a code or link
/// reaches anything but its own step.
#[derive(Default)]
pub struct Parser {
    scan: Option<String>,
    url: Option<String>,
    /// A setup flow's `apply` run: its answer counts only with `outcome: "ok"`, as the setup format says.
    setup: bool,
}

impl Parser {
    pub fn setup() -> Self {
        Self { setup: true, ..Self::default() }
    }

    pub fn read(&mut self, line: Line) -> Option<SignInEvent> {
        match line {
            Line::Out(l) => answer(&l, self.setup),
            Line::Err(l) => self.diagnostic(&l),
        }
    }

    fn diagnostic(&mut self, line: &str) -> Option<SignInEvent> {
        // A progress line rewrites itself with carriage returns; the last state is the one that counts.
        let line = line.rsplit('\r').map(str::trim).find(|s| !s.is_empty())?;
        if line.starts_with('{') {
            let value: Value = serde_json::from_str(line).ok()?;
            return self.event(&value).or_else(|| error(&value));
        }
        if is_drawing(line)
            || line.starts_with("agents:")
            || self.scan.as_deref() == Some(line)
            || self.url.as_deref().is_some_and(|url| line.contains(url))
            // max's success line names the account, which stays in Rust.
            || line.starts_with("logged in as ")
        {
            return None;
        }
        // mail prints its sign-in link only as text, and opens the browser itself.
        if let Some(url) = plain_link(line).filter(|_| self.url.is_none()) {
            self.url = Some(url.clone());
            return Some(SignInEvent::OpenUrl { url, purpose: None });
        }
        if line.starts_with("receiving history from the phone") {
            return Some(progress("history"));
        }
        if line.starts_with("still waiting for the phone's history") {
            return Some(progress("waiting"));
        }
        Some(SignInEvent::Note { text: redact::text(line) })
    }

    fn event(&mut self, value: &Value) -> Option<SignInEvent> {
        let text = |k: &str| value[k].as_str().map(str::to_string);
        match value["event"].as_str()? {
            "qr" => {
                let qr = &value["qr"];
                self.scan = qr["scan"].as_str().map(str::to_string);
                Some(SignInEvent::Qr {
                    text: qr["text"].as_str()?.to_string(),
                    expires_at: qr["expires_at"].as_str().map(str::to_string),
                    scan: self.scan.clone(),
                })
            }
            "pairing_code" => Some(SignInEvent::PairingCode {
                code: text("code")?,
                place: text("where"),
                expires_at: text("expires_at"),
                url: text("url").filter(|u| u.starts_with("https://") && !u.contains(char::is_whitespace)),
            }),
            "open_url" => {
                let url = text("url").filter(|u| u.starts_with("https://"))?;
                self.url = Some(url.clone());
                Some(SignInEvent::OpenUrl { url, purpose: text("purpose").map(|p| redact::text(&p)) })
            }
            "needs" => Some(SignInEvent::Needs {
                field: text("field")?,
                secret: value["secret"] != false,
                prompt: text("prompt")?,
                hint: text("hint"),
            }),
            "progress" => {
                Some(SignInEvent::Progress { step: text("step")?, message: text("message").map(|m| redact::text(&m)) })
            }
            _ => None,
        }
    }
}

/// `Open Microsoft sign-in: https://…`, cli-core's line for a person when there are no `open_url` steps.
fn plain_link(line: &str) -> Option<String> {
    let (_, url) = line.strip_prefix("Open ")?.split_once(" sign-in: ")?;
    (url.starts_with("https://") && !url.contains(char::is_whitespace)).then(|| url.to_string())
}

fn progress(step: &str) -> SignInEvent {
    SignInEvent::Progress { step: step.into(), message: None }
}

fn is_drawing(line: &str) -> bool {
    line.chars().all(|c| matches!(c, '█' | '▀' | '▄' | ' '))
}

fn answer(line: &str, setup: bool) -> Option<SignInEvent> {
    let value: Value = serde_json::from_str(line.trim()).ok()?;
    let item = &value["item"];
    if setup && item.is_object() && item["outcome"] != "ok" {
        return Some(SignInEvent::Failed {
            message: "The tool did not confirm that the settings were saved.".into(),
            code: item["code"].as_str().map(str::to_string),
            reason: None,
            details: None,
        });
    }
    if item.is_object() {
        let count = |k: &str| item["received"][k].as_u64().unwrap_or(0);
        let received = item["received"].is_object().then(|| Received {
            chats: count("chats"),
            messages: count("messages"),
            people: count("people"),
        });
        let already = item["already_linked"] == true || item["already_logged_in"] == true;
        return Some(SignInEvent::Done { already_linked: already, received });
    }
    error(&value)
}

fn error(value: &Value) -> Option<SignInEvent> {
    let error = value.get("error")?;
    let message = error["message"].as_str().unwrap_or("the sign-in failed");
    // A tool from before cli-core's sign-in steps does not know the flag the app passes.
    if crate::memo_cli::unknown_to_cli(message) {
        return Some(SignInEvent::Failed {
            message: "This version cannot sign in here yet. Update it on the Tools page, or use Open terminal.".into(),
            code: Some(NEEDS_UPDATE.into()),
            reason: None,
            details: None,
        });
    }
    let word = |k: &str| error[k].as_str().map(str::to_string);
    Some(SignInEvent::Failed {
        message: redact::text(message),
        code: word("code"),
        reason: word("reason"),
        details: FailureDetails::of(&error["details"]),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const DRAWING: &str = "█████████\n██ ▄▄ ▀██\n▀▀▀▀▀▀▀▀▀";
    const SCAN: &str = "scan in WhatsApp → Settings → Linked devices → Link a device";

    fn err(lines: &[&str]) -> Vec<SignInEvent> {
        let mut parser = Parser::default();
        lines.iter().filter_map(|l| parser.read(Line::Err((*l).to_string()))).collect()
    }

    /// The stderr and stdout of `wa fresh session start qr --json` on whatsapp-cli's own fake engine.
    fn transcript() -> Vec<Line> {
        let qr = serde_json::json!({ "event": "qr", "qr": { "text": DRAWING, "expires_at": null, "scan": SCAN } });
        let mut lines: Vec<Line> = [
            "Before you link: wa is not an official WhatsApp app, and WhatsApp may ban an account that uses one.",
            "",
        ]
        .into_iter()
        .chain(DRAWING.lines())
        .chain([
            "",
            &qr.to_string(),
            "agents: paste the QR code above into the chat as a code block, exactly as printed; when a new one is printed, paste it and say the old one expired",
            SCAN,
            "receiving history from the phone; keep WhatsApp open on it. Ctrl+C stops — `serve` picks up the rest.",
            "still waiting for the phone's history — keep WhatsApp open on the phone; it can take a minute",
            "agents: `wa skill install` installs this tool's guide",
        ])
        .map(|l| Line::Err(l.to_string()))
        .collect();
        lines.push(Line::Out(
            r#"{"item":{"profile":"fresh","account":{"id":"100000000000001@lid","name":"Owner"},"already_linked":false,"received":{"chats":4,"messages":14,"people":2}},"meta":{"run_id":"r","complete":true}}"#.into(),
        ));
        lines
    }

    #[test]
    fn reads_a_whole_whatsapp_sign_in_into_steps() {
        let mut parser = Parser::default();
        let steps: Vec<_> = transcript().into_iter().filter_map(|l| parser.read(l)).collect();
        assert_eq!(
            steps,
            vec![
                SignInEvent::Note {
                    text: "Before you link: wa is not an official WhatsApp app, and WhatsApp may ban an account that uses one."
                        .into()
                },
                SignInEvent::Qr { text: DRAWING.into(), expires_at: None, scan: Some(SCAN.into()) },
                progress("history"),
                progress("waiting"),
                SignInEvent::Done {
                    already_linked: false,
                    received: Some(Received { chats: 4, messages: 14, people: 2 })
                },
            ]
        );
    }

    #[test]
    fn the_code_reaches_only_the_qr_step() {
        let mut parser = Parser::default();
        for step in transcript().into_iter().filter_map(|l| parser.read(l)) {
            let json = serde_json::to_string(&step).unwrap();
            let carries = json.contains("██ ▄▄ ▀██");
            assert_eq!(carries, matches!(step, SignInEvent::Qr { .. }), "{json}");
            assert!(!json.contains("Owner") && !json.contains("@lid"), "{json}");
        }
    }

    /// `tg x session start phone --json --answer-stdin` the first time, as the cli-core helper prints it.
    #[test]
    fn reads_telegrams_questions_and_the_link_it_opened() {
        let steps = err(&[
            r#"{"event":"open_url","url":"https://my.telegram.org/apps","purpose":"copy App api_id and App api_hash."}"#,
            r#"{"event":"needs","field":"api_id","secret":false,"prompt":"App api_id","hint":null}"#,
            r#"{"event":"needs","field":"password","secret":true,"prompt":"2FA password (not shown)","hint":"the cat"}"#,
        ]);
        assert_eq!(
            steps,
            vec![
                SignInEvent::OpenUrl {
                    url: "https://my.telegram.org/apps".into(),
                    purpose: Some("copy App api_id and App api_hash.".into())
                },
                SignInEvent::Needs { field: "api_id".into(), secret: false, prompt: "App api_id".into(), hint: None },
                SignInEvent::Needs {
                    field: "password".into(),
                    secret: true,
                    prompt: "2FA password (not shown)".into(),
                    hint: Some("the cat".into())
                },
            ]
        );
    }

    #[test]
    fn reads_b24s_local_application_sign_in_as_one_browser_step() {
        // b24 0.14.0's stderr for `session start --portal --client-id --json`, the key piped on stdin.
        let url = "https://acme.example.org/oauth/authorize/?response_type=code&client_id=local.1&redirect_uri=https%3A%2F%2Fwirecat.dev%2Fwebhooks%2Fapps%2Fb24-callback&state=1.x";
        let steps = err(&[
            &serde_json::json!({ "event": "open_url", "url": url, "purpose": "Sign in to Bitrix24 and allow the application" })
                .to_string(),
            "",
            &format!("Open the Bitrix24 sign-in: {url}"),
        ]);
        assert_eq!(steps.len(), 1, "{steps:?}");
        assert!(matches!(&steps[0], SignInEvent::OpenUrl { url: u, .. } if u == url));
    }

    #[test]
    fn the_link_reaches_only_its_step_and_only_https_opens() {
        let url = "https://accounts.google.com/o/oauth2/v2/auth?client_id=1&state=abc";
        let steps = err(&[
            &serde_json::json!({ "event": "open_url", "url": url, "purpose": "choose the account" }).to_string(),
            &format!("Open Google sign-in: {url}"),
            r#"{"event":"open_url","url":"file:///etc/passwd","purpose":"x"}"#,
            "logged in as Owner Name",
        ]);
        assert_eq!(steps.len(), 1, "{steps:?}");
        assert!(matches!(&steps[0], SignInEvent::OpenUrl { url: u, .. } if u == url));
    }

    /// `mail x session start --address me@outlook.com --json --quiet`, as mail 0.14 prints it.
    #[test]
    fn a_link_printed_only_as_text_is_a_step() {
        let url = "https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=1&state=abc";
        let steps = err(&[&format!("Open Microsoft sign-in: {url}"), ""]);
        assert_eq!(steps, vec![SignInEvent::OpenUrl { url: url.into(), purpose: None }]);
        assert!(matches!(&err(&["Open Google sign-in: http://example.com"])[0], SignInEvent::Note { .. }));
    }

    #[test]
    fn reads_a_pairing_code_and_the_helpers_progress() {
        let steps = err(&[
            r#"{"event":"pairing_code","code":"ABCD-EFGH","where":"WhatsApp → Linked devices","expires_at":null}"#,
            r#"{"event":"progress","step":"login","message":"logging in"}"#,
        ]);
        assert_eq!(
            steps,
            vec![
                SignInEvent::PairingCode {
                    code: "ABCD-EFGH".into(),
                    place: Some("WhatsApp → Linked devices".into()),
                    expires_at: None,
                    url: None,
                },
                SignInEvent::Progress { step: "login".into(), message: Some("logging in".into()) },
            ]
        );
    }

    /// cli-core 3.14.5's device sign-in under `--json`: `open_url`, then the code with the same page as `url`.
    #[test]
    fn reads_a_device_code_with_its_page_and_drops_a_page_that_is_not_https() {
        let code = |url: &str| {
            serde_json::json!({ "event": "pairing_code", "code": "WDJB-MJHT", "where": "Open it and enter it there",
                "expires_at": "2026-12-06T10:15:00.000Z", "url": url })
            .to_string()
        };
        let steps = err(&[&code("https://github.com/login/device")]);
        assert!(
            matches!(&steps[0], SignInEvent::PairingCode { url: Some(u), .. } if u == "https://github.com/login/device")
        );
        for bad in ["http://github.com/login/device", "javascript:alert(1)", "https://x.com/a b"] {
            assert!(matches!(&err(&[&code(bad)])[0], SignInEvent::PairingCode { url: None, .. }), "{bad}");
        }
    }

    /// gthb's refusals (github-cli `src/installations.ts`): the owners to pick from, and the app's install page.
    #[test]
    fn a_refusal_keeps_the_owners_to_choose_from_and_an_https_page_only() {
        let refusal = |details: serde_json::Value| {
            let line = serde_json::json!({ "error": { "code": "validation_error", "reason": "github.owner-choice",
                "message": "x", "details": details } });
            match err(&[&line.to_string()]).remove(0) {
                SignInEvent::Failed { details, .. } => details,
                other => panic!("{other:?}"),
            }
        };
        let choice = refusal(serde_json::json!({ "owners": ["octo-org", "Octo-Owner", "--help", "a b", 7] }));
        assert_eq!(choice, Some(FailureDetails { owners: vec!["octo-org".into(), "Octo-Owner".into()], page: None }));
        let install = refusal(serde_json::json!({
            "install_url": "https://github.com/apps/wirecat-app/installations/new", "owners": [] }));
        assert_eq!(
            install.and_then(|d| d.page).as_deref(),
            Some("https://github.com/apps/wirecat-app/installations/new")
        );
        assert_eq!(refusal(serde_json::json!({ "install_url": "http://github.com/apps/x" })), None);
        assert_eq!(refusal(serde_json::Value::Null), None);
    }

    #[test]
    fn a_setup_run_succeeds_only_on_the_outcome_ok() {
        let mut setup = Parser::setup();
        let ok = r#"{"item":{"outcome":"ok","profile":"office","saved":["db_host"]}}"#;
        assert!(matches!(setup.read(Line::Out(ok.into())), Some(SignInEvent::Done { .. })));
        for other in [r#"{"item":{"profile":"office"}}"#, r#"{"item":{"outcome":"error","profile":"office"}}"#] {
            let read = Parser::setup().read(Line::Out(other.into()));
            assert!(matches!(read, Some(SignInEvent::Failed { .. })), "{other}");
        }
        let sign_in = r#"{"item":{"profile":"office"}}"#;
        assert!(matches!(Parser::default().read(Line::Out(sign_in.into())), Some(SignInEvent::Done { .. })));
    }

    #[test]
    fn reads_the_tools_refusal_a_tool_too_old_and_a_profile_already_signed_in() {
        let refusal = r#"{"error":{"code":"validation_error","reason":"input.required","message":"wa x session start asks questions — run it in a terminal"}}"#;
        assert_eq!(
            err(&[refusal]),
            vec![SignInEvent::Failed {
                message: "wa x session start asks questions — run it in a terminal".into(),
                code: Some("validation_error".into()),
                reason: Some("input.required".into()),
                details: None,
            }]
        );
        let old = r#"{"error":{"code":"validation_error","message":"unknown option '--answer-stdin'"}}"#;
        assert!(matches!(&err(&[old])[0], SignInEvent::Failed { code: Some(c), .. } if c == NEEDS_UPDATE));
        let mut parser = Parser::default();
        let linked = r#"{"item":{"profile":"linked","account":{"id":"1@lid","name":"Owner"},"already_linked":true}}"#;
        assert_eq!(
            parser.read(Line::Out(linked.into())),
            Some(SignInEvent::Done { already_linked: true, received: None })
        );
        let tg = r#"{"item":{"profile":"p","account":{"id":"1","name":"Owner"},"already_logged_in":true}}"#;
        assert_eq!(parser.read(Line::Out(tg.into())), Some(SignInEvent::Done { already_linked: true, received: None }));
    }

    /// `wa x session start phone --json --answer-stdin` and the QR step, as whatsapp-cli prints them.
    #[test]
    fn reads_whatsapps_json_lines_for_qr_phone_and_the_history_wait() {
        let qr = serde_json::json!({
            "event": "qr", "qr": { "text": DRAWING, "expires_at": "2026-11-07T12:01:00.000Z", "scan": SCAN }
        });
        let steps = err(&[
            &qr.to_string(),
            r#"{"event":"needs","field":"phone","secret":false,"prompt":"Phone number","hint":null}"#,
            r#"{"event":"pairing_code","code":"ABCD-EFGH","where":"WhatsApp → Linked devices","expires_at":null}"#,
            r#"{"event":"progress","step":"history","message":"receiving history from the phone"}"#,
            r#"{"event":"progress","step":"waiting","message":"still waiting for the phone's history"}"#,
        ]);
        assert!(matches!(
            &steps[0],
            SignInEvent::Qr { expires_at: Some(at), .. } if at == "2026-11-07T12:01:00.000Z"
        ));
        assert!(matches!(&steps[1], SignInEvent::Needs { field, secret: false, .. } if field == "phone"));
        assert!(matches!(&steps[2], SignInEvent::PairingCode { place: Some(_), expires_at: None, .. }));
        assert_eq!(
            steps[3..],
            [
                SignInEvent::Progress {
                    step: "history".into(),
                    message: Some("receiving history from the phone".into())
                },
                SignInEvent::Progress {
                    step: "waiting".into(),
                    message: Some("still waiting for the phone's history".into())
                },
            ]
        );
    }

    #[test]
    fn a_failure_keeps_the_reason_the_window_has_words_for() {
        for reason in ["zoom.client-id-missing", "mail.app-password-required"] {
            let line = serde_json::json!({ "error": { "code": "validation_error", "reason": reason, "message": "x" } });
            let steps = err(&[&line.to_string()]);
            assert!(matches!(&steps[0], SignInEvent::Failed { reason: Some(r), .. } if r == reason), "{reason}");
        }
    }
}
