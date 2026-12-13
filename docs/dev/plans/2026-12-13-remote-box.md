# Plan: WireCat on another computer (the WireCat Box)

Status: design, 2026-12-13; phase 1 built in the same PR (`src-tauri/src/remote.rs`, Settings → "WireCat on another
computer"). Journal: TASK-164. Asked by the owner:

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
- **Phase 1 (this PR)**: Settings on the laptop takes an SSH address, lists the WireCat tools on the box with their
  versions, lists a tool's profiles and runs its read-only check (`doctor --json`) there. About one day of work.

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

**Only listed commands are served.** Phase 1: `detect_tools`, `list_profiles`, `diagnose`. Each takes plain
arguments, no `State` and no `Channel`, and none of them writes. Anything else gets an error that names it. A
command joins the list only after someone checks what it does on a computer the owner is not sitting at.

**Laptop side.** `remote::call` starts the transport, writes one request, reads the ready line and the answer. One
Tauri command per operation (`remote_detect_tools`, `remote_list_profiles`, `remote_diagnose` in
`src-tauri/src/commands/remote.rs`), so rule 2 still holds: the window asks for operations, never names a command.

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
| **SSH, kept open**: one `ssh` child kept per box, many requests on it, `Channel` events as lines | sign-in and progress over (c) | same | phase 2 |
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
- One `ssh` per request in phase 1: about 0.3–1 s of connection on a LAN (not measured on the box yet). Phase 2 keeps
  one connection (SSH `ControlMaster`, or one child with many requests).

## Which commands can run on the box

| Group | Examples | On a box |
| --- | --- | --- |
| Read the tools, no side effects | `detect_tools`, `list_profiles`, `diagnose`, `latest_versions`, `runs_list`, `storage_report`, `store_info` | serve as they are |
| Change the box, short | `install_tool`, `config_set`, `skill_install`, `mcp_server_start` | serve after phase 2 (most take a `Channel`) |
| Need the owner while they run | `sign_in` + `sign_in_answer`, `sync_run`, `backup_run` | serve over a kept connection with events (phase 2) |
| Belong to the window's computer | `open_url`, `open_folder`, `open_terminal`, window size, quick search shortcut, notifications, the updater | never: they stay local |
| Make sense only for the computer you sit at | `setup_node` PATH blocks, `tailscale_install`, `cloudflare` login | rethink for the box (phase 4) |

Phase 2 makes this a property of each command, not a list in two places: the bridge gets a `remote` platform that
sends served commands to the box and refuses the rest with "not available on a WireCat Box yet". The refusal is the
rule that matters most: an Install pressed while the window shows the box must never install on the laptop.

## Signing in on the box from the window

The CLIs already describe each sign-in step as a JSON line (`signin-api.md`); `signin.rs` turns them into events on
a `Channel` and writes answers to the tool's stdin (`commands/signin.rs:13`, `:100`). Over a kept connection the
events become lines and the answer is one more request, so:

- **QR codes** (WhatsApp, MAX, Telegram): the code is drawn in the window as today. It is a login token while valid,
  so it travels only inside SSH or TLS, never over plain HTTP (RISK-129).
- **Phone codes and passwords** (Telegram): typed in the window, sent as one request, written to the tool's stdin on
  the box and wiped (`zeroize`) on both sides. Never in a URL, never logged.
- **Browser OAuth** (Zoom, Drive, Google Calendar): the hard one (RISK-130). The CLI on the box opens a callback on
  the box's `127.0.0.1`; the owner's browser on the laptop cannot reach it. Options, cheapest first:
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
- **A headless box has no unlocked keyring** (RISK-131). A systemd user service usually has no Secret Service
  session. The keyring-to-file fallback another branch is adding to Desktop (`fix/keyring-file-fallback`), and the
  CLIs' own `--credential-storage file`, become the box's normal store: files with mode 600 in the user's folders,
  on a disk the owner holds. Encrypting them with a key from a TPM is out of reach on this board.
- The pairing key on the laptop goes into the laptop's keyring.

## Running and updating the server on the box

- **Package.** The arm64 `.deb` that already ships (`.github/workflows/release.yml`, 0.12.19) carries the server: the
  same binary with `--serve-stdio`, later `--serve`. It links WebKitGTK, so a headless box installs about 150 MB of
  libraries it never uses (estimate, not measured). A slim build without the window (a Cargo feature that leaves the
  Tauri modules out) is phase 4, only if the size or memory matters on 6 GB.
- **Service.** A systemd user unit, `~/.config/systemd/user/wirecat.service`, `ExecStart=wirecat-desktop --serve`,
  `Restart=on-failure`. Without a login session it runs only with lingering on: `loginctl enable-linger radxa`, which
  may need `sudo` once depending on polkit (not checked on Debian 13). Rule 6: the app explains, the owner runs it.
- **Node.js.** The box has Node via mise, but a service does not read shell profiles, so mise's Node may be missing
  from the service's PATH (`paths.rs` reads the login shell, `$SHELL -lic`, which a service may not have; not checked
  on the box). Desktop's own Node 24 (`node.rs`) is the dependable choice there: same version as on the laptop, no
  mise in the way.
- **Updates.** The window's updater plugin does not run in a server. Options: the laptop asks the box to update
  (a served command that downloads the signed `.deb` and asks the owner to install it, since `apt install` needs
  `sudo`), or apt from `apt.wirecat.dev`, which is amd64-only today (`arm64.md`). Decision NEED-2903.
- **Versions.** The ready line carries the box's version. The laptop refuses a different protocol and shows the box's
  version on the page.

## Phases

Estimates are agent working days for code, tests and docs, before review; they assume nothing surprising on the box.
Hedged: phase 1 is measured on this PR, the rest is a guess with the reason given.

| Phase | What the owner gets | Work | Estimate |
| --- | --- | --- | --- |
| **1. Look at the box** (this PR) | Settings: an SSH address, the box's tools with versions, a tool's profiles, a tool's check | `remote.rs` (serve, call, SSH), 3 commands, one Settings card, mock `?remote=`, tests | ~1 day (done) |
| **2. Work on the box over SSH** | The Tools page switches to the box: install, update, sign in (QR, phone), sync | a kept SSH connection; events as lines for the 20 `Channel` commands; the `remote` platform in `bridge.ts` with its refusal; OAuth by `ssh -L` | 4–7 days: sign-in and installs carry most of the edge cases |
| **3. Box without SSH** | Desktop finds the box (mDNS), pairs with a code, works over LAN or Tailscale; a browser on the tailnet sees the same pages | `--serve` with WebSocket on 127.0.0.1 behind `tailscale serve`, or TLS on the LAN; pairing (PAKE); the window's build served by the box for a browser | 8–15 days: pairing and TLS are security work and need review |
| **4. A box that runs alone** | A systemd service, its own Node, its own updates, keyring by file | unit file and lingering guide, update command, credential files, maybe a slim server build | 4–8 days, more if the slim build is needed |
| **5. Phone** | The pages on a phone | responsive pass over the served pages, sign-in screens for a small window | not estimated: depends on phase 3's choices |

Phase 1 is the smallest slice that is useful end-to-end: it proves the binary serves without a window, the protocol,
the SSH transport with real keys, and the box's PATH and Node, which phases 2–4 all depend on.

## Risks

- **RISK-129 · Sign-in codes on the network.** QR codes, pairing codes and phone codes are login tokens. They travel
  only inside SSH, TLS or a pairing-encrypted channel; a plain-HTTP LAN mode is never built.
- **RISK-130 · Browser OAuth on a box.** The CLI's loopback callback is on the box. Phase 2 uses an SSH port forward;
  without SSH it needs a device code flow in each CLI, or a forwarded callback.
- **RISK-131 · No keyring on a headless box.** Every CLI sign-in on the box depends on the file fallback.
- **RISK-132 · An old Desktop on the box.** Without the flag it would start its window; `env -u DISPLAY -u
  WAYLAND_DISPLAY` makes it fail instead, and the laptop says to update. A box running a desktop session with
  WireCat open may hand the arguments to that window (the single-instance plugin) and print nothing: the laptop then
  says the same, but the box's window may come forward. Not tested on the box.

## Open decisions

- **NEED-2901 · Which transport is the product, SSH or the paired WebSocket?** SSH is free and secure but needs keys,
  which a non-technical owner does not have. Recommended: SSH stays the developer path (phases 1–2), the paired
  WebSocket is the product (phase 3).
- **NEED-2902 · Does a browser on the tailnet get the full pages, or only Desktop?** Serving the window's build from
  the box makes the box reachable from any device of the owner's tailnet, so Tailscale identity becomes the only lock.
  Recommended: yes, behind `tailscale serve` and the owner's login, after phase 3's review.
- **NEED-2903 · How does the box update?** The laptop asks it to (signed `.deb`, owner confirms `sudo` once per
  update), or an arm64 apt repository with unattended upgrades. Recommended: the apt repository, since the box runs
  alone.

## Not in phase 1

- No install, sign-in or sync on the box; no events (`Channel`).
- No mDNS, pairing, WebSocket, TLS or Tailscale identity.
- No systemd unit and no update of the box.
- The box's address is kept in the window's storage; no list of boxes.
