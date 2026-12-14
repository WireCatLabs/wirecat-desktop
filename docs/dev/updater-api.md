# Updater API

<!-- cspell:ignore NSIS -->

The contract between the release workflow (the server side: [`release.yml`](../../.github/workflows/release.yml) and
[`scripts/latest-json.sh`](../../scripts/latest-json.sh)) and every installed copy (the client: `plugins.updater` in
[`tauri.conf.json`](../../src-tauri/tauri.conf.json), `checkUpdate` in
[`bridge.ts`](../../src/platform/bridge.ts) and [`package_update.rs`](../../src-tauri/src/package_update.rs)).
Change it here first, then on both sides. Installed copies cannot be changed after the fact: a shape they do not read
stops them from updating for good.

## Principles

- **One key, for good.** Each copy trusts only the public key it was built with (`plugins.updater.pubkey`). A file
  signed with another key is refused. If the private key is lost, no installed copy can update again.
- **Checked before it goes up.** `latest.json` is written only after each updater `.sig` passes `minisign -V` against
  that public key, and only from files that equal the assets on the draft, byte for byte.
- **Public only when whole.** The release stays a private draft until `latest.json` has `darwin-aarch64`,
  `darwin-x86_64`, `linux-x86_64`, `linux-aarch64` and `windows-x86_64`, each with `url` and `signature`.
- **Nothing installs without a click.** The app checks at start and every 6 hours (`CHECK_EVERY_MS`). It downloads
  nothing until the owner presses Install. No check runs while the update dialog is open or an install runs.

## `GET https://github.com/WireCatLabs/wirecat-desktop/releases/latest/download/latest.json`

The only endpoint (`plugins.updater.endpoints`). GitHub's "latest" is the newest release that is neither a draft nor a
prerelease, so a copy sees a release only after the `publish` job.

```json
{
  "version": "0.6.2",
  "notes": "",
  "pub_date": "2026-11-12T10:00:00.000Z",
  "platforms": {
    "windows-x86_64": { "signature": "<the .sig file, as is>", "url": "<asset API URL>" }
  }
}
```

- `version` is the tag without the `v`.
- `notes` is always empty. The release body is Markdown from `docs/releases/<version>.md`; `plainNotes`
  ([`update-notes.ts`](../../src/platform/update-notes.ts)) turns a body into plain text and drops `## All changes`.
- `url` is the GitHub API URL of the release asset (`/repos/…/releases/assets/<id>`), the form the updater downloads.
- `signature` is the content of the asset's `.sig` file.

### Platform keys

A copy looks up `<os>-<arch>-<bundle>` first, then `<os>-<arch>`. So an amd64 `.deb` copy finds only
`linux-x86_64-deb`.

| Asset | Keys |
| --- | --- |
| `*_x64-setup.exe` (NSIS) | `windows-x86_64`, `windows-x86_64-nsis` |
| `*_universal.app.tar.gz` | `darwin-aarch64`, `darwin-x86_64`, `darwin-universal`, and each with `-app` |
| `*_amd64.AppImage` | `linux-x86_64`, `linux-x86_64-appimage` |
| `*_amd64.deb` | `linux-x86_64-deb` |
| `*.x86_64.rpm` | `linux-x86_64-rpm` |
| `*_aarch64.AppImage` | `linux-aarch64`, `linux-aarch64-appimage` |
| `*_arm64.deb` | `linux-aarch64-deb` |
| `*.aarch64.rpm` | `linux-aarch64-rpm` |

## How a copy takes the update

`update_kind` answers one of five values (`UpdateKind`):

| Kind | Copy | What Install does |
| --- | --- | --- |
| `self` | Windows, macOS, AppImage | The updater plugin replaces the app. Windows uses `installMode: passive`. |
| `deb`, `rpm` | Linux package | Downloads the package and hands it to the system (below). |
| `apt` | A `.deb` copy (amd64 or arm64) with `/etc/apt/sources.list.d/wirecat.sources` whose `Architectures:` lists its own architecture, or has no such line (`source_serves` in [`package_update.rs`](../../src-tauri/src/package_update.rs); an arm64 copy with an amd64-only file stays `deb`) | PackageKit installs the named version from apt.wirecat.dev, then the app restarts (below). The dialog also shows `sudo apt update && sudo apt install wirecat`, with Copy and Open in terminal. |
| `other` | A Linux build with no bundle type (`pnpm app`) | Nothing: the app cannot tell which file replaces it. |

After each release, [`mac-update-check.yml`](../../.github/workflows/mac-update-check.yml) installs the release
before it on a macOS runner and takes the update the way a `self` copy does: signature against the old copy's key,
then the bundle swap. The updated app must pass Gatekeeper, carry the new version and start.

An `apt` copy asks PackageKit, the system service App Center and GNOME Software use, over the system D-Bus
(`update_apt`, [`apt_update.rs`](../../src-tauri/src/apt_update.rs)): `RefreshCache`, `GetUpdates`, then
`UpdatePackages` with `ONLY_TRUSTED` for the `wirecat` id at the version the dialog named. A later version in the
repository is `newer`; an older one is `notYet` (the repository is rebuilt after `publish`), unless that version is
already installed, which only needs the restart. The app stays an ordinary user process and never sees a password:
polkit decides (`org.freedesktop.packagekit.system-update`, `auth_admin_keep`; Ubuntu's
`org.freedesktop.packagekit.rules` lets a member of `sudo` through without a prompt). The restart then starts the new
`/usr/bin/wirecat-desktop`: Tauri keeps the path it started from, not the replaced file. Without PackageKit the dialog
says so and the command stays the way. Open in terminal (`update_package_terminal`) runs that command in the user's
own terminal, where `sudo` asks for the password; the line is fixed in Rust (`APT_LINE`), the interface sends none.
With no terminal found, the dialog says so and the command stays there to copy.

A `deb` or `rpm` copy never gets administrator rights from the app. `update_download_package` downloads the package of the
version the dialog named, which the updater plugin checks against the key. It saves it to Downloads as
`wirecat_<version>_<arch>.deb` or `wirecat-<version>-1.<arch>.rpm`. The owner then runs the `sudo` line the app shows,
in their own terminal.

## Version and tag

- The version lives in `package.json`; `tauri.conf.json` reads it. `src-tauri/Cargo.toml` holds the same number.
- The tag is `v<version>`. The `draft` job refuses a tag that differs from `package.json`, a version already
  published, and a missing or empty `docs/releases/<version>.md`. `bin/tag-release` checks the same before it pushes.
- A published tag never moves. A fix is a new version.

## Build config

`createUpdaterArtifacts` is on only in [`tauri.release.conf.json`](../../src-tauri/tauri.release.conf.json), which
the `sign` job passes to `tauri bundle` with `--config`. With it on and no private key, the Tauri CLI fails the build,
so local and CI builds leave it off.
