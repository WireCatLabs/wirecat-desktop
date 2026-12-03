import { create } from "zustand"
import type { Lang } from "@/i18n"
import { platform } from "@/platform/bridge"
import type { AppUpdate, AptProgress, PackageOutcome, UpdateFailure, UpdateProgress } from "@/platform/types"
import { failureOf } from "./failure"

export const downloadPage = (lang: Lang) => `https://wirecat.dev/${lang}/download`
export const updatesSection = (lang: Lang) => `${downloadPage(lang)}#updates`
export const CHECK_EVERY_MS = 6 * 60 * 60 * 1000

/** `saved`: a .deb or .rpm is in Downloads and handed to the system; `rejected`: it failed the signature check. */
type Phase = "available" | "downloading" | "restarting" | "saved" | "rejected" | "failed"
type Saved = Extract<PackageOutcome, { result: "saved" }>
/**
 * The install command in the user's own terminal, for a saved package or an `apt` copy: `missing` when none opened,
 * `automation` when macOS refused it, so they copy it instead.
 */
type Terminal = "idle" | "opening" | "opened" | "missing" | "automation"
/** A check the user asked for from the Help menu, shown in the dialog; the background check never sets it. */
export type Asked = "idle" | "checking" | "latest" | "failed"

type UpdateState = {
  update: AppUpdate | null
  open: boolean
  phase: Phase
  progress: UpdateProgress | null
  aptProgress: AptProgress | null
  saved: Saved | null
  failure: UpdateFailure | null
  terminal: Terminal
  asked: Asked
  checkFailure: UpdateFailure | null
  check(): Promise<void>
  checkNow(): Promise<void>
  show(): void
  close(): void
  install(): Promise<void>
  openTerminal(): Promise<void>
}

let checking = false

export const useUpdate = create<UpdateState>((set, get) => ({
  update: null,
  open: false,
  phase: "available",
  progress: null,
  aptProgress: null,
  saved: null,
  failure: null,
  terminal: "idle",
  asked: "idle",
  checkFailure: null,

  async check() {
    // While the dialog is open or an install runs, a newer offer would change what the user is looking at.
    const busy = () => get().open || get().phase !== "available"
    if (checking || busy()) return
    checking = true
    try {
      // Offline, the release server down or no release yet: nothing to offer, and nothing worth interrupting for.
      const update = await platform.checkUpdate().catch(() => null)
      if (update && !busy() && update.version !== get().update?.version) set({ update })
    } finally {
      checking = false
    }
  },

  // Ignores the background check's lock: a silent check that never answers must not block the one the user asked for.
  async checkNow() {
    if (get().update) return set({ open: true })
    if (get().asked === "checking") return
    set({ open: true, asked: "checking", checkFailure: null })
    try {
      const update = await platform.checkUpdate()
      set(update ? { update, asked: "idle" } : { asked: "latest" })
    } catch (e) {
      set({ asked: "failed", checkFailure: failureOf(e) })
    }
  },

  show: () => set({ open: true }),
  close: () => set({ open: false, asked: "idle" }),

  async install() {
    const { update, phase } = get()
    if (!update || update.kind === "other" || phase === "downloading" || phase === "restarting") return
    set({ phase: "downloading", progress: null, aptProgress: null, failure: null, terminal: "idle" })
    const onProgress = (progress: UpdateProgress) => set({ progress })
    if (update.kind === "deb" || update.kind === "rpm") {
      try {
        const outcome = await platform.downloadPackageUpdate(update.version, onProgress)
        set(outcome.result === "saved" ? { phase: "saved", saved: outcome } : { phase: "rejected" })
      } catch (e) {
        set({ phase: "failed", failure: failureOf(e) })
      }
      return
    }
    try {
      if (update.kind === "apt") await platform.installAptUpdate(update.version, (aptProgress) => set({ aptProgress }))
      else await platform.installUpdate(onProgress)
    } catch (e) {
      set({ phase: "failed", failure: failureOf(e) })
      return
    }
    // The user pressed "Install and restart", so this restart is the one they asked for.
    set({ phase: "restarting" })
    await platform.restart().catch((e) => set({ phase: "failed", failure: failureOf(e) }))
  },

  async openTerminal() {
    const { update, phase, terminal } = get()
    const ready = update?.kind === "apt" ? phase === "available" || phase === "failed" : phase === "saved"
    if (!ready || terminal === "opening") return
    set({ terminal: "opening" })
    try {
      const run = await platform.openPackageTerminal()
      set({ terminal: run.started ? "opened" : run.reason === "automation" ? "automation" : "missing" })
    } catch {
      set({ terminal: "missing" })
    }
  },
}))
