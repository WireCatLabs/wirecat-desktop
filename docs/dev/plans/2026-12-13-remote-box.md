# Plan: WireCat on another computer (the WireCat Box)

Status: design, 2026-12-13; phase 1 built in PR #563 (`src-tauri/src/remote.rs`, Settings → "WireCat on another
computer"), phase 2 in the PR stacked on it (the Tools page on the box over one kept SSH connection). The owner's
answers of 2026-12-13 are in "Decisions" below. Journal: TASK-164. Asked by the owner:

- **(d) Server mode.** The part of Desktop that installs, runs and signs in the CLIs runs on a small always-on Linux
  arm64 board, the WireCat Box (Radxa Cubie A7A, Debian 13, 6 GB RAM, user `radxa`, LAN and Tailscale). The window
  (Desktop on a laptop, later a browser or a phone) talks to it over the network. This is the long-term shape.
- **(c) SSH.** Desktop on the laptop runs the CLIs on the box over SSH. A cheap experiment, and ideally the same seam
  as (d), so (c) is a transport of (d) and not throwaway work.

Box research: `ubuntu_setup-radxa/sbc/radxa-cubie-a7a/docs/onboarding.md` (mDNS `_wirecat._tcp`, pairing code,
optional Tailscale) and `docs/arm64.md` there (Desktop 0.12.19 already ships a signed arm64 `.deb` and AppImage).

## The answer in short

- **The seam is the command boundary**, not the process runner. Every page reaches Rust through one function,
  `invoke()` in `src/platform/bridge.ts:168`, and every Rust command is a plain `async fn` in
  `src-tauri/src/commands/`. The same functions can answer a request that came from another computer.
- **The box runs the same Desktop binary without a window** (`wirecat-desktop --serve-stdio` today; a listener
  later) and answers with the same command functions. Detection, masking (rule 4), the keyring and the catalog all
  run on the box, unchanged.
- **Transports carry one protocol**: JSON lines, `{id, cmd, args}` in, `{id, ok}` or `{id, error}` out. SSH carries it
  over the process's stdin and stdout (c). An HTTP/WebSocket listener carries it on the network (d).
- **Phase 1**: Settings on the laptop takes an SSH address, lists the WireCat tools on the box with their versions,
  lists a tool's profiles and runs its read-only check (`doctor --json`) there.
- **Phase 2**: the Tools page switches between "This computer" and the box. Install and update, Node.js setup, sign-in
  (QR, phone codes, answers typed in the window, browser pages through an SSH port forward) and sync run on the box,
  their progress arriving as events on the same connection.

## Why not make `run.rs` remote

Running every process over SSH looks cheaper, but much of the backend reads the local machine without starting a
process. A remote `run.rs` would mix the box's processes with the laptop's files and give wrong answers in silence.

| What the backend touches on "this computer" | Where | Remote `run.rs` would… |
| --- | --- | --- |
| Finding programs: PATH from the login shell, `which` in every folder | `paths.rs:13` `search_path`, `paths.rs:391` `find_all` | find the laptop's copies, then run the box's |
| Data folders, their sizes, deleting them | `storage.rs`, `backup.rs` | measure and delete on the laptop |
| The app's own Node.js, downloaded and unpacked | `node.rs:403` `setup` | install Node on the laptop |
| PATH blocks in shell profiles, the Windows registry | `profile.rs` | change the laptop's profiles |
| The keyring (Cloudflare's certificate and tunnel) | `cloudflare.rs:38` | keep the box's secrets on the laptop |
| Agents' settings files (`~/.claude.json`, `~/.cursor/mcp.json`…) | `mcp.rs`, `skills.rs` | read the laptop's agents |
| Tailscale, Funnel, cloudflared, local ports | `tailscale.rs`, `mcp_server.rs`, `cloudflare.rs` | open the laptop's ports for the box's servers |
| Opening a page, a folder, a terminal | `host_open.rs:76` `url`, `terminal.rs` | right: these must stay on the laptop |

So the line runs between "the window" and "the machine the tools live on", and that line is already the command
boundary. 354 commands cross it today (`grep -c '#\[tauri::command\]'`), 20 of them with a `Channel` for progress.

## The seam

```text
 laptop                                             box (Linux arm64)
 ┌───────────────────────────┐                      ┌──────────────────────────────────┐
 │ React pages               │                      │ wirecat-desktop --serve-stdio    │
 │   platform.remote*()      │                      │   remote::serve: read a line,    │
 │        │ Tauri invoke     │                      │   dispatch to commands::*,       │
 │ commands/remote.rs        │   transport          │   answer a line                  │
 │   remote::call(host, …) ──┼──────────────────────┼──▶ tools::detect_all, diagnose…  │
 │                           │ ssh -T -- host …     │   (catalog, redact, keyring here)│
 └───────────────────────────┘ (later: wss://…)     └──────────────────────────────────┘
```

**Box side.** `remote::from_command_line` (`src-tauri/src/remote.rs`) runs before any window, like the self-test
(`src-tauri/src/main.rs:5`, `self_test.rs:52`): only when the first argument is `--serve-stdio`, so a `wirecat://`
link can never start it. `remote::serve` reads requests and calls the same command functions the window calls, on
Tauri's async runtime, which works without a window (tested by `src-tauri/tests/serve_stdio.rs`).

**Only listed commands are served** (`remote::SERVED`). Phase 1 served three reads; phase 2 serves the Tools page:
reads (`box_status`, `readiness`, `detect_tools`, `latest_versions`, `deprecated_tools`, `list_profiles`, `diagnose`,
`sync_last`, `store_compat`, `store_preflight`, `sync_schedule_status`, `background_status`, `permissions_show`,
`writes_show`, `list_bots`, `account_rename_supported`, `tool_network`, `node_offer`) and the runs the owner starts and
watches (`setup_node`, `install_tool`, `sign_in`, `sync_run`, with `cancel_node_setup`, `cancel_install`,
`sign_in_answer`, `sign_in_stop`, `sync_stop`). Anything else gets an error that names it. A command joins the list
only after someone checks what it does on a computer the owner is not sitting at. An account's sync schedule
(`sync_schedule_set`) joined after phase 2 ("Schedules on the box" below). The box's own state and its Wi-Fi (`box_health`, `wifi_connect`) joined after that ("The box's own state and
its Wi-Fi" below). A permission, a background service, an
uninstall, bots and MCP servers are not served yet.

**Events.** A command that reports progress takes a Tauri `Channel`. On the box the channel is `Channel::new` with no
window behind it: each event becomes a line `{"id":n,"event":…}` for the request, before its answer. The streaming
commands are split into a shared function (`commands::tools::install`, `commands::signin::run_sign_in`,
`commands::sync::run_sync`, `commands::node::set_up_node`) that both the `#[tauri::command]` and `remote::dispatch`
call, so validation stays in one place. Requests run side by side on the box, so `sign_in_answer` and the stops reach a
run that is still going. When the input closes (the laptop went away), the box asks every run it started to stop.

**Laptop side.** One `ssh` child is kept per box (`remote::connection`); a reader thread routes each line to its
request by id: events to the window's `Channel`, the answer to the waiting call. Reads wait at most 120 s; the runs
wait as long as the box's own limits allow. A lost connection fails every waiting request with "the connection was
lost", and the next request opens a new one. The window reaches it through one Tauri command, `remote_invoke(host, cmd,
args, onEvent)`: `cmd` is a command name checked against `remote::SERVED` on the laptop and again on the box, never a
command line, and the arguments are validated by the box's own command functions as the window's are (rule 2).

**The window.** `src/platform/box.ts` builds the platform the pages use while the Tools page shows the box: the served
commands go to `remote_invoke`; opening a page, the window and what every page's frame asks on its own (WireCat's
update, its news, a bug report, quick search, the tools' alerts) stay with this computer; every other method rejects with "not
available on a WireCat Box yet". It never falls back to this computer: an Install pressed while the window shows the
box must never install on the laptop. `features/tools/box-store.ts` switches `platform` (`showComputer` in
`bridge.ts`), drops every answer kept from the other computer (the query cache, tools, compat, readiness, sync), and
turns back to this computer when the owner leaves the Tools page, since every other page works on this computer only.
An answer that arrives after the switch is dropped (`platform !== asked` in the stores).

**Protocol 1** (one line each, UTF-8 JSON):

| Direction | Line |
| --- | --- |
| box → laptop, first | `{"ready":true,"protocol":1,"version":"0.12.20"}` |
| laptop → box | `{"id":1,"cmd":"detect_tools","args":{"fresh":false}}` |
| box → laptop | `{"id":1,"ok":<the command's answer>}` or `{"id":1,"error":{"kind":"…","message":"…"}}` |

The answer is exactly what the window would get from Tauri: the same JSON, the same `{kind, message}` errors. A
protocol number that differs is refused with "update WireCat on both computers". It copies the shape of the command
servers (`cli_server.rs:9`), which the CLIs already speak.

## Transports

| Transport | For | Auth | Status |
| --- | --- | --- | --- |
| **Local** (Tauri IPC) | the window on the same computer | none needed | today |
| **SSH stdio**: `ssh -o BatchMode=yes -T -- <user@host> env -u DISPLAY -u WAYLAND_DISPLAY wirecat-desktop --serve-stdio` | (c), and any owner who already has SSH keys | the owner's SSH key | phase 1 |
| **SSH, kept open**: one `ssh` child kept per box, many requests on it, `Channel` events as lines | sign-in and progress over (c) | same | phase 2 (built) |
| **WebSocket** on the box (`wss://`), the same lines | (d): Desktop without SSH, a browser, a phone | pairing key, or Tailscale identity | phase 3 |

Notes on the SSH line:

- **Fixed words only.** SSH hands the remote part to the box's shell as one line. Every word is a constant in
  `remote.rs`; the only input is the address, which must look like `user@host` or `host` (letters, digits, `.`, `-`,
  `_`, no leading `-`) and comes after `--`. Rule 2's "no shell line from input" holds.
- **`BatchMode=yes`**: SSH never asks for a password or a host key in a window that cannot show it. A first connection
  needs the host key in `known_hosts`; the error says to run `ssh <host>` once in a terminal.
- **`env -u DISPLAY -u WAYLAND_DISPLAY`**: a box with Desktop 0.12.19 or older does not know the flag and would start
  its window. Without a display it fails at once instead, and the laptop says "update WireCat on the box".
- **Program name**: `wirecat-desktop` on PATH, which the `.deb` installs as `/usr/bin/wirecat-desktop` (checked with
  `dpkg -L wirecat` on an installed 0.12.12). An AppImage on the box is not found (phase 4 decides the box's package).
- **The CLIs' command servers** (`cli_server.rs`) that `list_profiles` and `diagnose` start are ended when the input
  closes, with the same `cli_server::stop_all` the window calls when it closes, so a check leaves no Node process
  idling on the box.
- Phase 1 opened one `ssh` per request; phase 2 keeps one child with many requests, so only the first request pays for
  the connection (not measured on the box yet).

## Which commands can run on the box

| Group | Examples | On a box |
| --- | --- | --- |
| Read the tools, no side effects | `detect_tools`, `list_profiles`, `diagnose`, `latest_versions`, `runs_list`, `storage_report`, `store_info` | serve as they are |
| Change the box, short | `install_tool`, `config_set`, `skill_install`, `mcp_server_start` | serve after phase 2 (most take a `Channel`) |
| Need the owner while they run | `sign_in` + `sign_in_answer`, `sync_run`, `backup_run` | serve over a kept connection with events (phase 2) |
| Belong to the window's computer | `open_url`, `open_folder`, `open_terminal`, window size, quick search shortcut, notifications, the updater | never: they stay local |
| Make sense only for the computer you sit at | `setup_node` PATH blocks, `tailscale_install`, `cloudflare` login | rethink for the box (phase 4) |

Phase 2 built the refusal in `src/platform/box.ts`: served commands go to the box, the rest reject with "not available
on a WireCat Box yet". On the box's Tools page the MCP server, agents and skill checks are refused this way and show
nothing; a terminal sign-in ("Open terminal") is refused rather than opened on the laptop.

## Signing in on the box from the window

The CLIs already describe each sign-in step as a JSON line (`signin-api.md`); `signin.rs` turns them into events on
a `Channel` and writes answers to the tool's stdin (`commands/signin.rs:13`, `:100`). Over a kept connection the
events become lines and the answer is one more request, so:

- **QR codes** (WhatsApp, MAX, Telegram): the code is drawn in the window as today. It is a login token while valid,
  so it travels only inside SSH or TLS, never over plain HTTP (RISK-129).
- **Phone codes and passwords** (Telegram): typed in the window, sent as one request, written to the tool's stdin on
  the box. The laptop wipes the request line it wrote (`zeroize`) and the box wipes the answer once written to the
  tool (`signin::Answer`); the box's copy of the request line is not wiped yet. Never in a URL, never logged.
- **Browser OAuth** (Zoom, Drive, Google Calendar): the hard one (RISK-130). The CLI on the box opens a callback on
  the box's `127.0.0.1`; the owner's browser on the laptop cannot reach it. Phase 2 built option 1: when an `openUrl`
  event passes through `remote::invoke`, its `redirect_uri` is read; a loopback one (`127.0.0.1` or `localhost`, port
  1024 or above, plain `http`) gets `ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:<p>:127.0.0.1:<p> -- <host>`
  before the event reaches the window, so the page the laptop's browser opens can answer the box. The forward ends with
  the sign-in. A port already used on the laptop is said as a note in the sign-in, in plain words. The window opens
  the page on the laptop only when the owner presses Open (`signin-api.md`: an `open_url` that is not `https://` is
  dropped), so the forward is up before the browser asks. A provider page whose callback is not in the URL (Zoom's own page, a device code) gets no forward and needs none or option 2. Not
  tried against a real provider yet. Options, cheapest first:
  1. **SSH port forward** of the CLI's callback port for the length of the sign-in (`ssh -L`), so the laptop's
     browser reaches it. Works only over SSH.
  2. **Device code flow** in the CLI (Google and Microsoft support it; Zoom does not, to be checked). Rule 1: it is
     added to the CLI, not here.
  3. **The box's server forwards the callback** on its own address. Needs the provider to accept that redirect.
  The `open_url` step opens the page on the laptop (the window's computer), never on the box.

## Authentication and pairing

Owner-only access, nothing secret in a URL, and the box's secrets stay on the box.

- **SSH (phase 1 and 2).** The owner's SSH key is the credential; the box already accepts only keys
  (`radxa-cubie-a7a/docs/access.md`). Desktop never reads, copies or stores the key: it runs the system's `ssh`,
  which uses the owner's agent and `~/.ssh/config`.
- **Pairing (phase 3).** The box shows or prints a short code (a sticker, or `wirecat-desktop --pair` on the box).
  Desktop finds the box by mDNS `_wirecat._tcp` and the two derive a key from the code (a PAKE such as SPAKE2, so a
  listener on the LAN learns nothing from the exchange). The box stores the laptop's public key; the laptop keeps
  its private key in its keyring. Every later connection proves the key. The code goes in a form field, never in a
  link.
- **Tailscale identity (phase 3, optional).** With `tailscale serve` in front, the box's server reads
  `Tailscale-User-Login` and serves only the owner's login. Tailscale's docs: the headers are added by Serve, removed
  from incoming requests, filled only for users (not tagged devices), also filled for users the device is shared
  with, and the backend should listen only on localhost, otherwise anyone who reaches the port can send their own
  ([Tailscale Serve: identity headers](https://tailscale.com/docs/features/tailscale-serve)). So: listen on
  `127.0.0.1` only, compare the login with the owner's, and never trust the header on a LAN listener.
- **LAN without Tailscale** needs TLS (a self-signed certificate pinned at pairing) or an encrypted channel from the
  pairing key: sign-in codes are login tokens (RISK-129).

## Secrets stay on the box

- The CLIs keep their tokens in the box's keyring and folders. Nothing in this design copies a token to the laptop.
  Answers in the protocol are already masked by the box (rule 4, `tools.rs:384`).
- **The box's keyring is gnome-keyring with a password** (the owner's decision of 2026-12-13, option B in
  `ubuntu_setup-radxa/sbc/radxa-cubie-a7a/docs/secrets.md`). Lingering (`loginctl enable-linger`) keeps the user's
  D-Bus alive from boot, so one unlock serves every SSH session and service of the user until the next reboot. The
  owner unlocks it once after each reboot with `ssh -t <host> .local/bin/keyring-unlock`, a script the box's setup
  installs (`gnome-keyring-daemon --unlock`, the password typed on the box's prompt, never through WireCat). Reason:
  secrets in files end up in agents' context, since agents read files all the time.
- **`WIRECAT_CREDENTIAL_STORAGE=keyring` on the box**, so a locked keyring is an error, never a silent write of a new
  sign-in to a file. The box's setup exports it from `.zshrc` and `environment.d`, neither of which a non-interactive
  `ssh host command` reads, so `--serve-stdio` makes `keyring` the default for every CLI it starts
  (`run::credential_storage`); a value the box does set wins, and anything but `keyring` is shown on the Tools page as
  a warning. The file fallback (`fix/keyring-file-fallback`, cli-base's `credentials.json`) is for computers without
  a keyring, not for the box. Checked on the board on 2026-12-13 (FIND-294): `credentialStorage: keyring`.
- **A locked keyring is its own state, never "not signed in"** (RISK-131). `box_status` reads the Secret Service
  default collection's `Locked` property over D-Bus (it never unlocks, which would prompt nobody): `unlocked`,
  `locked`, or `absent` (no Secret Service, or no keyring yet). While it is locked, the Tools page shows "The keyring on
  the box is locked" with the unlock line to copy and Check again; profiles read meanwhile show no signed-in state
  rather than "not signed in"; a sync that fails with the CLIs' `credentials.unreachable` shows the same notice instead
  of Reconnect. Dev mock: `?section=tools&box=<host>&remote=locked`, `&remote=nokeyring`.
- The pairing key on the laptop goes into the laptop's keyring (phase 3).

## Running and updating the server on the box

- **Package.** The arm64 `.deb` that already ships (`.github/workflows/release.yml`, 0.12.19) carries the server: the
  same binary with `--serve-stdio`, later `--serve`. It links WebKitGTK, so a headless box installs about 150 MB of
  libraries it never uses (estimate, not measured). A slim build without the window (a Cargo feature that leaves the
  Tauri modules out) is phase 4, only if the size or memory matters on 6 GB.
- **Service.** Not needed while SSH is the transport: `--serve-stdio` is started by `ssh` for one connection and ends
  with it, so a unit would run nothing. Phase 3's `--serve` listener gets a systemd user unit,
  `~/.config/systemd/user/wirecat.service`:

  ```ini
  [Unit]
  Description=WireCat Box server
  After=network-online.target

  [Service]
  ExecStart=/usr/bin/wirecat-desktop --serve
  Environment=WIRECAT_CREDENTIAL_STORAGE=keyring
  Restart=on-failure

  [Install]
  WantedBy=default.target
  ```

  Lingering is already on for the box's user (its setup runs `loginctl enable-linger`, with `sudo`), so it starts at
  boot; the keyring still waits for the owner's unlock. Rule 6: the app explains, the owner runs it.
- **Node.js.** The box has Node via mise, but a shell that SSH or a service starts without a login may not have mise's
  Node on its PATH (`paths.rs` reads the login shell, `$SHELL -lic`; on the board it found mise's Node 24, FIND-294).
  Desktop's own Node (`node.rs`) is the dependable choice there: same version as on the laptop, no mise in the way.
  Phase 2 serves `node_offer` and `setup_node`, so the Tools page's Node.js notice sets it up on the box as it does
  here.
- **Updates.** The window's updater plugin does not run in a server. Decided (NEED-2903): arm64 in the WireCat apt
  repository, with automatic upgrades on the box. PR #564 adds arm64 to `bin/apt-repo-build` and to the shipped
  `wirecat.sources`; it reaches apt.wirecat.dev with the first release after it merges. The box's
  unattended-upgrades also needs WireCat's origin allowed (`Unattended-Upgrade::Origins-Pattern { "origin=WireCat";
  };` or the exact origin and codename `bin/apt-repo-build` writes), part of the box's setup, not of Desktop. The app's
  own apt updater (`package_update.rs`) takes the apt path on arm64 too once #566 merges (TASK-167).
- **Versions.** The ready line carries the box's version. The laptop refuses a different protocol and shows the box's
  version on the page.

## Phases

Estimates are agent working days for code, tests and docs, before review; they assume nothing surprising on the box.
Hedged: phase 1 is measured on this PR, the rest is a guess with the reason given.

| Phase | What the owner gets | Work | Estimate |
| --- | --- | --- | --- |
| **1. Look at the box** (this PR) | Settings: an SSH address, the box's tools with versions, a tool's profiles, a tool's check | `remote.rs` (serve, call, SSH), 3 commands, one Settings card, mock `?remote=`, tests | ~1 day (done) |
| **2. Work on the box over SSH** (built) | The Tools page switches to the box: install, update, Node.js, sign in (QR, phone, browser), sync, the keyring state | a kept SSH connection; events as lines for the four streaming commands; `platform/box.ts` with its refusal; OAuth by `ssh -L` | built in a day with tests and the browser mock; not yet tried on the board |
| **3. Box without SSH** | Desktop finds the box (mDNS), pairs with a code, works over LAN or Tailscale; a browser on the tailnet sees the same pages | `--serve` with WebSocket on 127.0.0.1 behind `tailscale serve`, or TLS on the LAN; pairing (PAKE); the window's build served by the box for a browser | 8–15 days: pairing and TLS are security work and need review |
| **4. A box that runs alone** | A systemd service, its own Node, its own updates, the keyring unlocked once per boot | the unit (above) once `--serve` exists, apt arm64 (PR #564) and unattended-upgrades' origin, maybe a slim server build | 2–5 days, more if the slim build is needed |
| **5. Phone** | The pages on a phone | responsive pass over the served pages, sign-in screens for a small window | not estimated: depends on phase 3's choices |

Phase 1 is the smallest slice that is useful end-to-end: it proves the binary serves without a window, the protocol,
the SSH transport with real keys, and the box's PATH and Node, which phases 2–4 all depend on.

## Risks

- **RISK-129 · Sign-in codes on the network.** QR codes, pairing codes and phone codes are login tokens. They travel
  only inside SSH, TLS or a pairing-encrypted channel; a plain-HTTP LAN mode is never built.
- **RISK-130 · Browser OAuth on a box.** The CLI's loopback callback is on the box. Phase 2 uses an SSH port forward;
  without SSH it needs a device code flow in each CLI, or a forwarded callback.
- **RISK-131 · A locked keyring on a headless box.** After each reboot the box's keyring stays locked until the owner
  unlocks it over SSH; until then every CLI that needs a sign-in fails with `credentials.unreachable`. Built: the window
  says so with the unlock line instead of "not signed in". Not built: a notice before the owner opens the Tools page.
- **RISK-132 · An old Desktop on the box.** Without the flag it would start its window; `env -u DISPLAY -u
  WAYLAND_DISPLAY` makes it fail instead, and the laptop says to update. A box running a desktop session with
  WireCat open may hand the arguments to that window (the single-instance plugin) and print nothing: the laptop then
  says the same, but the box's window may come forward. Not tested on the box.

## Decisions (the owner, 2026-12-13)

- **NEED-2901 · Transport.** SSH for developers now; pairing by code with a WebSocket over the LAN or Tailscale is the
  product (phase 3, after its own security review).
- **NEED-2902 · A browser on the tailnet.** Yes: the box serves Desktop's pages behind `tailscale serve`, the owner's
  login only (phase 3 and later).
- **NEED-2903 · Updates.** arm64 in the WireCat apt repository with automatic upgrades (phase 4; PR #564).
- **Secrets.** The system keyring with a password the owner unlocks once after each reboot (gnome-keyring and
  linger), `WIRECAT_CREDENTIAL_STORAGE=keyring` on the box. See "Secrets stay on the box".

## Schedules on the box

The owner's decision of 2026-12-13: sync on a timer on the box, the box's own scheduler, only with the keyring.

- **The tool writes the timer**, as on this computer: `<bin> <profile> schedule command … -- <sync words>` makes a
  systemd user timer on the box (cli-core `systemdTimer`). The box serves `sync_schedule_set` only;
  `sync_schedule_test` stays local, since only this computer's Settings use it.
- **The timer starts with the user manager's environment**, not the server's: cli-core keeps only the profile, the
  folders and PATH in the schedule (FIND-293). So `box_status` reports `timers`, read from `systemctl --user
  show-environment` and `/var/lib/systemd/linger/<user>`, and the box refuses a new schedule
  (`remote::timer_refusal`) unless its timers get `WIRECAT_CREDENTIAL_STORAGE=keyring` and its user lingers. Turning
  one off is always allowed. The Tools page says why, with a line to copy (`timersKeyringLine`, `lingerLine` in
  `platform/box.ts`); the owner runs it (rule 6).
- **A locked keyring at run time is not a sign-in failure.** The page reads cli-core's `<code> (<reason id>)`
  (`scheduleFailure`), so `credentials.unreachable` reads as the keyring, and while the box's keyring is locked every
  failed timed run reads as "the keyring on the box was locked", with no Reconnect. A run that failed while it was
  locked but is read after the unlock depends on what the CLI reported (RISK-134, NEED-2904).
- Dev mock: `?section=tools&box=<host>&remote=locked` (Telegram personal's timed run failed),
  `&remote=timers-files|nolinger|notimers`.
- Checked on the board on 2026-12-13 (FIND-294): `show-environment` over a non-interactive `ssh` reads the setting, a
  timer is made and removed, and its run gets `WIRECAT_CREDENTIAL_STORAGE=keyring`. Still open: a locked keyring under
  a timer, and the timer firing on its own with nobody connected.

## The box's own state and its Wi-Fi

The owner's ask of 2026-12-13, kept small on purpose: one panel above the box's tools, read over the same connection.

- **`box_health`** (`src-tauri/src/box_health.rs`) reads, each `null` when its program is missing: the warmest CPU
  thermal zone, `MemAvailable` and `MemTotal`, the home folder's disk, `/proc/uptime`, whether Tailscale's
  `BackendState` is `Running` (nothing else from its status: addresses and keys stay on the box, rule 4), the
  upgrades `apt-get -s upgrade` would install (a simulation, as of the box's last package list refresh), and the Wi-Fi
  networks `nmcli -t -f ACTIVE,SSID,SIGNAL,SECURITY dev wifi list` gives, one row per name. The keyring row reuses
  `box_status`. Checked on the board on 2026-12-13 with read-only commands: every format parsed here.
- **`wifi_connect`** joins the network the owner picked: `nmcli --wait 40 dev wifi connect <ssid> password <pw>`, no
  shell. The password is an argument, not `--ask` on stdin: with `--ask` nmcli also registers a polkit agent
  (`src/nmcli/polkit-agent.c` in NetworkManager 1.52) and would read polkit's own password prompt from the same input.
  It lives in the request line (wiped on the laptop), nmcli's arguments for the seconds it runs (visible in the box's
  process list to its own user and root), and nowhere else: `run.rs` logs only the number of arguments, and the
  password is replaced in nmcli's error before it is returned.
- **Polkit.** Over SSH NetworkManager answers `auth` for `wifi.scan`, `network-control` and `settings.modify.system`
  (`nmcli -t general permissions` on the board), which with nobody to ask is a refusal. Until the wirecat-box package
  adds its rule, `canJoin` is false, Join is off and the panel names the package; the box refuses `wifi_connect` too.
  The list still shows: nmcli lists what NetworkManager saw last.
- **Switching drops the connection** when the box leaves the network the laptop reaches it on. The form warns first
  (more strongly when Tailscale is off there); a connection lost during the join reads as that, with Refresh.
- Not run on the board: a join (it would move the board off its network) and the new binary itself.

## Not in phase 2

- No mDNS, pairing, WebSocket, TLS or Tailscale identity (phase 3).
- No uninstall, permissions, background services, bots or MCP servers on the box: refused by name. Sync schedules
  came after phase 2 (above).
- A terminal sign-in ("Open terminal") is refused on the box; a terminal running `ssh -t <host> <tool> <profile>
  setup` would be the way.
- One box: its address is the one Settings keeps; no list of boxes.
- Tried on the board on 2026-12-13 (FIND-294): the SSH transport with real keys, the ready line through the box's
  shell, an install with the box's Node, the unlocked keyring, a schedule. Still open: a QR, a phone-code and a browser
  sign-in against a real service, a locked keyring on the real box.
