import { delay } from "./mock-delay"
import type { Platform, UpdateFailure, UpdateKind } from "./types"

// `?update=available` offers 0.2.0; `downloading` holds the download at 40%; `fail` stops it halfway with an error.
// A copy from a Linux package: `deb` and `rpm` download it and open the system's installer; `reveal` shows the .deb in
// the file manager instead (no known installer opens it); `signature` is a .deb whose download fails the signature
// check; `other` is a Linux build that does not know how it was installed. No parameter: no update.
// `?update-fail=offline|server|disk|readonly|newer` (with `deb` or `rpm`): the package download fails for that reason.
// `apt` installs through PackageKit; `?update-fail=refused|busy|unavailable|notyet|offline` stops it for that reason.
// `?update-terminal=none` (with `deb`, `rpm` or `apt`): no terminal opens for the install command.
// `?update-check=offline|server|hold`: every check fails for that reason, or never answers. Help, "Check for updates"
// shows it; without `?update` that check says WireCat is up to date.
const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search)
const mode = params.get("update")

const failures: Record<string, UpdateFailure> = {
  offline: {
    reason: "offline",
    detail:
      "error sending request for url (https://api.github.com/repos/WireCatLabs/wirecat-desktop/releases/assets/1)",
  },
  server: { reason: "server", detail: "Download request failed with status: 429 Too Many Requests" },
  disk: { reason: "diskFull", folder: "~/Downloads", detail: "No space left on device (os error 28)" },
  readonly: { reason: "notWritable", folder: "~/Downloads", detail: "Permission denied (os error 13)" },
  newer: { reason: "newer", version: "0.2.1" },
  refused: { reason: "refused", detail: "Not authorized" },
  busy: { reason: "busy", detail: "Cannot get lock" },
  unavailable: {
    reason: "unavailable",
    detail: "The name org.freedesktop.PackageKit was not provided by any .service files",
  },
  notyet: { reason: "notYet", version: "0.2.0" },
}
const failure = failures[params.get("update-fail") ?? ""]
const checkMode = params.get("update-check")
const checkErrors: Record<string, string> = {
  offline:
    "error sending request for url (https://github.com/WireCatLabs/wirecat-desktop/releases/latest/download/latest.json)",
  server: "Could not fetch a valid release JSON from the remote",
}

const TOTAL = 18_400_000

const kinds: Record<string, UpdateKind> = {
  deb: "deb",
  reveal: "deb",
  signature: "deb",
  rpm: "rpm",
  apt: "apt",
  other: "other",
}

async function download(onProgress: (p: { downloaded: number; total: number | null }) => void) {
  onProgress({ downloaded: 0, total: TOTAL })
  for (let part = 1; part <= 10; part++) {
    await delay(250)
    if (mode === "downloading" && part === 4) {
      onProgress({ downloaded: (TOTAL * part) / 10, total: TOTAL })
      await new Promise(() => {})
    }
    if (mode === "fail" && part === 5) throw new Error("The download stopped: connection reset")
    onProgress({ downloaded: (TOTAL * part) / 10, total: TOTAL })
  }
}

export const updateMock: Pick<
  Platform,
  "checkUpdate" | "installUpdate" | "installAptUpdate" | "downloadPackageUpdate" | "openPackageTerminal" | "restart"
> = {
  async checkUpdate() {
    await delay(400)
    if (checkMode === "hold") await new Promise(() => {})
    const error = checkErrors[checkMode ?? ""]
    if (error) throw new Error(error)
    if (!mode) return null
    return {
      version: "0.2.0",
      notes: "Sign in to Zoom from the window.\nFaster Storage page.",
      kind: kinds[mode] ?? "self",
    }
  },
  async installUpdate(onProgress) {
    await download(onProgress)
    await delay(600)
  },
  async installAptUpdate(_version, onProgress) {
    onProgress({ stage: "checking", percent: null })
    await delay(600)
    if (failure) throw failure
    onProgress({ stage: "password", percent: null })
    await delay(800)
    for (let percent = 0; percent <= 100; percent += 20) {
      onProgress({ stage: percent < 60 ? "downloading" : "installing", percent })
      await delay(250)
    }
  },
  async downloadPackageUpdate(version, onProgress) {
    if (failure?.reason === "newer") throw failure
    await download(onProgress)
    if (failure) throw failure
    if (mode === "signature") return { result: "badSignature" }
    const file = mode === "rpm" ? `wirecat-${version}-1.x86_64.rpm` : `wirecat_${version}_amd64.deb`
    const absolute = `/home/you/Downloads/${file}`
    const command =
      mode === "rpm"
        ? `sudo dnf install ${absolute}`
        : `sudo install -m 644 ${absolute} /var/cache/apt/archives/ && sudo apt install /var/cache/apt/archives/${file}`
    return { result: "saved", file, path: `~/Downloads/${file}`, opened: mode !== "reveal", command }
  },
  async openPackageTerminal() {
    await delay(300)
    if (params.get("update-terminal") === "none")
      return { started: false, reason: "terminal" as const, message: "Could not open a terminal." }
    return { started: true, reason: null, message: null }
  },
  async restart() {
    window.location.reload()
  },
}
